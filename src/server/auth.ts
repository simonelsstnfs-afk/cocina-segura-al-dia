import crypto from "node:crypto";
import type { DbSql } from "./db";

export const SESSION_COOKIE_NAME = "appcc_session";
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;
export const TEMP_PASSWORD_TTL_HOURS = 48;

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const TEMP_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};
const DUMMY_SCRYPT_HASH = `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`;

const COMMON_TRIVIAL_PASSWORDS = new Set([
  "1234567890",
  "0123456789",
  "0987654321",
  "password123",
  "password1234",
  "qwerty1234",
  "qwerty12345",
  "cocina1234",
  "cocinasegura",
  "admin12345",
  "contraseña",
  "contrasena",
  "letmein123",
  "1111111111",
]);

const RATE_LIMIT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
let lastRateLimitCleanupMs = 0;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
}

export interface AuthContext {
  user: AuthUser;
  tokenHash: string;
}

let fallbackEphemeralSecret: string | null = null;
let warnedEphemeralSecret = false;

function getSessionSecret(): string {
  const configured = process.env["SESSION_SECRET"]?.trim();
  if (process.env["NODE_ENV"] === "production") {
    if (!configured || configured.length < 32) {
      throw new Error("SESSION_SECRET es obligatorio en producción (mínimo 32 caracteres).");
    }
    return configured;
  }
  if (configured) return configured;
  if (!fallbackEphemeralSecret) {
    fallbackEphemeralSecret = crypto.randomBytes(32).toString("hex");
  }
  if (!warnedEphemeralSecret && !process.env["VITEST"]) {
    warnedEphemeralSecret = true;
    console.warn(
      "[security] SESSION_SECRET no configurado; usando secreto efímero en memoria (solo dev/test).",
    );
  }
  return fallbackEphemeralSecret;
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/** Validates new passwords against length bounds and trivial patterns. Returns an error message or null. */
export function validateNewPassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `La contraseña no puede superar ${MAX_PASSWORD_LENGTH} caracteres.`;
  }
  if (/(.)\1{9,}/.test(password) || COMMON_TRIVIAL_PASSWORDS.has(password.trim().toLowerCase())) {
    return "Elige una contraseña menos predecible (evita secuencias o repeticiones simples).";
  }
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt);
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || password.length > MAX_PASSWORD_LENGTH) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = await scryptAsync(password, salt);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Always executes `scrypt` even when `storedHash` is null so login latency does not leak
 * whether an email address exists in `public.app_users`.
 */
export async function verifyPasswordConstantTime(
  password: string,
  storedHash: string | null,
): Promise<boolean> {
  const verified = await verifyPassword(password, storedHash ?? DUMMY_SCRYPT_HASH);
  return Boolean(storedHash) && verified;
}

