import { describe, expect, it } from "vitest";
import {
  CHECKLIST_GROUPS,
  buildAdminPendingSummary,
  buildSanidadReport,
  calculateProgress,
  checkItemKey,
  createEmptyDraft,
  evaluatePeriodicTask,
  getPendingControls,
  getPeriodicTaskSpecsFromGroups,
  isPeriodicGroupId,
  markPeriodicTaskDone,
  setPeriodicTaskLastDone,
} from "@/lib/appcc-data";
import { normalizeDraftForDay } from "@/lib/kitchen-sync";

describe("periodic-tasks cadence engine (Hito 2)", () => {
  it("extracts all 14 weekly, fortnightly, and monthly task specs", () => {
    const specs = getPeriodicTaskSpecsFromGroups(CHECKLIST_GROUPS);
    expect(specs).toHaveLength(14);
    expect(specs.filter((s) => s.cadence === "semanal")).toHaveLength(8);
    expect(specs.filter((s) => s.cadence === "quincenal")).toHaveLength(5);
    expect(specs.filter((s) => s.cadence === "mensual")).toHaveLength(1);
  });

  it("evaluates never, ok, upcoming, due, and overdue states accurately", () => {
    const specs = getPeriodicTaskSpecsFromGroups(CHECKLIST_GROUPS);
    const weekly0 = specs.find((s) => s.key === "checkSemanal:0");
    expect(weekly0).toBeDefined();
    if (!weekly0) return;

    expect(evaluatePeriodicTask(weekly0, {}, "2026-11-28").status).toBe("never");

    const map = markPeriodicTaskDone({}, "checkSemanal:0", "2026-11-20", "Norman", 7);
    expect(map["checkSemanal:0"]?.nextDueDate).toBe("2026-11-27");

    expect(evaluatePeriodicTask(weekly0, map, "2026-11-24")).toMatchObject({
      status: "ok",
      daysUntilDue: 3,
      daysOverdue: 0,
    });
    expect(evaluatePeriodicTask(weekly0, map, "2026-11-25")).toMatchObject({
      status: "upcoming",
      daysUntilDue: 2,
      daysOverdue: 0,
    });
    expect(evaluatePeriodicTask(weekly0, map, "2026-11-27")).toMatchObject({
      status: "due",
      daysUntilDue: 0,
      daysOverdue: 0,
    });
    expect(evaluatePeriodicTask(weekly0, map, "2026-11-30")).toMatchObject({
      status: "overdue",
      daysUntilDue: -3,
      daysOverdue: 3,
    });
  });

  it("preserves periodicTasks across day rollover while resetting daily checks", () => {
    const yesterdayDraft = createEmptyDraft("2026-11-27");
    yesterdayDraft.checks[checkItemKey("checkTarde", 0)] = true;
    yesterdayDraft.periodicTasks = markPeriodicTaskDone(
      {},
      "checkSemanal:0",
      "2026-11-27",
      "Juanmi",
      7,
    );
    yesterdayDraft.showCookingCleaning = { lastCleaning: "2026-11-20", nextCleaning: "2026-12-05" };

    const rolled = normalizeDraftForDay(yesterdayDraft, "2026-11-28");
    expect(rolled.dateKey).toBe("2026-11-28");
    expect(rolled.checks).toEqual({});
    expect(rolled.periodicTasks?.["checkSemanal:0"]).toEqual({
      lastDoneDate: "2026-11-27",
      intervalDays: 7,
      nextDueDate: "2026-12-04",
      lastDoneBy: "Juanmi",
    });
    expect(rolled.periodicTasks?.["checkQuincenal:4"]).toEqual({
      lastDoneDate: "2026-11-20",
      intervalDays: 15,
      nextDueDate: "2026-12-05",
      lastDoneBy: "",
    });
  });

  it("keeps daily shift sign-offs unblocked by periodic tasks while reporting due/overdue counts to admin", () => {
    const dailyChecks: Record<string, boolean> = {};
    for (const group of CHECKLIST_GROUPS.filter((g) => g.shift === "tarde" && !isPeriodicGroupId(g.id))) {
      group.items.forEach((_, idx) => {
        dailyChecks[checkItemKey(group.id, idx)] = true;
      });
    }

    const periodicDue = setPeriodicTaskLastDone({}, "checkSemanal:0", "2026-11-21", "Norman", 7);
    expect(getPendingControls("tarde", {}, dailyChecks, periodicDue, "2026-11-28")).toEqual([]);

    const periodicOverdue = setPeriodicTaskLastDone(periodicDue, "checkMensual:0", "2026-10-25", "Juanmi", 30);
    expect(getPendingControls("tarde", {}, dailyChecks, periodicOverdue, "2026-11-28")).toEqual([]);

    const draft = createEmptyDraft("2026-11-28");
    draft.checks = dailyChecks;
    draft.periodicTasks = periodicOverdue;
    const summary = buildAdminPendingSummary(draft, {}, { completed: 0, total: 0 });
    expect(summary.periodicDueCount).toBe(1);
    expect(summary.periodicOverdueCount).toBe(1);
    expect(summary.shifts.find((s) => s.shift === "tarde")?.pending).toEqual([]);
  });

  it("includes periodic cadence traceability in the Sanidad report", () => {
    const periodic = markPeriodicTaskDone({}, "checkSemanal:0", "2026-11-26", "Norman", 7);
    const report = buildSanidadReport(
      [],
      {},
      [],
      "20",
      "2026-11-28",
      undefined,
      undefined,
      undefined,
      "NORMAN ELIE Y JUANMI",
      undefined,
      periodic,
    );
    expect(report).toContain("TAREAS PERIÓDICAS (SEMANAL, QUINCENAL Y MENSUAL):");
    expect(report).toContain("Ventiladores: limpieza + revisar óxido | Última: 2026-11-26 (Norman) | Próxima: 2026-12-03");
  });

  it("counts up-to-date periodic tasks toward global daily progress without changing legacy 2-arg calculateProgress", () => {
    const periodic = setPeriodicTaskLastDone({}, "checkSemanal:0", "2026-11-26", "Norman", 7); // next 2026-12-03 -> ok on 2026-11-28
    expect(calculateProgress({}, {}).completed).toBe(0);
    expect(calculateProgress({}, {}, periodic, "2026-11-28").completed).toBe(1);

    const overdue = setPeriodicTaskLastDone({}, "checkSemanal:0", "2026-11-18", "Norman", 7); // next 2026-11-25 -> overdue on 2026-11-28
    expect(calculateProgress({}, {}, overdue, "2026-11-28").completed).toBe(0);
  });
});
