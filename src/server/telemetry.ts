import crypto from "node:crypto";
import { getSql, isDatabaseConfigured, toJsonbParam, unwrapJsonValue, type DbSql } from "./db";

export type TelemetrySource = "client" | "server";
export type TelemetryLevel = "error" | "warn" | "info";

export interface TelemetryEventInput {
  source: TelemetrySource;
  level: TelemetryLevel;
  category: string;
  fingerprint?: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  method?: string | null;
  statusCode?: number | null;
  durationMs?: number | null;
  userId?: string | null;
  appVersion?: string | null;
  userAgent?: string | null;
  online?: boolean | null;
  standalone?: boolean | null;
  viewport?: string | null;
  meta?: Record<string, unknown>;
}

export interface NormalizedClientTelemetryPayload {
  level: TelemetryLevel;
  category: string;
  message: string;
  stack: string | null;
  route: string | null;
  appVersion: string | null;
  online: boolean | null;
  standalone: boolean | null;
  viewport: string | null;
  meta: Record<string, unknown>;
}

export interface TelemetryReportGroup {
  fingerprint: string;
  source: TelemetrySource;
  level: TelemetryLevel;
  category: string;
  route: string | null;
  message: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  sampleAppVersion: string | null;
  sampleViewport: string | null;
  sampleUserAgent: string | null;
}

export interface TelemetryRecentEvent {
  id: number;
  createdAt: string;
  source: TelemetrySource;
  level: TelemetryLevel;
  category: string;
  fingerprint: string;
  message: string;
  stack: string | null;
  route: string | null;
  method: string | null;
  statusCode: number | null;
  durationMs: number | null;
  userId: string | null;
  appVersion: string | null;
  userAgent: string | null;
  online: boolean | null;
  standalone: boolean | null;
  viewport: string | null;
  meta: Record<string, unknown>;
}

export interface DevTelemetryReport {
  generatedAt: string;
  appVersion: string;
  windowHours: number;
  totals: {
    total: number;
    clientErrors: number;
    serverErrors: number;
    warnings: number;
    info: number;
    uniqueFingerprints: number;
  };
  byCategory: Array<{ category: string; count: number }>;
  topGroups: TelemetryReportGroup[];
  recent: TelemetryRecentEvent[];
}

interface TelemetryRow {
  id: number | string;
  created_at: Date | string;
  source: TelemetrySource;
  level: TelemetryLevel;
  category: string;
  fingerprint: string;
  message: string;
  stack: string | null;
  route: string | null;
  method: string | null;
  status_code: number | null;
  duration_ms: number | null;
  user_id: string | null;
  app_version: string | null;
  user_agent: string | null;
  online: boolean | null;
  standalone: boolean | null;
  viewport: string | null;
  meta: unknown;
}

const SENSITIVE_META_KEY_RE =
  /(pass|password|token|secret|cookie|authorization|email|phone|whatsapp|foto|photo|image|dataurl|recovery)/i;
const CATEGORY_RE = /^[a-z0-9_.-]{1,64}$/i;
const VIEWPORT_RE = /^\d{2,5}x\d{2,5}$/;
const UUID_NORMALIZE_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const ISO_DATE_NORMALIZE_RE = /\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?/g;
const NUMBER_NORMALIZE_RE = /\b\d+(?:\.\d+)?\b/g;

const INGEST_WINDOW_MS = 15 * 60_000;
const INGEST_MAX_EVENTS_PER_WINDOW = 60;
const INGEST_MAX_TRACKED_IPS = 2_000;
const RETENTION_CLEANUP_INTERVAL_MS = 30 * 60_000;
const WEBHOOK_DEDUP_INTERVAL_MS = 10 * 60_000;

const ingestWindows = new Map<string, number[]>();
const webhookSentAt = new Map<string, number>();
let lastRetentionCleanupMs = 0;

function sanitizeMetaValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean" || typeof value === "number") {
    return Number.isFinite(value as number) || typeof value === "boolean" ? value : null;
  }
  if (typeof value === "string") {
    if (value.includes("data:image/")) return "[redacted-image]";
    return value.length > 240 ? `${value.slice(0, 240)}…` : value;
  }
  if (depth >= 3) {
    return "[truncated]";
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeMetaValue(item, depth + 1));
  }
  if (typeof value === "object") {
    return sanitizeTelemetryMeta(value, depth);
  }
  return String(value).slice(0, 120);
}

/**
 * Recursively strips sensitive keys, data URLs, and oversized values from telemetry metadata.
 */