export function generateTemporaryPassword(): string {
  const bytes = crypto.randomBytes(10);
  let raw = "";
  for (let i = 0; i < 10; i += 1) {
    const byte = bytes[i] ?? 0;
    raw += TEMP_PASSWORD_ALPHABET[byte % TEMP_PASSWORD_ALPHABET.length] ?? "A";
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 10)}`;
}

export function generateRecoveryCodes(count = 6): string[] {
  const codes: string[] = [];
  for (let c = 0; c < count; c += 1) {
    const bytes = crypto.randomBytes(12);
    let raw = "";
    for (let i = 0; i < 12; i += 1) {
      const byte = bytes[i] ?? 0;
      raw += TEMP_PASSWORD_ALPHABET[byte % TEMP_PASSWORD_ALPHABET.length] ?? "A";
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  return codes;
}

export function hashRecoveryCode(rawCode: string): string {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return crypto
    .createHash("sha256")
    .update(`recovery:${normalized}:${getSessionSecret()}`)
    .digest("hex");
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHash("sha256")
    .update(`${token}:${getSessionSecret()}`)
    .digest("hex");
}

export function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      const value = part.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.toLowerCase();
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Extracts client IP safely behind Traefik: prefers `x-real-ip`, otherwise takes the last
 * entry of `x-forwarded-for` (appended by the trusted proxy) so clients cannot spoof earlier hops.
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const lastHop = hops[hops.length - 1];
    if (lastHop) return lastHop.slice(0, 64);
  }
  return "local";
}

function maskEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf("@");
  if (atIdx <= 0) return "***";
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return `${local[0] ?? "*"}***@${domain}`;
}

export function logSecurityEvent(
  event: string,
  details: Record<string, string | number | boolean | null | undefined>,
  level: "info" | "warn" = "info",
): void {
  if (process.env["VITEST"]) return;
  const sanitized: Record<string, string | number | boolean | null> = {
    ts: new Date().toISOString(),
    event,
  };
  for (const [key, value] of Object.entries(details)) {
    if (value === undefined) continue;
    if (key === "email" && typeof value === "string") {
      sanitized[key] = maskEmail(value);
    } else {
      sanitized[key] = value;
    }
  }
  const line = `[security] ${JSON.stringify(sanitized)}`;
  if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export async function isRateLimited(
  sql: DbSql,
  action: string,
  scopeKeys: ReadonlyArray<string>,
  maxAttempts: number,
  windowMinutes = 15,
): Promise<boolean> {
  if (scopeKeys.length === 0) return false;
  const cutoff = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  for (const scopeKey of scopeKeys) {
    const rows = await sql<Array<{ cnt: string }>>`
      SELECT count(*)::text AS cnt
      FROM public.auth_rate_limits
      WHERE action = ${action}
        AND scope_key = ${scopeKey}
        AND attempted_at >= ${cutoff}::timestamptz
    `;
    if (Number(rows[0]?.cnt ?? "0") >= maxAttempts) {
      return true;
    }
  }
  return false;
}

export async function recordRateLimitFailure(
  sql: DbSql,
  action: string,
  scopeKeys: ReadonlyArray<string>,
): Promise<void> {
  for (const scopeKey of scopeKeys) {
    await sql`
      INSERT INTO public.auth_rate_limits (action, scope_key)
      VALUES (${action}, ${scopeKey})
    `;
  }
  const now = Date.now();
  if (now - lastRateLimitCleanupMs >= RATE_LIMIT_CLEANUP_INTERVAL_MS) {
    lastRateLimitCleanupMs = now;
    try {
      await sql`
        DELETE FROM public.auth_rate_limits
        WHERE attempted_at < now() - interval '24 hours'
      `;
    } catch {
      // Non-fatal cleanup failure
    }
  }
}

export async function clearRateLimitScope(
  sql: DbSql,
  action: string,
  scopeKey: string,
): Promise<void> {
  await sql`
    DELETE FROM public.auth_rate_limits
    WHERE action = ${action}
      AND scope_key = ${scopeKey}
  `;
}

function getAllowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URL
  }
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host")?.trim();
  if (host) {
    const proto = isHttpsRequest(request) ? "https" : "http";
    try {
      allowed.add(new URL(`${proto}://${host}`).origin);
    } catch {
      // Ignore malformed host header
    }
  }
  const publicUrl = process.env["APP_PUBLIC_URL"]?.trim();
  if (publicUrl) {
    try {
      allowed.add(new URL(publicUrl).origin);
    } catch {
      // Ignore malformed APP_PUBLIC_URL
    }
  }
  return allowed;
}

