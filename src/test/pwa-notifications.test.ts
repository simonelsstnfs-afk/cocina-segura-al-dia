import { describe, expect, it } from "vitest";
import {
  buildNotificationTargetUrl,
  buildPushDispatchPlan,
  createDefaultNotificationPreferences,
  extractDispatchableAlerts,
  getNewlyTriggeredAlerts,
  getNotificationPermissionState,
  isStandalonePwa,
  normalizeNotificationPreferences,
  parseNotificationLaunchUrl,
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

  it("builds and parses notification launch URLs safely", () => {
    const urgenteUrl = buildNotificationTargetUrl("urgente", "mediodia");
    expect(urgenteUrl).toBe("/?notif=urgente&area=mediodia");
    expect(parseNotificationLaunchUrl(urgenteUrl)).toEqual({
      tab: "urgente",
      area: "mediodia",
    });
    expect(parseNotificationLaunchUrl("/?notif=relevo")).toEqual({ tab: "relevo" });
    expect(parseNotificationLaunchUrl("?notif=cadencias&area=invalid_zone")).toEqual({
      tab: "cadencias",
    });
    expect(parseNotificationLaunchUrl("/?notif=unknown")).toBeNull();
    expect(parseNotificationLaunchUrl("/")).toBeNull();
  });

  it("plans background Web Push for critical/warning/info, handover notes, periodic summary, overlapping shifts, and device preferences", () => {
    const summary = makeSummary({
      urgentAlerts: [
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
        {
          id: "custom-info-1",
          priority: "info",
          title: "Revisar etiqueta de salsas",
          detail: "Turno mediodía",
          badge: "Info",
          actionLabel: "Ir a Mediodía",
          actionTarget: "mediodia",
        },
      ],
      manualReminders: [
        {
          id: "rem-due-tarde",
          title: "Revisar abatidor",
          detail: "Hacer antes de cerrar",
          dueDate: "2026-11-30",
          targetShift: "tarde",
          createdBy: "Norman",
          createdAt: "2026-11-30T10:00:00Z",
          done: false,
          source: "manual",
        },
        {
          id: "rem-future",
          title: "Pedido especial mañana",
          detail: "",
          dueDate: "2026-12-01",
          targetShift: "manana",
          createdBy: "Norman",
          createdAt: "2026-11-30T10:00:00Z",
          done: false,
          source: "manual",
        },
        {
          id: "rem-cierre",
          title: "Solo cierre",
          detail: "",
          dueDate: "2026-11-30",
          targetShift: "cierre",
          createdBy: "Norman",
          createdAt: "2026-11-30T10:00:00Z",
          done: false,
          source: "manual",
        },
      ],
      periodicSummary: {
        tasks: [
          {
            spec: {
              key: "checkSemanal:0",
              groupId: "checkSemanal",
              index: 0,
              cadence: "semanal",
              cadenceLabel: "Semanal",
              cadenceShortLabel: "Cada 7d",
              title: "Ventiladores: limpieza + revisar óxido",
              defaultIntervalDays: 7,
            },
            record: {
              lastDoneDate: "2026-11-20",
              intervalDays: 7,
              nextDueDate: "2026-11-27",
              lastDoneBy: "Norman",
            },
            daysUntilDue: -3,
            daysOverdue: 3,
            status: "overdue",
            statusLabel: "Vencida hace 3 días",
          },
        ],
        overdueCount: 1,
        dueCount: 0,
        upcomingCount: 0,
        actionableCount: 1,
      },
    });

    const plan = buildPushDispatchPlan({
      kitchenId: "kitchen-1",
      dateKey: "2026-11-30",
      summary,
      activeShifts: ["manana", "tarde"],
      hasOpenShiftNow: true,
      daySchedule: {
        dateKey: "2026-11-30",
        jefeStatus: "trabajo",
        segundoStatus: "trabajo",
        isOverridden: false,
        note: "",
        workingChefs: ["jefe", "segundo"],
        shifts: { manana: "jefe", tarde: "segundo", cierre: "segundo" },
      },
      subscriptions: [
        { id: "sub-jefe", userId: "u1", chefRole: "jefe", enabled: true, criticalOnly: false },
        { id: "sub-segundo", userId: "u2", chefRole: "segundo", enabled: true, criticalOnly: false },
        { id: "sub-segundo-crit", userId: "u2", chefRole: "segundo", enabled: true, criticalOnly: true },
        { id: "sub-paused", userId: "u1", chefRole: "jefe", enabled: false, criticalOnly: false },
      ],
    });

    const byKey = new Map(plan.map((item) => [item.dedupKey, item]));

    // Critical goes to both working shift chefs + criticalOnly sub (never paused)
    expect(byKey.get("kitchen-1:2026-11-30:temp-t1:critical")?.targetSubscriptionIds).toEqual([
      "sub-jefe",
      "sub-segundo",
      "sub-segundo-crit",
    ]);
    // Warning + custom info go to both overlapping working chefs, skipping criticalOnly and paused
    expect(byKey.get("kitchen-1:2026-11-30:order-fruteria:warning")?.targetSubscriptionIds).toEqual([
      "sub-jefe",
      "sub-segundo",
    ]);
    expect(byKey.get("kitchen-1:2026-11-30:custom-info-1:info")?.targetSubscriptionIds).toEqual([
      "sub-jefe",
      "sub-segundo",
    ]);
    expect(byKey.get("kitchen-1:2026-11-30:custom-info-1:info")?.payload.url).toBe(
      "/?notif=urgente&area=mediodia",
    );

    // Handover note for "tarde" goes strictly to tarde chef ("segundo"), opening Relevo tab
    expect(byKey.get("kitchen-1:2026-11-30:manual-rem-due-tarde")?.targetSubscriptionIds).toEqual([
      "sub-segundo",
    ]);
    expect(byKey.get("kitchen-1:2026-11-30:manual-rem-due-tarde")?.payload.url).toBe("/?notif=relevo");
    // Future date & off-shift handover notes are excluded
    expect(byKey.has("kitchen-1:2026-11-30:manual-rem-future")).toBe(false);
    expect(byKey.has("kitchen-1:2026-11-30:manual-rem-cierre")).toBe(false);

    // Periodic overdue summary is sent once per day opening Cadencias tab
    expect(byKey.get("kitchen-1:2026-11-30:periodic-overdue-summary")?.payload.url).toBe(
      "/?notif=cadencias",
    );

    // Off-hours suppresses periodic summary and respects day off ("segundo" off -> skipped)
    const offHoursPlan = buildPushDispatchPlan({
      kitchenId: "kitchen-1",
      dateKey: "2026-11-30",
      summary,
      activeShifts: ["manana"],
      hasOpenShiftNow: false,
      daySchedule: {
        dateKey: "2026-11-30",
        jefeStatus: "trabajo",
        segundoStatus: "libre",
        isOverridden: false,
        note: "",
        workingChefs: ["jefe"],
        shifts: { manana: "jefe", tarde: "jefe", cierre: "jefe" },
      },
      subscriptions: [
        { id: "sub-jefe", userId: "u1", chefRole: "jefe", enabled: true, criticalOnly: false },
        { id: "sub-segundo", userId: "u2", chefRole: "segundo", enabled: true, criticalOnly: false },
      ],
    });
    expect(offHoursPlan.some((m) => m.dedupKey.endsWith("periodic-overdue-summary"))).toBe(false);
    expect(offHoursPlan.every((m) => m.targetSubscriptionIds.every((id) => id === "sub-jefe"))).toBe(
      true,
    );
  });
});
