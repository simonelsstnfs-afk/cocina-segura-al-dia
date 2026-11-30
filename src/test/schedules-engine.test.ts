import { describe, expect, it } from "vitest";
import {
  CAMARAS,
  CHECKLIST_GROUPS,
  buildSanidadReport,
  checkItemKey,
  createEmptyDraft,
  resolveBuffetOpeningItems,
  resolveStaffDiningItems,
} from "@/lib/appcc-data";
import {
  ALERT_TARGET_LABELS,
  HOTEL_3_SHIFTS_PRESET_SCHEDULES,
  createDefaultKitchenConfig,
  deriveGroupShiftFromBlockIds,
  getActiveServiceSchedule,
  normalizeKitchenConfig,
  resolveAlertRuleTriggerMinutes,
  resolveChecklistGroups,
  updateServiceSchedule,
  validateServiceWithinBlock,
  type KitchenConfig,
} from "@/lib/kitchen-config";
import { buildAutomaticReminders } from "@/lib/reminders-engine";
import {
  getBlockIdForZoneId,
  getBlockOverlapPairs,
  getEnabledTimelineBlocks,
  getGroupsForTimelineBlock,
  getMatchingTimelineBlocks,
  getTimelineBlockForMinutes,
  getUnassignedDailyGroups,
  getZoneIdForBlockId,
  resolveTimelineBlocks,
  sortGroupsChronologicallyForBlock,
} from "@/lib/timeline-blocks";