export function sanitizeTelemetryMeta(value: unknown, depth = 0): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  if (depth >= 3) return {};

  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [key, entryVal] of Object.entries(value as Record<string, unknown>)) {
    if (count >= 20) break;
    if (SENSITIVE_META_KEY_RE.test(key)) continue;
    const cleanKey = key.slice(0, 64);
    out[cleanKey] = sanitizeMetaValue(entryVal, depth + 1);
    count += 1;
  }
  return out;
}

/**
 * Computes a stable 16-char hex SHA-256 fingerprint grouping recurring occurrences across IDs/dates/timings.
 */
export function computeTelemetryFingerprint(
  source: TelemetrySource,
  category: string,
  route: string | null | undefined,
  message: string,
): string {
  const normalizedMessage = message
    .trim()
    .replace(UUID_NORMALIZE_RE, "<uuid>")
    .replace(ISO_DATE_NORMALIZE_RE, "<date>")
    .replace(NUMBER_NORMALIZE_RE, "<n>")
    .slice(0, 240);
  const cleanRoute = (route ?? "").split(/[?#]/)[0]?.slice(0, 120) ?? "";
  const input = `${source}|${category.trim()}|${cleanRoute}|${normalizedMessage}`;
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
}

function stripRouteQuery(route: unknown): string | null {
  if (typeof route !== "string") return null;
  const trimmed = route.trim();
  if (!trimmed) return null;
  const clean = (trimmed.split(/[?#]/)[0] ?? "").trim();
  return clean ? clean.slice(0, 200) : null;
}

/**
 * Validates and normalizes an untrusted client telemetry payload before persistence.
 */
export function normalizeClientTelemetryPayload(
  raw: unknown,
): NormalizedClientTelemetryPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;

  const rawCategory = typeof input["category"] === "string" ? input["category"].trim() : "";
  if (!rawCategory || !CATEGORY_RE.test(rawCategory)) return null;

  const rawMessage = typeof input["message"] === "string" ? input["message"].trim() : "";
  if (!rawMessage) return null;
  const message = rawMessage.slice(0, 500);

  const rawLevel = input["level"];
  const level: TelemetryLevel =
    rawLevel === "error" || rawLevel === "warn" || rawLevel === "info" ? rawLevel : "error";

  const stack =
    typeof input["stack"] === "string" && input["stack"].trim()
      ? input["stack"].trim().slice(0, 2_000)
      : null;

  const route = stripRouteQuery(input["route"]);

  const appVersion =
    typeof input["appVersion"] === "string" && input["appVersion"].trim()
      ? input["appVersion"].trim().slice(0, 40)
      : null;

  const online = typeof input["online"] === "boolean" ? input["online"] : null;
  const standalone = typeof input["standalone"] === "boolean" ? input["standalone"] : null;

  const viewportRaw = typeof input["viewport"] === "string" ? input["viewport"].trim() : "";
  const viewport = VIEWPORT_RE.test(viewportRaw) ? viewportRaw : null;

  const meta = sanitizeTelemetryMeta(input["meta"]);

  return {
    level,
    category: rawCategory,
    message,
    stack,
    route,
    appVersion,
    online,
    standalone,
    viewport,
    meta,
  };
}

/**
 * In-memory sliding-window rate limiter for `POST /api/telemetry` (60 events / 15 min / IP).
 */
export function isTelemetryIngestRateLimited(ip: string, nowMs = Date.now()): boolean {
  const key = ip.trim() || "local";
  if (!ingestWindows.has(key) && ingestWindows.size >= INGEST_MAX_TRACKED_IPS) {
    const oldestKey = ingestWindows.keys().next().value;
    if (oldestKey !== undefined) {
      ingestWindows.delete(oldestKey);
    }
  }
  const cutoff = nowMs - INGEST_WINDOW_MS;
  const existing = (ingestWindows.get(key) ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= INGEST_MAX_EVENTS_PER_WINDOW) {
    ingestWindows.set(key, existing);
    return true;
  }
  existing.push(nowMs);
  ingestWindows.set(key, existing);
  return false;
}

export function resetTelemetryRateLimitForTests(): void {
  ingestWindows.clear();
  webhookSentAt.clear();
  lastRetentionCleanupMs = 0;
}

/**
 * Verifies the developer bearer token for `GET /api/dev/telemetry`.
 * Fails closed with 404 when `DEV_TELEMETRY_TOKEN` is unset or shorter than 32 characters.
 */
export function verifyDevTelemetryToken(
  request: Request,
): { ok: true } | { ok: false; status: 401 | 404 } {
  const configured = process.env["DEV_TELEMETRY_TOKEN"]?.trim() ?? "";
  if (configured.length < 32) {
    return { ok: false, status: 404 };
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const provided = match?.[1]?.trim() ?? "";
  if (!provided) {
    return { ok: false, status: 401 };
  }
  const expectedHash = crypto.createHash("sha256").update(configured).digest();
  const providedHash = crypto.createHash("sha256").update(provided).digest();
  if (!crypto.timingSafeEqual(expectedHash, providedHash)) {
    return { ok: false, status: 401 };
  }
  return { ok: true };
}

function dispatchOptionalAlertWebhook(
  event: TelemetryEventInput,
  fingerprint: string,
): void {
  if (event.level !== "error" || process.env["VITEST"]) return;
  const webhookUrl = process.env["DEV_ALERT_WEBHOOK_URL"]?.trim() ?? "";
  if (!webhookUrl.startsWith("https://")) return;

  const now = Date.now();
  const prevSent = webhookSentAt.get(fingerprint) ?? 0;
  if (now - prevSent < WEBHOOK_DEDUP_INTERVAL_MS) return;
  if (webhookSentAt.size > 500) {
    webhookSentAt.clear();
  }
  webhookSentAt.set(fingerprint, now);

  const routeLabel = event.route ? ` en ${event.route}` : "";
  const versionLabel = event.appVersion ? ` [${event.appVersion}]` : "";
  const summary = `[APPCC Telemetry] ${event.source.toUpperCase()} ERROR (${event.category})${routeLabel}${versionLabel}: ${event.message.slice(0, 220)}`;

  void fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: summary, text: summary }),
  }).catch(() => {
    // Non-blocking alert webhook failure must never impact server operation
  });
}

/**
 * Persists a telemetry event to PostgreSQL without ever throwing back to callers.
 */
export async function recordTelemetryEvent(
  sql: DbSql,
  event: TelemetryEventInput,
): Promise<void> {
  try {
    const cleanRoute = stripRouteQuery(event.route);
    const cleanCategory = CATEGORY_RE.test(event.category.trim())
      ? event.category.trim()
      : "unknown";
    const cleanMessage = event.message.trim().slice(0, 500) || "Unknown event";
    const fingerprint =
      event.fingerprint ||
      computeTelemetryFingerprint(event.source, cleanCategory, cleanRoute, cleanMessage);
    const cleanMeta = sanitizeTelemetryMeta(event.meta);

    await sql`
      INSERT INTO public.dev_telemetry_events (
        source,
        level,
        category,
        fingerprint,
        message,
        stack,
        route,
        method,
        status_code,
        duration_ms,
        user_id,
        app_version,
        user_agent,
        online,
        standalone,
        viewport,
        meta
      ) VALUES (
        ${event.source},
        ${event.level},
        ${cleanCategory},
        ${fingerprint},
        ${cleanMessage},
        ${event.stack ? event.stack.slice(0, 2_000) : null},
        ${cleanRoute},
        ${event.method ? event.method.slice(0, 16) : null},
        ${typeof event.statusCode === "number" ? Math.round(event.statusCode) : null},
        ${typeof event.durationMs === "number" ? Math.max(0, Math.round(event.durationMs)) : null},
        ${event.userId ?? null},
        ${event.appVersion ? event.appVersion.slice(0, 40) : null},
        ${event.userAgent ? event.userAgent.slice(0, 240) : null},
        ${typeof event.online === "boolean" ? event.online : null},
        ${typeof event.standalone === "boolean" ? event.standalone : null},
        ${event.viewport && VIEWPORT_RE.test(event.viewport) ? event.viewport : null},
        ${toJsonbParam(sql, cleanMeta)}
      )
    `;

    dispatchOptionalAlertWebhook(event, fingerprint);

    const now = Date.now();
    if (now - lastRetentionCleanupMs >= RETENTION_CLEANUP_INTERVAL_MS) {
      lastRetentionCleanupMs = now;
      await sql`
        DELETE FROM public.dev_telemetry_events
        WHERE created_at < now() - interval '30 days'
      `;
    }
  } catch {
    // Telemetry must never break normal application traffic
  }
}

/**
 * Convenience wrapper for capturing server-side API or SSR telemetry events safely.
 */
export async function recordServerTelemetryEvent(
  partial: Omit<TelemetryEventInput, "source" | "appVersion">,
): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await recordTelemetryEvent(getSql(), {
      ...partial,
      source: "server",
      appVersion: process.env["APP_VERSION"]?.trim() || "dev",
    });
  } catch {
    // Non-fatal telemetry failure
  }
}

