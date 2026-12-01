import webpush from "web-push";
import { CAMARAS, CHECKLIST_GROUPS, type DailyDraft } from "@/lib/appcc-data";
import { resolveCameras, resolveChecklistGroups } from "@/lib/kitchen-config";
import { normalizeSchedule, resolveDaySchedule, type ChefRole } from "@/lib/kitchen-schedule";
import { normalizeDraftForDay } from "@/lib/kitchen-sync";
import { buildPushDispatchPlan } from "@/lib/pwa-notifications";
import { buildNotificationsSummary } from "@/lib/reminders-engine";
import { supplierProfilesToOrderRules } from "@/lib/suppliers-data";
import {
  getMatchingTimelineBlocks,
  getTimelineBlockForMinutes,
  resolveTimelineBlocks,
} from "@/lib/timeline-blocks";
import { ensureSchema, getSql, isDatabaseConfigured, unwrapJsonValue, type DbSql } from "./db";
import { getCanaryNow } from "./timezone";

export interface PushPayload {
  title: string;
  body: string;
  priority: "critical" | "warning" | "info";
  tag: string;
  url: string;
}

interface PushSubscriptionRow {
  id: string;
  kitchen_id: string;
  user_id: string;
  chef_role: ChefRole | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  critical_only: boolean;
}

let vapidConfiguredForKeys = "";
let schedulerHandle: ReturnType<typeof setInterval> | null = null;
let initialTickTimer: ReturnType<typeof setTimeout> | null = null;
let tickInFlight = false;

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  ".notify.windows.com",
  ".push.services.mozilla.com",
  ".webpush.microsoft.com",
  ".push.samsungosp.com",
];

/** Validates that a Web Push subscription endpoint uses HTTPS and a known push-provider hostname. */
export function isAllowedPushEndpoint(rawEndpoint: string): boolean {
  const clean = rawEndpoint.trim();
  if (!clean) return false;
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port !== "" && parsed.port !== "443") return false;
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return false;
  }
  if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

export function getVapidPublicKey(): string {
  return process.env["VAPID_PUBLIC_KEY"]?.trim() ?? "";
}

function ensureVapidConfigured(): boolean {
  const pub = getVapidPublicKey();
  const priv = process.env["VAPID_PRIVATE_KEY"]?.trim() ?? "";
  if (!pub || !priv) return false;
  const subject =
    process.env["VAPID_SUBJECT"]?.trim() || "mailto:admin@cocina.srv1711200.hstgr.cloud";
  const fingerprint = `${pub}:${priv}:${subject}`;
  if (vapidConfiguredForKeys !== fingerprint) {
    webpush.setVapidDetails(subject, pub, priv);
    vapidConfiguredForKeys = fingerprint;
  }
  return true;
}

export async function sendPushToSubscriptions(
  sql: DbSql,
  rows: ReadonlyArray<PushSubscriptionRow>,
  payload: PushPayload,
): Promise<{ sent: number; removed: number }> {
  if (!ensureVapidConfigured() || rows.length === 0) {
    return { sent: 0, removed: 0 };
  }

  let sent = 0;
  let removed = 0;
  const serialized = JSON.stringify(payload);

  for (const row of rows) {
    try {
      await webpush.sendNotification(
        {
          endpoint: row.endpoint,
          keys: {
            p256dh: row.p256dh,
            auth: row.auth,
          },
        },
        serialized,
        { TTL: 3600 },
      );
      sent += 1;
    } catch (err) {
      const statusCode =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode?: unknown }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        await sql`
          DELETE FROM public.push_subscriptions
          WHERE id = ${row.id}
        `;
        removed += 1;
      } else {
        console.warn("[push] Error enviando notificación Web Push:", statusCode || err);
      }
    }
  }

  return { sent, removed };
}

export async function sendTestPushForUser(
  sql: DbSql,
  kitchenId: string,
  userId: string,
): Promise<{ ok: boolean; sent: number; reason?: string }> {
  if (!ensureVapidConfigured()) {
    return { ok: false, sent: 0, reason: "VAPID no configurado en el servidor." };
  }
  const rows = await sql<PushSubscriptionRow[]>`
    SELECT id, kitchen_id, user_id, chef_role, endpoint, p256dh, auth, enabled, critical_only
    FROM public.push_subscriptions
    WHERE kitchen_id = ${kitchenId} AND user_id = ${userId}
  `;
  if (rows.length === 0) {
    return { ok: false, sent: 0, reason: "Este dispositivo aún no está suscrito a Web Push." };
  }
  const { sent } = await sendPushToSubscriptions(sql, rows, {
    title: "Control APPCC — Aviso Push activo ✓",
    body: "Las notificaciones en segundo plano desde tu VPS están funcionando correctamente.",
    priority: "warning",
    tag: `appcc-test-${Date.now()}`,
    url: "/",
  });
  return { ok: sent > 0, sent };
}

