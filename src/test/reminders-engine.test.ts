import { describe, expect, it } from "vitest";
import { checkItemKey, createEmptyDraft, setPeriodicTaskLastDone } from "@/lib/appcc-data";
import { normalizeDraftForDay } from "@/lib/kitchen-sync";
import {
  buildAutomaticReminders,
  buildNotificationsSummary,
  buildSuggestedReminders,
  createManualReminder,
  deleteManualReminder,
  getDefaultNotificationsTab,
  getNextShiftAndDate,
  getVisibleManualReminders,
  toggleManualReminder,
} from "@/lib/reminders-engine";

describe("reminders-engine (Hito 3)", () => {
  it("builds priority-sorted automatic reminders for temperatures, orders, machines, buffet season, fryers, and periodic tasks", () => {
    const draft = createEmptyDraft("2026-11-30"); // Monday (frutas_verduras, panesa, pasteleria, economato)
    draft.temps = { t0: "8" }; // out of range (0..4)
    draft.fryers[0]!.polars = "16"; // warning >= 14%
    draft.buffetOpening.season = "invierno";
    draft.periodicTasks = setPeriodicTaskLastDone({}, "checkSemanal:0", "2026-11-20", "Norman", 7); // overdue 3d
    // Also mark showCookingCleaning overdue separately to test deduplication when checkQuincenal:4 is present
    draft.periodicTasks = setPeriodicTaskLastDone(
      draft.periodicTasks,
      "checkQuincenal:4",
      "2026-11-10",
      "Norman",
      15,
    );
    draft.showCookingCleaning = { lastCleaning: "2026-11-10", nextCleaning: "2026-11-25" };

    // 11:15 AM (675 min): breakfast machines near 11:30 -> critical; 10:00 orders -> critical; invierno dinner 18:30 (1110) not in window yet
    const morningAlerts = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 11 * 60 + 15,
    });

    const ids = morningAlerts.map((r) => r.id);
    expect(ids).toContain("auto-out-of-range");
    expect(ids).toContain("auto-breakfast-machines");
    expect(ids).toContain("auto-order-frutas_verduras");
    expect(ids).toContain("auto-periodic-checkSemanal:0");
    expect(ids).toContain("auto-periodic-checkQuincenal:4");
    expect(ids).not.toContain("auto-show-cooking"); // deduplicated against checkQuincenal:4
    expect(ids).toContain("auto-fryer-f1");
    expect(morningAlerts[0]?.priority).toBe("critical");

    // 18:10 (1090 min): invierno dinner (18:30) is inside warn window, whereas verano dinner (19:00) would be too early (warn starts 18:15)
    const inviernoDinner = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 18 * 60 + 10,
    });
    expect(inviernoDinner.map((r) => r.id)).toContain("auto-buffet-dinnerOk");

    draft.buffetOpening.season = "verano";
    const veranoTooEarly = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 18 * 60 + 10,
    });
    expect(veranoTooEarly.map((r) => r.id)).not.toContain("auto-buffet-dinnerOk");
  });

  it("suggests 1-tap reminders for out-of-range temps, high fryer polars, and maintenance notes, and respects accepted/dismissed state", () => {
    const draft = createEmptyDraft("2026-11-28");
    draft.temps = { t3: "9" }; // Cámara Pescadería out of range
    draft.fryers[0]!.polars = "15"; // warning >= 14%
    draft.accion = "Avisado a mantenimiento por fuga en junta de puerta";

    const suggestions = buildSuggestedReminders({
      draft,
      dateKey: "2026-11-28",
      currentShift: "tarde",
      existingReminders: [],
      dismissedSuggestions: [],
    });

    expect(suggestions.map((s) => s.suggestionKey)).toEqual([
      "temp:t3:2026-11-28",
      "fryer-prep:f1:2026-11-28",
      "incident-followup:2026-11-28",
    ]);
    expect(suggestions[1]?.dueDate).toBe("2026-11-29"); // prep tomorrow
    expect(suggestions[2]?.targetShift).toBe("cierre"); // next shift after tarde

    // Accept one, dismiss one -> only one suggestion remains
    const accepted = createManualReminder({
      id: "r1",
      title: suggestions[0]!.title,
      dueDate: suggestions[0]!.dueDate,
      targetShift: suggestions[0]!.targetShift,
      createdBy: "Norman",
      nowIso: "2026-11-28T13:00:00Z",
      source: "suggested",
      suggestionKey: suggestions[0]!.suggestionKey,
    });

    const remaining = buildSuggestedReminders({
      draft,
      dateKey: "2026-11-28",
      currentShift: "tarde",
      existingReminders: [accepted],
      dismissedSuggestions: ["fryer-prep:f1:2026-11-28"],
    });
    expect(remaining.map((s) => s.suggestionKey)).toEqual(["incident-followup:2026-11-28"]);
  });

  it("manages handover reminder lifecycle and preserves undone reminders across day rollover", () => {
    expect(getNextShiftAndDate("manana", "2026-11-28")).toEqual({ shift: "tarde", dueDate: "2026-11-28" });
    expect(getNextShiftAndDate("tarde", "2026-11-28")).toEqual({ shift: "cierre", dueDate: "2026-11-28" });
    expect(getNextShiftAndDate("cierre", "2026-11-28")).toEqual({ shift: "manana", dueDate: "2026-11-29" });

    const r1 = createManualReminder({
      id: "r1",
      title: "Descongelar merluza",
      dueDate: "2026-11-28",
      targetShift: "manana",
      createdBy: "Norman",
      nowIso: "2026-11-27T21:00:00Z",
    });
    const r2 = createManualReminder({
      id: "r2",
      title: "Limpiar filtro campana",
      dueDate: "2026-11-27",
      targetShift: "cierre",
      createdBy: "Juanmi",
      nowIso: "2026-11-27T18:00:00Z",
    });

    let list = [r1, r2];
    list = toggleManualReminder(list, "r2", "Juanmi", "2026-11-27T22:00:00Z");
    expect(list.find((r) => r.id === "r2")?.done).toBe(true);

    const visible = getVisibleManualReminders(list, "2026-11-27");
    expect(visible[0]?.id).toBe("r1"); // undone comes before done

    const yesterdayDraft = createEmptyDraft("2026-11-27");
    yesterdayDraft.manualReminders = list;
    yesterdayDraft.dismissedSuggestions = ["temp:t0:2026-11-27"];

    const rolled = normalizeDraftForDay(yesterdayDraft, "2026-11-28");
    expect(rolled.manualReminders?.map((r) => r.id)).toEqual(["r1"]); // r2 (done) cleared; r1 (undone) preserved
    expect(rolled.dismissedSuggestions).toEqual([]);

    expect(deleteManualReminder(rolled.manualReminders ?? [], "r1")).toEqual([]);
  });

  it("aggregates grouped notifications summary, excludes periodic spam from urgentAlerts, and selects default tab", () => {
    const cleanChecks = {
      [checkItemKey("checkDesayunoMaquinas", 0)]: true,
      [checkItemKey("checkDesayunoMaquinas", 1)]: true,
    };
    const cleanDraft = createEmptyDraft("2026-11-28");
    // Mark Saturday's only order (pasteleria) and breakfast machines done
    cleanDraft.ordersDone = { pasteleria: true };
    cleanDraft.checks = { ...cleanChecks };
    const neutralSummary = buildNotificationsSummary({
      draft: cleanDraft,
      dateKey: "2026-11-28",
      nowMinutes: 15 * 60,
      currentShift: "tarde",
    });
    expect(neutralSummary.urgentAlerts).toEqual([]);
    expect(neutralSummary.periodicSummary.actionableCount).toBe(0);
    expect(neutralSummary.totalCount).toBe(0);
    expect(neutralSummary.badgeTone).toBe("neutral");
    expect(getDefaultNotificationsTab(neutralSummary)).toBe("relevo");

    // Periodic upcoming/due/overdue grouped without polluting urgentAlerts
    const periodicDraft = createEmptyDraft("2026-11-28");
    periodicDraft.ordersDone = { pasteleria: true };
    periodicDraft.checks = { ...cleanChecks };
    periodicDraft.periodicTasks = setPeriodicTaskLastDone({}, "checkSemanal:0", "2026-11-18", "Norman", 7); // overdue
    periodicDraft.periodicTasks = setPeriodicTaskLastDone(
      periodicDraft.periodicTasks,
      "checkSemanal:1",
      "2026-11-22",
      "Norman",
      7,
    ); // upcoming (1d) — excluded from actionableCount
    periodicDraft.manualReminders = [
      createManualReminder({
        id: "handover-1",
        title: "Preparar masa",
        dueDate: "2026-11-28",
        targetShift: "cierre",
        createdBy: "Juanmi",
        nowIso: "2026-11-28T14:00:00Z",
      }),
    ];

    const summary = buildNotificationsSummary({
      draft: periodicDraft,
      dateKey: "2026-11-28",
      nowMinutes: 15 * 60,
      currentShift: "tarde",
    });
    expect(summary.urgentAlerts).toEqual([]);
    expect(summary.periodicSummary.overdueCount).toBe(1);
    expect(summary.periodicSummary.upcomingCount).toBe(1);
    expect(summary.periodicSummary.actionableCount).toBe(1);
    expect(summary.undoneManualCount).toBe(1);
    expect(summary.totalCount).toBe(2);
    expect(summary.badgeTone).toBe("critical");
    expect(getDefaultNotificationsTab(summary)).toBe("relevo");
  });

  it("escalates afternoon supplier order deadlines (e.g. 15:00) through info -> warning -> critical", () => {
    const draft = createEmptyDraft("2026-11-30"); // Monday: Panesa deadline is 15:00
    draft.ordersDone = { frutas_verduras: true, pasteleria: true, economato: true };

    const morningInfo = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 10 * 60,
    }).find((r) => r.id === "auto-order-panesa");
    expect(morningInfo?.priority).toBe("info");
    expect(morningInfo?.badge).toBe("Hoy");

    const warningWindow = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 13 * 60 + 30,
    }).find((r) => r.id === "auto-order-panesa");
    expect(warningWindow?.priority).toBe("warning");
    expect(warningWindow?.badge).toBe("Cierra 15:00");

    const criticalWindow = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 14 * 60 + 35,
    }).find((r) => r.id === "auto-order-panesa");
    expect(criticalWindow?.priority).toBe("critical");
    expect(criticalWindow?.badge).toBe("Antes 15:00");
  });
});