describe("Unified Schedules, Overlapping Shifts & Alert Engine", () => {
  it("supports overlapping hotel shifts (03-11, 08-16, 14-22), toggling franjas, and gap fallback without hardcoding", () => {
    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      blockSchedules: {
        apertura: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.apertura },
        servicio_mediodia: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.servicio_mediodia },
        tarde_revision: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.tarde_revision },
        cierre_noche: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.cierre_noche }, // enabled: false
      },
    };

    const groups = resolveChecklistGroups(CHECKLIST_GROUPS, config);
    const blocks = resolveTimelineBlocks(config, groups);
    const enabledBlocks = getEnabledTimelineBlocks(blocks);

    // 3 shifts enabled, Cierre disabled -> closure tasks reassigned to last active shift (tarde_revision)
    expect(enabledBlocks.map((b) => b.id)).toEqual([
      "apertura",
      "servicio_mediodia",
      "tarde_revision",
    ]);
    const cierreBlock = blocks.find((b) => b.id === "cierre_noche");
    const tardeBlock = blocks.find((b) => b.id === "tarde_revision");
    expect(cierreBlock?.enabled).toBe(false);
    expect(tardeBlock?.groupIds).toContain("checkCierre");
    expect(tardeBlock?.groupIds).toContain("checkCamaras");

    // 05:00 -> only Mañana active
    expect(getMatchingTimelineBlocks(5 * 60, enabledBlocks).map((b) => b.id)).toEqual(["apertura"]);
    expect(getTimelineBlockForMinutes(5 * 60, enabledBlocks).id).toBe("apertura");

    // 09:30 -> both Mañana (03-11) and Mediodía (08-16) active; primary picks most recently started (Mediodía)
    expect(getMatchingTimelineBlocks(9 * 60 + 30, enabledBlocks).map((b) => b.id)).toEqual([
      "apertura",
      "servicio_mediodia",
    ]);
    expect(getTimelineBlockForMinutes(9 * 60 + 30, enabledBlocks).id).toBe("servicio_mediodia");

    // 15:00 -> both Mediodía (08-16) and Tarde (14-22) active; primary picks Tarde
    expect(getMatchingTimelineBlocks(15 * 60, enabledBlocks).map((b) => b.id)).toEqual([
      "servicio_mediodia",
      "tarde_revision",
    ]);
    expect(getTimelineBlockForMinutes(15 * 60, enabledBlocks).id).toBe("tarde_revision");

    // 23:30 (between shifts with Cierre disabled) -> empty matching, picks next active shift (apertura 03:00), never legacy cierre
    expect(getMatchingTimelineBlocks(23 * 60 + 30, enabledBlocks)).toEqual([]);
    expect(getTimelineBlockForMinutes(23 * 60 + 30, enabledBlocks).id).toBe("apertura");

    // Detects clean overlap ranges
    const overlaps = getBlockOverlapPairs(enabledBlocks);
    expect(overlaps.map((o) => `${o.a.id}+${o.b.id}:${o.overlapRange}`)).toEqual([
      "apertura+servicio_mediodia:08:00 – 11:00",
      "servicio_mediodia+tarde_revision:14:00 – 16:00",
    ]);

    // Disabling ALL shifts forces at least 1 active shift ("apertura")
    const normalizedAllOff = normalizeKitchenConfig({
      blockSchedules: {
        apertura: { startTime: "06:00", endTime: "12:00", enabled: false },
        servicio_mediodia: { startTime: "12:00", endTime: "16:00", enabled: false },
        tarde_revision: { startTime: "16:00", endTime: "20:00", enabled: false },
        cierre_noche: { startTime: "20:00", endTime: "06:00", enabled: false },
      },
    });
    expect(normalizedAllOff.blockSchedules.apertura?.enabled).toBe(true);
  });

  it("unifies serviceSchedules across Quality, Sanidad report, Alerts, and seasonalEnabled=false", () => {
    let config = createDefaultKitchenConfig();
    config = updateServiceSchedule(config, "desayuno", { openTime: "07:00", closeTime: "10:00" });
    config = updateServiceSchedule(config, "almuerzo", { openTime: "12:30", closeTime: "15:15" });
    config = updateServiceSchedule(config, "cena", {
      openTime: "19:30",
      closeTime: "22:30",
      winterOpenTime: "18:00",
      winterCloseTime: "21:00",
    });
    config = updateServiceSchedule(config, "staffLunch", { openTime: "12:00", closeTime: "14:30" });
    config.seasonalEnabled = false;

    const normalized = normalizeKitchenConfig(config);
    expect(normalized.serviceTimes.desayunoOpen).toBe("07:00");
    expect(normalized.serviceTimes.lunchOpen).toBe("12:30");
    expect(normalized.serviceTimes.dinnerVeranoOpen).toBe("19:30");

    // seasonalEnabled=false ignores invierno and removes seasonal labels
    const dinnerSched = getActiveServiceSchedule("cena", normalized, "invierno");
    expect(dinnerSched.openTime).toBe("19:30");
    expect(dinnerSched.activeRange).toBe("19:30 a 22:30");
    expect(dinnerSched.hasSeasonalDiff).toBe(false);

    const buffetItems = resolveBuffetOpeningItems(normalized, "invierno");
    expect(buffetItems.find((i) => i.id === "lunchOk")?.activeHours).toBe("12:30 a 15:15");
    expect(buffetItems.find((i) => i.id === "dinnerOk")?.activeHours).toBe("19:30 a 22:30");
    expect(resolveStaffDiningItems(normalized, "invierno").find((i) => i.id === "staffLunchOk")?.hours).toBe(
      "12:00 a 14:30",
    );

    const report = buildSanidadReport(
      [],
      {},
      [],
      "20",
      "2026-11-30",
      undefined,
      undefined,
      undefined,
      "NORMAN Y JUANMI",
      {
        season: "invierno",
        lunchOk: true,
        dinnerOk: false,
        poolBarOk: false,
        staffBreakfastOk: false,
        staffLunchOk: false,
        staffDinnerOk: false,
      },
      undefined,
      undefined,
      CAMARAS,
      normalized,
    );
    expect(report).toContain("APERTURA DE BUFETS Y BAR PISCINA:");
    expect(report).not.toContain("(Temporada:");
    expect(report).toContain("12:30 a 15:15");
    expect(report).toContain("19:30 a 22:30");

    // Service-to-block validation detects misalignment
    const misalignedCheck = validateServiceWithinBlock("desayuno", "servicio_mediodia", normalized, "verano");
    expect(misalignedCheck.isInside).toBe(false);
    const alignedCheck = validateServiceWithinBlock("desayuno", "apertura", normalized, "verano");
    expect(alignedCheck.isInside).toBe(true);
  });

  it("bounds breakfast machine alerts, honors hiddenTaskKeys/alertSettings, and syncs dynamic deadline label", () => {
    const baseConfig = createDefaultKitchenConfig();
    baseConfig.serviceTimes.breakfastMachinesDeadline = "10:30";

    const groups = resolveChecklistGroups(CHECKLIST_GROUPS, baseConfig);
    const machinesGroup = groups.find((g) => g.id === "checkDesayunoMaquinas");
    expect(machinesGroup?.title).toContain("10:30");
    expect(machinesGroup?.items[0]).toContain("10:30");
    expect(machinesGroup?.scheduledTime).toBe("10:30");

    const draft = createEmptyDraft("2026-11-30");
    draft.ordersDone = { frutas_verduras: true, panesa: true, pasteleria: true, economato: true };
    draft.kitchenConfig = baseConfig;

    // 10:15 (within 10:30 window) -> fires critical
    const activeAlerts = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 10 * 60 + 15,
      config: baseConfig,
      groups,
    });
    expect(activeAlerts.some((r) => r.id === "auto-breakfast-machines")).toBe(true);

    // 16:00 (past 10:30 + 90m = 12:00) -> no stale afternoon spam
    const afternoonAlerts = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 16 * 60,
      config: baseConfig,
      groups,
    });
    expect(afternoonAlerts.some((r) => r.id === "auto-breakfast-machines")).toBe(false);

    // Hiding both coffee & juice machines silences alert completely
    const hiddenConfig: KitchenConfig = {
      ...baseConfig,
      hiddenTaskKeys: ["checkDesayunoMaquinas:0", "checkDesayunoMaquinas:1"],
    };
    const hiddenAlerts = buildAutomaticReminders({
      draft: { ...draft, kitchenConfig: hiddenConfig },
      dateKey: "2026-11-30",
      nowMinutes: 10 * 60 + 15,
      config: hiddenConfig,
    });
    expect(hiddenAlerts.some((r) => r.id === "auto-breakfast-machines")).toBe(false);

    // Turning off alertSettings.breakfastMachinesEnabled also silences it
    const pausedConfig: KitchenConfig = {
      ...baseConfig,
      alertSettings: { ...baseConfig.alertSettings, breakfastMachinesEnabled: false },
    };
    const pausedAlerts = buildAutomaticReminders({
      draft: { ...draft, kitchenConfig: pausedConfig },
      dateKey: "2026-11-30",
      nowMinutes: 10 * 60 + 15,
      config: pausedConfig,
      groups,
    });
    expect(pausedAlerts.some((r) => r.id === "auto-breakfast-machines")).toBe(false);
  });

  it("sorts groups chronologically relative to shift opening and auto-silences block/service-linked alerts", () => {
    const ordered = sortGroupsChronologicallyForBlock(
      [
        { id: "g3", scheduledTime: undefined },
        { id: "g1", scheduledTime: "01:00" },
        { id: "g2", scheduledTime: "22:30" },
      ],
      20 * 60, // shift starts at 20:00 across midnight
    );
    expect(ordered.map((g) => g.id)).toEqual(["g2", "g1", "g3"]);

    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      customAlertRules: [
        {
          id: "rule_missing_time",
          enabled: true,
          title: "Tarea sin hora",
          detail: "",
          anchor: "taskTime",
          fixedTime: "09:00",
          offsetMinutes: 0,
          windowDurationMinutes: 45,
          targetArea: "manana",
          priority: "warning",
          weekdays: [],
          taskKey: "checkManana:0", // has no scheduledTime!
        },
        {
          id: "rule_quim_block",
          enabled: true,
          title: "Revisar químicos",
          detail: "",
          anchor: "fixed",
          fixedTime: "09:30",
          offsetMinutes: 0,
          windowDurationMinutes: 60,
          targetArea: "manana",
          priority: "warning",
          weekdays: [],
          groupId: "checkQuim",
        },
        {
          id: "rule_lunch_svc",
          enabled: true,
          title: "Abrir bufet mediodía",
          detail: "",
          anchor: "lunchOpen",
          fixedTime: "13:00",
          offsetMinutes: -30,
          windowDurationMinutes: 60,
          targetArea: "calidad",
          priority: "warning",
          weekdays: [],
          serviceId: "tarde",
        },
      ],
    };

    // rule_missing_time does NOT invent phantom 09:00
    expect(resolveAlertRuleTriggerMinutes(config.customAlertRules[0]!, config, "verano")).toBeNull();

    const draft = createEmptyDraft("2026-11-30");
    draft.kitchenConfig = config;
    draft.ordersDone = { frutas_verduras: true, panesa: true, pasteleria: true, economato: true };

    const active = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 9 * 60 + 40,
      config,
    });
    expect(active.some((r) => r.id === "auto-custom-rule_quim_block")).toBe(true);

    // Completing all 3 items of checkQuim silences rule_quim_block
    draft.checks[checkItemKey("checkQuim", 0)] = true;
    draft.checks[checkItemKey("checkQuim", 1)] = true;
    draft.checks[checkItemKey("checkQuim", 2)] = true;
    const afterQuim = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 9 * 60 + 40,
      config,
    });
    expect(afterQuim.some((r) => r.id === "auto-custom-rule_quim_block")).toBe(false);

    // Marking buffetOpening.lunchOk silences rule_lunch_svc
    const beforeLunch = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 12 * 60 + 40,
      config,
    });
    expect(beforeLunch.some((r) => r.id === "auto-custom-rule_lunch_svc")).toBe(true);

    draft.buffetOpening.lunchOk = true;
    const afterLunch = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 12 * 60 + 40,
      config,
    });
    expect(afterLunch.some((r) => r.id === "auto-custom-rule_lunch_svc")).toBe(false);
  });

  it("derives group shift from block IDs, isolates Mediodía-only custom blocks, detects Solo en Zonas, and supports targetArea mediodia", () => {
    expect(deriveGroupShiftFromBlockIds(["apertura"])).toBe("manana");
    expect(deriveGroupShiftFromBlockIds(["servicio_mediodia"])).toBe("tarde");
    expect(deriveGroupShiftFromBlockIds(["tarde_revision"])).toBe("tarde");
    expect(deriveGroupShiftFromBlockIds(["cierre_noche"])).toBe("cierre");
    expect(deriveGroupShiftFromBlockIds([], "cierre")).toBe("cierre");

    expect(getBlockIdForZoneId("mediodia")).toBe("servicio_mediodia");
    expect(getZoneIdForBlockId("servicio_mediodia")).toBe("mediodia");
    expect(ALERT_TARGET_LABELS.mediodia).toBe("Mediodía");

    const config = normalizeKitchenConfig({
      ...createDefaultKitchenConfig(),
      blockSchedules: {
        apertura: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.apertura },
        servicio_mediodia: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.servicio_mediodia },
        tarde_revision: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.tarde_revision },
        cierre_noche: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.cierre_noche },
      },
      customGroups: [
        {
          id: "custom_grp:pase_mediodia",
          title: "Pase Mediodía",
          shift: deriveGroupShiftFromBlockIds(["servicio_mediodia"]),
          blockIds: ["servicio_mediodia"],
        },
        {
          id: "custom_grp:solo_zonas",
          title: "Solo Zonas Extra",
          shift: "manana",
          blockIds: [],
        },
      ],
      customAlertRules: [
        {
          id: "rule_mediodia_target",
          enabled: true,
          title: "Revisar pase mediodía",
          detail: "",
          anchor: "fixed",
          fixedTime: "12:15",
          offsetMinutes: 0,
          windowDurationMinutes: 45,
          targetArea: "mediodia",
          priority: "warning",
          weekdays: [],
        },
      ],
    });

    const groups = resolveChecklistGroups(CHECKLIST_GROUPS, config);
    const blocks = resolveTimelineBlocks(config, groups);

    const mediodiaGroups = getGroupsForTimelineBlock("servicio_mediodia", groups, blocks);
    const tardeGroups = getGroupsForTimelineBlock("tarde_revision", groups, blocks);
    expect(mediodiaGroups.some((g) => g.id === "custom_grp:pase_mediodia")).toBe(true);
    expect(tardeGroups.some((g) => g.id === "custom_grp:pase_mediodia")).toBe(false);
    // Shared built-in group still appears in both shifts
    expect(mediodiaGroups.some((g) => g.id === "checkTarde")).toBe(true);
    expect(tardeGroups.some((g) => g.id === "checkTarde")).toBe(true);

    const unassigned = getUnassignedDailyGroups(groups, blocks);
    expect(unassigned.map((g) => g.id)).toContain("custom_grp:solo_zonas");
    expect(unassigned.some((g) => g.id === "custom_grp:pase_mediodia")).toBe(false);
    expect(config.customAlertRules[0]?.targetArea).toBe("mediodia");
  });
});