export async function runPushTick(): Promise<void> {
  if (tickInFlight) return;
  if (!isDatabaseConfigured() || !ensureVapidConfigured()) return;

  tickInFlight = true;
  try {
    await ensureSchema();
    const sql = getSql();
    const { dateKey, totalMinutes } = getCanaryNow();

    // Clean old deduplication keys older than 7 days
    await sql`
      DELETE FROM public.push_delivery_log
      WHERE sent_at < now() - interval '7 days'
    `;

    const kitchenRows = await sql<
      Array<{
        kitchen_id: string;
        draft: unknown;
        schedule: unknown;
      }>
    >`
      SELECT ks.kitchen_id, ks.draft, ks.schedule
      FROM public.kitchen_state ks
      WHERE EXISTS (
        SELECT 1 FROM public.push_subscriptions ps
        WHERE ps.kitchen_id = ks.kitchen_id
          AND ps.enabled = true
      )
    `;

    for (const row of kitchenRows) {
      try {
        const draft: DailyDraft = normalizeDraftForDay(unwrapJsonValue(row.draft), dateKey);
        const schedule = normalizeSchedule(unwrapJsonValue(row.schedule));
        const config = draft.kitchenConfig;
        const groups = config ? resolveChecklistGroups(CHECKLIST_GROUPS, config) : CHECKLIST_GROUPS;
        const cameras = config ? resolveCameras(CAMARAS, config) : CAMARAS;
        const blocks = resolveTimelineBlocks(config, groups);
        const matchingBlocks = getMatchingTimelineBlocks(totalMinutes, blocks);
        const primaryShift = getTimelineBlockForMinutes(totalMinutes, blocks).shift;
        const hasOpenShiftNow = matchingBlocks.length > 0;
        const activeShifts = hasOpenShiftNow
          ? Array.from(new Set(matchingBlocks.map((b) => b.shift)))
          : [primaryShift];
        const supplierRules = draft.suppliersState
          ? supplierProfilesToOrderRules(draft.suppliersState.suppliers)
          : undefined;

        const summary = buildNotificationsSummary({
          draft,
          dateKey,
          nowMinutes: totalMinutes,
          currentShift: primaryShift,
          config,
          groups,
          cameras,
          supplierRules,
        });

        const daySchedule = resolveDaySchedule(schedule, dateKey);
        const subscriptions = await sql<PushSubscriptionRow[]>`
          SELECT id, kitchen_id, user_id, chef_role, endpoint, p256dh, auth, enabled, critical_only
          FROM public.push_subscriptions
          WHERE kitchen_id = ${row.kitchen_id}
            AND enabled = true
        `;
        if (subscriptions.length === 0) continue;

        const subById = new Map(subscriptions.map((sub) => [sub.id, sub]));
        const dispatchPlan = buildPushDispatchPlan({
          kitchenId: row.kitchen_id,
          dateKey,
          summary,
          activeShifts,
          hasOpenShiftNow,
          daySchedule,
          subscriptions: subscriptions.map((sub) => ({
            id: sub.id,
            userId: sub.user_id,
            chefRole: sub.chef_role,
            enabled: sub.enabled !== false,
            criticalOnly: Boolean(sub.critical_only),
          })),
        });

        for (const planned of dispatchPlan) {
          const targetRows = planned.targetSubscriptionIds
            .map((id) => subById.get(id))
            .filter((item): item is PushSubscriptionRow => Boolean(item));
          if (targetRows.length === 0) continue;

          const inserted = await sql<Array<{ dedup_key: string }>>`
            INSERT INTO public.push_delivery_log (dedup_key, kitchen_id)
            VALUES (${planned.dedupKey}, ${row.kitchen_id})
            ON CONFLICT (dedup_key) DO NOTHING
            RETURNING dedup_key
          `;
          if (inserted.length === 0) continue;

          await sendPushToSubscriptions(sql, targetRows, planned.payload);
        }
      } catch (err) {
        console.error("[push] Error procesando avisos de cocina:", err);
      }
    }
  } finally {
    tickInFlight = false;
  }
}

export function startPushScheduler(): void {
  if (process.env["NODE_ENV"] === "test" || process.env["VITEST"]) return;
  if (schedulerHandle) return;
  if (!isDatabaseConfigured()) return;

  initialTickTimer = setTimeout(() => {
    void runPushTick().catch((err) => console.error("[push] Error en tick inicial:", err));
  }, 15_000);
  if (typeof initialTickTimer.unref === "function") initialTickTimer.unref();

  schedulerHandle = setInterval(() => {
    void runPushTick().catch((err) => console.error("[push] Error en scheduler:", err));
  }, 60_000);
  if (typeof schedulerHandle.unref === "function") schedulerHandle.unref();
}
