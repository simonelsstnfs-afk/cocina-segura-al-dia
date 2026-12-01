import type { ShiftId } from "./appcc-data";
import type { ChefRole, ResolvedDaySchedule } from "./kitchen-schedule";
import type {
  NotificationsSummary,
  NotificationsTabId,
  ReminderActionTarget,
  ReminderPriority,
} from "./reminders-engine";

export const NOTIFICATION_PREFS_STORAGE_KEY = "appcc_notification_prefs";

export interface NotificationPreferences {
  enabled: boolean;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  criticalOnly: boolean;
}

export interface DispatchableAlert {
  id: string;
  title: string;
  body: string;
  priority: ReminderPriority;
  tag: string;
  target: ReminderActionTarget;
}

export type NotificationPermissionState = NotificationPermission | "unsupported";

export function createDefaultNotificationPreferences(): NotificationPreferences {
  return {
    enabled: true,
    soundEnabled: true,
    vibrateEnabled: true,
    criticalOnly: false,
  };
}

export function normalizeNotificationPreferences(raw: unknown): NotificationPreferences {
  const defaults = createDefaultNotificationPreferences();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaults;
  const row = raw as Record<string, unknown>;
  return {
    enabled: typeof row["enabled"] === "boolean" ? row["enabled"] : defaults.enabled,
    soundEnabled:
      typeof row["soundEnabled"] === "boolean" ? row["soundEnabled"] : defaults.soundEnabled,
    vibrateEnabled:
      typeof row["vibrateEnabled"] === "boolean" ? row["vibrateEnabled"] : defaults.vibrateEnabled,
    criticalOnly:
      typeof row["criticalOnly"] === "boolean" ? row["criticalOnly"] : defaults.criticalOnly,
  };
}

export function readNotificationPreferences(): NotificationPreferences {
  if (typeof window === "undefined") return createDefaultNotificationPreferences();
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_PREFS_STORAGE_KEY);
    if (!raw) return createDefaultNotificationPreferences();
    return normalizeNotificationPreferences(JSON.parse(raw));
  } catch {
    return createDefaultNotificationPreferences();
  }
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NOTIFICATION_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore QuotaExceededError or disabled storage
  }
}

export function extractDispatchableAlerts(
  summary: NotificationsSummary,
  prefs: NotificationPreferences,
): DispatchableAlert[] {
  const urgent: DispatchableAlert[] = summary.urgentAlerts.map((alert) => ({
    id: alert.id,
    title: alert.title,
    body: alert.detail,
    priority: alert.priority,
    tag: `appcc-${alert.id}`,
    target: alert.actionTarget,
  }));

  const manual: DispatchableAlert[] = summary.manualReminders
    .filter((item) => !item.done)
    .map((item) => ({
      id: `manual-${item.id}`,
      title: `Relevo: ${item.title}`,
      body: item.detail || `Nota dejada por ${item.createdBy}`,
      priority: "info" as const,
      tag: `appcc-manual-${item.id}`,
      target: "control",
    }));

  const combined = [...urgent, ...manual];
  return prefs.criticalOnly
    ? combined.filter((item) => item.priority === "critical")
    : combined;
}

export function getNewlyTriggeredAlerts(
  alerts: ReadonlyArray<DispatchableAlert>,
  seenKeys: ReadonlySet<string>,
  dateKey: string,
): { fresh: DispatchableAlert[]; nextSeenKeys: Set<string> } {
  const prefix = dateKey || "nodate";
  const nextSeenKeys = new Set(seenKeys);
  const fresh: DispatchableAlert[] = [];

  for (const alert of alerts) {
    const key = `${prefix}:${alert.id}:${alert.priority}`;
    if (!seenKeys.has(key)) {
      fresh.push(alert);
    }
    nextSeenKeys.add(key);
  }

  return { fresh, nextSeenKeys };
}

export function playAlertSound(priority: ReminderPriority): boolean {
  if (typeof window === "undefined") return false;
  const audioCtor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!audioCtor) return false;

  try {
    const ctx = new audioCtor();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Autoplay restriction until user gesture
      });
    }
    const notes =
      priority === "critical" ? [880, 1046.5, 880] : priority === "warning" ? [587.33, 880] : [523.25, 659.25];
    const stepSeconds = priority === "critical" ? 0.16 : 0.14;
    const baseTime = ctx.currentTime + 0.02;

    notes.forEach((freq, index) => {
      const start = baseTime + index * stepSeconds;
      const stop = start + stepSeconds * 0.85;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = priority === "critical" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(priority === "critical" ? 0.18 : 0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, stop);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(stop);
    });

    const totalMs = Math.ceil((notes.length * stepSeconds + 0.25) * 1000);
    window.setTimeout(() => {
      void ctx.close().catch(() => {
        // Ignore close errors
      });
    }, totalMs);
    return true;
  } catch {
    return false;
  }
}

