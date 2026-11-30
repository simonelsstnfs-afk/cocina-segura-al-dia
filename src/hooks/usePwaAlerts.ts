import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  buildNotificationTargetUrl,
  extractDispatchableAlerts,
  getNewlyTriggeredAlerts,
  getNotificationPermissionState,
  isIosDevice,
  isStandalonePwa,
  playAlertSound,
  readNotificationPreferences,
  requestSystemNotificationPermission,
  saveNotificationPreferences,
  showSystemNotification,
  subscribeToWebPush,
  triggerDeviceVibration,
  type NotificationPermissionState,
  type NotificationPreferences,
} from "@/lib/pwa-notifications";
import type { NotificationsSummary, ReminderPriority } from "@/lib/reminders-engine";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const PRIORITY_RANK: Record<ReminderPriority, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

export interface PwaAlertsController {
  prefs: NotificationPreferences;
  permission: NotificationPermissionState;
  isInstalled: boolean;
  isIos: boolean;
  canInstall: boolean;
  pushSubscribed: boolean;
  updatePrefs: (patch: Partial<NotificationPreferences>) => void;
  enableSystemNotifications: () => Promise<void>;
  promptInstallPwa: () => Promise<void>;
  sendTestNotification: (priority?: ReminderPriority) => Promise<void>;
}

async function fetchVapidPublicKeyFromServer(): Promise<string> {
  const inline = import.meta.env["VITE_VAPID_PUBLIC_KEY"]?.trim();
  if (inline) return inline;
  try {
    const res = await fetch("/api/push/public-key", { cache: "no-store" });
    if (!res.ok) return "";
    const data = (await res.json()) as { publicKey?: unknown };
    return typeof data.publicKey === "string" ? data.publicKey.trim() : "";
  } catch {
    return "";
  }
}

async function registerPushSubscriptionOnServer(
  kitchenId: string,
  subscription: PushSubscriptionJSON,
  preferences: Pick<NotificationPreferences, "enabled" | "criticalOnly">,
): Promise<boolean> {
  try {
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kitchenId, subscription, preferences }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function syncPushPreferencesToServer(
  kitchenId: string,
  preferences: Pick<NotificationPreferences, "enabled" | "criticalOnly">,
  endpoint?: string,
): Promise<void> {
  try {
    await fetch("/api/push/preferences", {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kitchenId,
        enabled: preferences.enabled,
        criticalOnly: preferences.criticalOnly,
        ...(endpoint ? { endpoint } : {}),
      }),
    });
  } catch {
    // Ignore transient network errors when offline
  }
}

