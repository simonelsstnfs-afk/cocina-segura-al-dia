import { describe, expect, it } from "vitest";
import {
  createDefaultNotificationPreferences,
  extractDispatchableAlerts,
  getNewlyTriggeredAlerts,
  getNotificationPermissionState,
  isStandalonePwa,
  normalizeNotificationPreferences,
  playAlertSound,
  triggerDeviceVibration,
  urlBase64ToUint8Array,
} from "@/lib/pwa-notifications";
import type { NotificationsSummary } from "@/lib/reminders-engine";

function makeSummary(overrides: Partial<NotificationsSummary> = {}): NotificationsSummary {
  return {
    totalCount: overrides.totalCount ?? 3,
    attentionCount: overrides.attentionCount ?? 3,
    criticalCount: overrides.criticalCount ?? 1,
    hasOutOfRange: overrides.hasOutOfRange ?? true,
    badgeTone: overrides.badgeTone ?? "critical",
    urgentAlerts: overrides.urgentAlerts ?? [
      {
        id: "temp-t1",
        priority: "critical",
        title: "Cámara 1 fuera de rango (9°C)",
        detail: "Revisa y adjunta foto",
        badge: "Crítico",
        actionLabel: "Incidencia",
        actionTarget: "incident",
      },
      {
        id: "order-fruteria",
        priority: "warning",
        title: "Pedido Frutería antes de las 13:00",
        detail: "Quedan 30 min",
        badge: "Pedido",
        actionLabel: "Abrir",
        actionTarget: "proveedores",
      },
    ],
    manualReminders: overrides.manualReminders ?? [
      {
        id: "rem-1",
        title: "Revisar abatidor",
        detail: "Hacer antes de cerrar",
        dueDate: "2026-11-29",
        targetShift: "cierre",
        createdBy: "Norman",
        createdAt: "2026-11-29T10:00:00Z",
        done: false,
        source: "manual",
      },
      {
        id: "rem-2",
        title: "Ya completado",
        detail: "",
        dueDate: "2026-11-29",
        targetShift: "manana",
        createdBy: "Juanmi",
        createdAt: "2026-11-29T08:00:00Z",
        done: true,
        source: "manual",
      },
    ],
    undoneManualCount: overrides.undoneManualCount ?? 1,
    suggestions: overrides.suggestions ?? [],
    periodicSummary: overrides.periodicSummary ?? {
      tasks: [],
      overdueCount: 0,
      dueCount: 0,
      upcomingCount: 0,
      actionableCount: 0,
    },
  };
}

describe("pwa-notifications", () => {
  it("normalizes notification preferences safely", () => {
    expect(createDefaultNotificationPreferences()).toEqual({
      enabled: true,
      soundEnabled: true,
      vibrateEnabled: true,
      criticalOnly: false,
    });
    expect(normalizeNotificationPreferences({ soundEnabled: false, criticalOnly: true })).toEqual({
      enabled: true,
      soundEnabled: false,
      vibrateEnabled: true,
      criticalOnly: true,
    });
    expect(normalizeNotificationPreferences("invalid")).toEqual(
      createDefaultNotificationPreferences(),
    );
  });

  it("extracts dispatchable alerts excluding done manual reminders and respects criticalOnly", () => {
    const summary = makeSummary();
    const all = extractDispatchableAlerts(summary, {
      enabled: true,
      soundEnabled: true,
      vibrateEnabled: true,
      criticalOnly: false,
    });
    expect(all.map((a) => a.id)).toEqual(["temp-t1", "order-fruteria", "manual-rem-1"]);

    const criticalOnly = extractDispatchableAlerts(summary, {
      enabled: true,
      soundEnabled: true,
      vibrateEnabled: true,
      criticalOnly: true,
    });
    expect(criticalOnly.map((a) => a.id)).toEqual(["temp-t1"]);
  });

  it("deduplicates already seen alerts per dateKey and detects new or escalated alerts", () => {
    const alerts = extractDispatchableAlerts(makeSummary(), createDefaultNotificationPreferences());
    const first = getNewlyTriggeredAlerts(alerts, new Set(), "2026-11-29");
    expect(first.fresh).toHaveLength(3);

    const repeat = getNewlyTriggeredAlerts(alerts, first.nextSeenKeys, "2026-11-29");
    expect(repeat.fresh).toHaveLength(0);

    const escalated = alerts.map((item) =>
      item.id === "order-fruteria" ? { ...item, priority: "critical" as const } : item,
    );
    const second = getNewlyTriggeredAlerts(escalated, first.nextSeenKeys, "2026-11-29");
    expect(second.fresh.map((a) => a.id)).toEqual(["order-fruteria"]);

    const nextDay = getNewlyTriggeredAlerts(alerts, first.nextSeenKeys, "2026-11-30");
    expect(nextDay.fresh).toHaveLength(3);
  });

  it("converts URL-safe base64 VAPID keys into Uint8Array", () => {
    // "Hola" in URL-safe base64 without padding = "SG9sYQ"
    const bytes = urlBase64ToUint8Array("SG9sYQ");
    expect(Array.from(bytes)).toEqual([72, 111, 108, 97]);
  });

  it("handles browser audio, vibration, and notification checks safely in test environment", () => {
    expect(typeof getNotificationPermissionState()).toBe("string");
    expect(typeof playAlertSound("warning")).toBe("boolean");
    expect(typeof triggerDeviceVibration("critical")).toBe("boolean");
    expect(isStandalonePwa()).toBe(false);
  });
});