export function triggerDeviceVibration(priority: ReminderPriority): boolean {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return false;
  try {
    return navigator.vibrate(
      priority === "critical" ? [220, 100, 220, 100, 300] : [120, 60, 120],
    );
  } catch {
    return false;
  }
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestSystemNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showSystemNotification(
  alert: Pick<DispatchableAlert, "title" | "body" | "priority" | "tag"> & {
    url?: string | undefined;
  },
): Promise<boolean> {
  if (getNotificationPermissionState() !== "granted") return false;
  const isCritical = alert.priority === "critical";
  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: alert.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: alert.tag,
    renotify: isCritical,
    requireInteraction: isCritical,
    vibrate: isCritical ? [250, 120, 250, 120, 350] : [140, 70, 140],
    data: { url: alert.url ?? "/" },
  };

  try {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(alert.title, options);
        return true;
      }
    }
    new Notification(alert.title, options);
    return true;
  } catch {
    return false;
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const trimmed = base64String.trim();
  const padding = "=".repeat((4 - (trimmed.length % 4)) % 4);
  const base64 = (trimmed + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData =
    typeof atob === "function"
      ? atob(base64)
      : Buffer.from(base64, "base64").toString("binary");
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export async function subscribeToWebPush(
  vapidPublicKey: string,
): Promise<PushSubscriptionJSON | null> {
  const cleanKey = vapidPublicKey.trim();
  if (!cleanKey || typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  if (getNotificationPermissionState() !== "granted") return null;

  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.pushManager) return null;
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing.toJSON();
    const created = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(cleanKey),
    });
    return created.toJSON();
  } catch {
    return null;
  }
}

/** Unsubscribes the current browser device from Web Push and returns its previous endpoint if any. */
export async function unsubscribeFromWebPush(): Promise<string | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.pushManager) return null;
    const existing = await reg.pushManager.getSubscription();
    if (!existing) return null;
    const endpoint = existing.endpoint || null;
    await existing.unsubscribe();
    return endpoint;
  } catch {
    return null;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches)
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

const VALID_NOTIF_TABS = new Set<NotificationsTabId>(["urgente", "relevo", "cadencias"]);
const VALID_NOTIF_AREAS = new Set<ReminderActionTarget>([
  "incident",
  "manana",
  "mediodia",
  "tarde",
  "cierre",
  "calidad",
  "freidoras",
  "periodicas",
  "personal",
  "proveedores",
  "control",
]);

export interface NotificationLaunchTarget {
  tab: NotificationsTabId;
  area?: ReminderActionTarget | undefined;
}

/** Builds an app-relative launch URL opening the notifications drawer on a target tab. */
export function buildNotificationTargetUrl(
  tab: NotificationsTabId,
  area?: ReminderActionTarget,
): string {
  return area ? `/?notif=${tab}&area=${encodeURIComponent(area)}` : `/?notif=${tab}`;
}

/** Parses `notif` / `area` query parameters from a clicked notification URL or search string. */
export function parseNotificationLaunchUrl(rawUrl: string): NotificationLaunchTarget | null {
  const clean = rawUrl.trim();
  if (!clean) return null;
  const queryStart = clean.indexOf("?");
  const query = queryStart >= 0 ? clean.slice(queryStart + 1) : clean.replace(/^\?/, "");
  if (!query || !query.includes("notif=")) return null;

  const params = new URLSearchParams(query);
  const tab = params.get("notif");
  if (!tab || !VALID_NOTIF_TABS.has(tab as NotificationsTabId)) return null;

  const rawArea = params.get("area");
  const area =
    rawArea && VALID_NOTIF_AREAS.has(rawArea as ReminderActionTarget)
      ? (rawArea as ReminderActionTarget)
      : undefined;

  return {
    tab: tab as NotificationsTabId,
    ...(area ? { area } : {}),
  };
}

export interface PushDispatchSubscription {
  id: string;
  userId: string;
  chefRole: ChefRole | null;
  enabled: boolean;
  criticalOnly: boolean;
}

