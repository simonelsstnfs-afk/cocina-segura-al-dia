import type {
  NotificationsSummary,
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