export function usePwaAlerts(
  summary: NotificationsSummary,
  dateKey: string,
  kitchenId?: string | null,
): PwaAlertsController {
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => readNotificationPreferences());
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState(),
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isStandalonePwa());
  const [isIos] = useState<boolean>(() => isIosDevice());
  const [canInstall, setCanInstall] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);

  const installEventRef = useRef<BeforeInstallPromptEvent | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const pushEndpointRef = useRef<string | undefined>(undefined);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      installEventRef.current = event as BeforeInstallPromptEvent;
      setCanInstall(true);
    };

    const handleAppInstalled = () => {
      installEventRef.current = null;
      setCanInstall(false);
      setIsInstalled(true);
      toast.success("App instalada en la pantalla principal ✓");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!kitchenId || permission !== "granted") return;
    let cancelled = false;
    void (async () => {
      const vapidKey = await fetchVapidPublicKeyFromServer();
      if (!vapidKey || cancelled) return;
      const sub = await subscribeToWebPush(vapidKey);
      if (!sub || cancelled) return;
      if (sub.endpoint) pushEndpointRef.current = sub.endpoint;
      const saved = await registerPushSubscriptionOnServer(kitchenId, sub, {
        enabled: prefsRef.current.enabled,
        criticalOnly: prefsRef.current.criticalOnly,
      });
      if (!cancelled && saved) setPushSubscribed(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [kitchenId, permission]);

  useEffect(() => {
    if (!dateKey) return;
    const alerts = extractDispatchableAlerts(summary, prefs);
    const { fresh, nextSeenKeys } = getNewlyTriggeredAlerts(
      alerts,
      seenKeysRef.current,
      dateKey,
    );
    seenKeysRef.current = nextSeenKeys;

    if (!initializedRef.current) {
      initializedRef.current = true;
      return;
    }

    if (fresh.length === 0 || !prefs.enabled) return;

    const sorted = [...fresh].sort(
      (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
    );
    const topAlert = sorted[0];
    if (!topAlert) return;

    if (prefs.soundEnabled) {
      playAlertSound(topAlert.priority);
    }
    if (prefs.vibrateEnabled) {
      triggerDeviceVibration(topAlert.priority);
    }
    if (permission === "granted") {
      for (const item of sorted.slice(0, 3)) {
        const notifTab = item.id.startsWith("manual-") ? "relevo" : "urgente";
        void showSystemNotification({
          title: item.title,
          body: item.body,
          priority: item.priority,
          tag: item.tag,
          url: buildNotificationTargetUrl(notifTab, item.target),
        });
      }
    }
  }, [dateKey, permission, prefs, summary]);

  const updatePrefs = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      const next = { ...prefsRef.current, ...patch };
      prefsRef.current = next;
      setPrefs(next);
      saveNotificationPreferences(next);
      if (
        kitchenId &&
        permission === "granted" &&
        (patch.enabled !== undefined || patch.criticalOnly !== undefined)
      ) {
        void syncPushPreferencesToServer(
          kitchenId,
          { enabled: next.enabled, criticalOnly: next.criticalOnly },
          pushEndpointRef.current,
        );
      }
    },
    [kitchenId, permission],
  );

  const enableSystemNotifications = useCallback(async () => {
    const result = await requestSystemNotificationPermission();
    setPermission(result);

    if (result === "granted") {
      const nextPrefs = { ...prefsRef.current, enabled: true };
      prefsRef.current = nextPrefs;
      setPrefs(nextPrefs);
      saveNotificationPreferences(nextPrefs);
      const vapidKey = await fetchVapidPublicKeyFromServer();
      if (vapidKey && kitchenId) {
        const sub = await subscribeToWebPush(vapidKey);
        if (sub) {
          if (sub.endpoint) pushEndpointRef.current = sub.endpoint;
          const saved = await registerPushSubscriptionOnServer(kitchenId, sub, {
            enabled: nextPrefs.enabled,
            criticalOnly: nextPrefs.criticalOnly,
          });
          setPushSubscribed(saved);
        }
      }
      playAlertSound("info");
      void showSystemNotification({
        title: "Avisos APPCC activados ✓",
        body: "Recibirás alertas sonoras y avisos del turno en este dispositivo.",
        priority: "info",
        tag: "appcc-enabled",
        url: "/",
      });
      toast.success("Notificaciones activadas en este dispositivo ✓");
      return;
    }

    if (result === "denied") {
      toast.error("El navegador bloqueó los avisos. Actívalos en los permisos del sitio.");
      return;
    }

    toast.info("Tu navegador actual no soporta notificaciones nativas en segundo plano.");
  }, [kitchenId]);

  const promptInstallPwa = useCallback(async () => {
    const promptEvent = installEventRef.current;
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      installEventRef.current = null;
      setCanInstall(false);
    }
  }, []);

  const sendTestNotification = useCallback(
    async (priority: ReminderPriority = "warning") => {
      const played = prefs.soundEnabled ? playAlertSound(priority) : false;
      if (prefs.vibrateEnabled) triggerDeviceVibration(priority);

      if (pushSubscribed && kitchenId) {
        try {
          const res = await fetch("/api/push/test", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ kitchenId }),
          });
          if (res.ok) {
            toast.success("Aviso Push real enviado desde la VPS ✓");
            return;
          }
        } catch {
          // Fall back to local notification below
        }
      }

      if (permission === "granted" && prefs.enabled) {
        await showSystemNotification({
          title:
            priority === "critical"
              ? "Prueba crítica · Temperatura fuera de rango"
              : "Prueba de aviso · Cocina Segura",
          body: "Así sonarán y aparecerán tus recordatorios APPCC en el móvil.",
          priority,
          tag: "appcc-test",
          url: "/",
        });
        toast.success("Aviso de prueba enviado ✓");
        return;
      }

      if (played) {
        toast.info("Sonido reproducido ✓ Activa las notificaciones para verlo también en barra.");
      } else {
        toast.info("Activa el sonido o las notificaciones para probar la alerta.");
      }
    },
    [kitchenId, permission, prefs.enabled, prefs.soundEnabled, prefs.vibrateEnabled, pushSubscribed],
  );

  return {
    prefs,
    permission,
    isInstalled,
    isIos,
    canInstall,
    pushSubscribed,
    updatePrefs,
    enableSystemNotifications,
    promptInstallPwa,
    sendTestNotification,
  };
}