export interface PlannedPushMessage {
  dedupKey: string;
  payload: {
    title: string;
    body: string;
    priority: ReminderPriority;
    tag: string;
    url: string;
  };
  targetSubscriptionIds: string[];
}

/**
 * Computes deduplicated background Web Push messages across urgent alerts (critical, warning,
 * and custom info rules), due handover (`Relevo`) notes, and 1 daily overdue periodic summary,
 * targeting all working chefs currently on active overlapping shifts and honoring device filters.
 */
export function buildPushDispatchPlan(params: {
  kitchenId: string;
  dateKey: string;
  summary: NotificationsSummary;
  activeShifts: ReadonlyArray<ShiftId>;
  hasOpenShiftNow: boolean;
  daySchedule: ResolvedDaySchedule;
  subscriptions: ReadonlyArray<PushDispatchSubscription>;
}): PlannedPushMessage[] {
  const {
    kitchenId,
    dateKey,
    summary,
    activeShifts,
    hasOpenShiftNow,
    daySchedule,
    subscriptions,
  } = params;

  if (!kitchenId || !dateKey || subscriptions.length === 0) return [];

  const workingSet = new Set<ChefRole>(daySchedule.workingChefs);

  const resolveEligibleIds = (
    priority: ReminderPriority,
    shiftFilter?: ShiftId | "cualquiera",
  ): string[] => {
    const roles =
      shiftFilter && shiftFilter !== "cualquiera"
        ? new Set<ChefRole>([daySchedule.shifts[shiftFilter]])
        : new Set<ChefRole>(activeShifts.map((shift) => daySchedule.shifts[shift]));

    return subscriptions
      .filter((sub) => {
        if (!sub.enabled) return false;
        if (sub.criticalOnly && priority !== "critical") return false;
        if (!sub.chefRole || workingSet.size === 0) return true;
        return workingSet.has(sub.chefRole) && roles.has(sub.chefRole);
      })
      .map((sub) => sub.id);
  };

  const messages: PlannedPushMessage[] = [];

  for (const alert of summary.urgentAlerts) {
    const targetSubscriptionIds = resolveEligibleIds(alert.priority);
    if (targetSubscriptionIds.length === 0) continue;
    messages.push({
      dedupKey: `${kitchenId}:${dateKey}:${alert.id}:${alert.priority}`,
      payload: {
        title: alert.title,
        body: alert.detail,
        priority: alert.priority,
        tag: `appcc-${alert.id}`,
        url: buildNotificationTargetUrl("urgente", alert.actionTarget),
      },
      targetSubscriptionIds,
    });
  }

  for (const reminder of summary.manualReminders) {
    if (reminder.done || reminder.dueDate > dateKey) continue;
    if (reminder.targetShift !== "cualquiera" && !activeShifts.includes(reminder.targetShift)) {
      continue;
    }
    const targetSubscriptionIds = resolveEligibleIds("info", reminder.targetShift);
    if (targetSubscriptionIds.length === 0) continue;
    messages.push({
      dedupKey: `${kitchenId}:${dateKey}:manual-${reminder.id}`,
      payload: {
        title: `Relevo: ${reminder.title}`,
        body: reminder.detail || `Nota dejada por ${reminder.createdBy}`,
        priority: "info",
        tag: `appcc-manual-${reminder.id}`,
        url: buildNotificationTargetUrl("relevo"),
      },
      targetSubscriptionIds,
    });
  }

  if (hasOpenShiftNow && summary.periodicSummary.overdueCount > 0) {
    const targetSubscriptionIds = resolveEligibleIds("warning");
    if (targetSubscriptionIds.length > 0) {
      const overdueTasks = summary.periodicSummary.tasks.filter((t) => t.status === "overdue");
      const count = summary.periodicSummary.overdueCount;
      const previewTitles = overdueTasks
        .slice(0, 2)
        .map((t) => t.spec.title)
        .join(" · ");
      messages.push({
        dedupKey: `${kitchenId}:${dateKey}:periodic-overdue-summary`,
        payload: {
          title:
            count === 1
              ? "1 tarea periódica vencida"
              : `${count} tareas periódicas vencidas`,
          body: `${previewTitles}${count > 2 ? "…" : ""}`,
          priority: "warning",
          tag: "appcc-periodic-overdue",
          url: buildNotificationTargetUrl("cadencias"),
        },
        targetSubscriptionIds,
      });
    }
  }

  return messages;
}