function toIsoTimestamp(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Queries recent telemetry events and builds an aggregated report for developers.
 */
export async function queryDevTelemetryReport(
  sql: DbSql,
  opts: {
    hours: number;
    limit: number;
    source?: TelemetrySource | undefined;
    level?: TelemetryLevel | undefined;
    category?: string | undefined;
  },
): Promise<DevTelemetryReport> {
  const windowHours = Math.max(1, Math.min(720, Math.round(opts.hours)));
  const limit = Math.max(1, Math.min(200, Math.round(opts.limit)));
  const cutoff = new Date(Date.now() - windowHours * 3600_000).toISOString();

  const rows = await sql<TelemetryRow[]>`
    SELECT
      id,
      created_at,
      source,
      level,
      category,
      fingerprint,
      message,
      stack,
      route,
      method,
      status_code,
      duration_ms,
      user_id,
      app_version,
      user_agent,
      online,
      standalone,
      viewport,
      meta
    FROM public.dev_telemetry_events
    WHERE created_at >= ${cutoff}::timestamptz
    ORDER BY created_at DESC
    LIMIT 2000
  `;

  const filtered = rows.filter((row) => {
    if (opts.source && row.source !== opts.source) return false;
    if (opts.level && row.level !== opts.level) return false;
    if (opts.category && row.category !== opts.category) return false;
    return true;
  });

  let clientErrors = 0;
  let serverErrors = 0;
  let warnings = 0;
  let info = 0;
  const categoryCounts = new Map<string, number>();
  const groupMap = new Map<string, TelemetryReportGroup>();

  for (const row of filtered) {
    if (row.level === "error") {
      if (row.source === "client") clientErrors += 1;
      else serverErrors += 1;
    } else if (row.level === "warn") {
      warnings += 1;
    } else {
      info += 1;
    }

    categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + 1);
    const createdAtIso = toIsoTimestamp(row.created_at);
    const existing = groupMap.get(row.fingerprint);
    if (!existing) {
      groupMap.set(row.fingerprint, {
        fingerprint: row.fingerprint,
        source: row.source,
        level: row.level,
        category: row.category,
        route: row.route,
        message: row.message,
        count: 1,
        firstSeen: createdAtIso,
        lastSeen: createdAtIso,
        sampleAppVersion: row.app_version,
        sampleViewport: row.viewport,
        sampleUserAgent: row.user_agent,
      });
    } else {
      existing.count += 1;
      if (createdAtIso > existing.lastSeen) existing.lastSeen = createdAtIso;
      if (createdAtIso < existing.firstSeen) existing.firstSeen = createdAtIso;
      if (!existing.sampleAppVersion && row.app_version) existing.sampleAppVersion = row.app_version;
      if (!existing.sampleViewport && row.viewport) existing.sampleViewport = row.viewport;
      if (!existing.sampleUserAgent && row.user_agent) existing.sampleUserAgent = row.user_agent;
    }
  }

  const byCategory = Array.from(categoryCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  const topGroups = Array.from(groupMap.values())
    .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, 30);

  const recent: TelemetryRecentEvent[] = filtered.slice(0, limit).map((row) => {
    const parsedMeta = unwrapJsonValue(row.meta);
    return {
      id: Number(row.id),
      createdAt: toIsoTimestamp(row.created_at),
      source: row.source,
      level: row.level,
      category: row.category,
      fingerprint: row.fingerprint,
      message: row.message,
      stack: row.stack ?? null,
      route: row.route ?? null,
      method: row.method ?? null,
      statusCode: row.status_code ?? null,
      durationMs: row.duration_ms ?? null,
      userId: row.user_id ?? null,
      appVersion: row.app_version ?? null,
      userAgent: row.user_agent ?? null,
      online: row.online ?? null,
      standalone: row.standalone ?? null,
      viewport: row.viewport ?? null,
      meta:
        parsedMeta && typeof parsedMeta === "object" && !Array.isArray(parsedMeta)
          ? (parsedMeta as Record<string, unknown>)
          : {},
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    appVersion: process.env["APP_VERSION"]?.trim() || "dev",
    windowHours,
    totals: {
      total: filtered.length,
      clientErrors,
      serverErrors,
      warnings,
      info,
      uniqueFingerprints: groupMap.size,
    },
    byCategory,
    topGroups,
    recent,
  };
}