export function validateMutationRequest(
  request: Request,
  options?: { allowEmptyBody?: boolean },
): { ok: true } | { ok: false; status: 403 | 415; error: string; reason: string } {
  const method = request.method.toUpperCase();
  if (method !== "POST" && method !== "PUT" && method !== "PATCH" && method !== "DELETE") {
    return { ok: true };
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return {
      ok: false,
      status: 403,
      error: "Petición cross-site bloqueada.",
      reason: "sec_fetch_site_cross_site",
    };
  }

  const allowedOrigins = getAllowedOrigins(request);
  const originHeader = request.headers.get("origin")?.trim();
  if (originHeader) {
    let normalizedOrigin = "";
    try {
      normalizedOrigin = new URL(originHeader).origin;
    } catch {
      normalizedOrigin = "";
    }
    if (!normalizedOrigin || !allowedOrigins.has(normalizedOrigin)) {
      return {
        ok: false,
        status: 403,
        error: "Origen de petición no permitido.",
        reason: "origin_mismatch",
      };
    }
  } else {
    const refererHeader = request.headers.get("referer")?.trim();
    if (refererHeader) {
      let refererOrigin = "";
      try {
        refererOrigin = new URL(refererHeader).origin;
      } catch {
        refererOrigin = "";
      }
      if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
        return {
          ok: false,
          status: 403,
          error: "Referer de petición no permitido.",
          reason: "referer_mismatch",
        };
      }
    }
  }

  if (!options?.allowEmptyBody) {
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("application/json")) {
      return {
        ok: false,
        status: 415,
        error: "Content-Type debe ser application/json.",
        reason: "invalid_content_type",
      };
    }
  }

  return { ok: true };
}

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const API_CSP = "default-src 'none'; frame-ancestors 'none'";

/** Applies standard security response headers without buffering streaming (SSE) bodies. */
export function applySecurityHeaders(request: Request, response: Response, isApi: boolean): Response {
  const headers = new Headers(response.headers);
  if (!headers.has("x-content-type-options")) {
    headers.set("x-content-type-options", "nosniff");
  }
  if (!headers.has("x-frame-options")) {
    headers.set("x-frame-options", "DENY");
  }
  if (!headers.has("referrer-policy")) {
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
  }
  if (!headers.has("permissions-policy")) {
    headers.set("permissions-policy", "geolocation=(), microphone=(), payment=(), usb=()");
  }
  if (isHttpsRequest(request) && !headers.has("strict-transport-security")) {
    headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  if (!headers.has("content-security-policy")) {
    headers.set("content-security-policy", isApi ? API_CSP : HTML_CSP);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function buildSessionCookie(request: Request, rawToken: string): string {
  const secureAttr = isHttpsRequest(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secureAttr}`;
}

export function buildClearSessionCookie(request: Request): string {
  const secureAttr = isHttpsRequest(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`;
}

export async function createUserSession(
  sql: DbSql,
  userId: string,
  meta?: { userAgent?: string; ipAddress?: string },
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();
  const userAgent = (meta?.userAgent ?? "").trim().slice(0, 200) || null;
  const ipAddress = (meta?.ipAddress ?? "").trim().slice(0, 64) || null;
  await sql`
    DELETE FROM public.app_sessions
    WHERE expires_at < now()
  `;
  await sql`
    INSERT INTO public.app_sessions (token_hash, user_id, expires_at, user_agent, ip_address, last_seen_at)
    VALUES (${tokenHash}, ${userId}, ${expiresAt}, ${userAgent}, ${ipAddress}, now())
  `;
  return rawToken;
}

export async function deleteUserSession(sql: DbSql, tokenHash: string): Promise<void> {
  await sql`
    DELETE FROM public.app_sessions
    WHERE token_hash = ${tokenHash}
  `;
}

export async function revokeAllUserSessions(sql: DbSql, userId: string): Promise<void> {
  await sql`
    DELETE FROM public.app_sessions
    WHERE user_id = ${userId}
  `;
}

export async function requireAuthUser(sql: DbSql, request: Request): Promise<AuthContext | null> {
  const rawToken = parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const rows = await sql<
    Array<{
      id: string;
      email: string;
      full_name: string;
      must_change_password: boolean;
    }>
  >`
    SELECT u.id, u.email, u.full_name, u.must_change_password
    FROM public.app_sessions s
    JOIN public.app_users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash}
      AND s.expires_at > now()
      AND u.disabled = false
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    user: {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      mustChangePassword: Boolean(row.must_change_password),
    },
    tokenHash,
  };
}
