import { describe, expect, it } from "vitest";
import {
  CAMARAS,
  CHECKLIST_GROUPS,
  TOTAL_ITEMS,
  buildSanidadReport,
  calculateProgress,
  calculateQualityProgress,
  checkItemKey,
  createEmptyDraft,
  getFryerStatus,
  getGroupItemKey,
  getOutOfRangeCameras,
  getPendingControls,
  getQualityOutOfRange,
  validateSignOff,
} from "@/lib/appcc-data";
import {
  createDefaultKitchenConfig,
  formatBlockTimeWindow,
  getTaskScheduledTime,
  normalizeKitchenConfig,
  resolveAlertRuleTriggerMinutes,
  resolveCameras,
  resolveChecklistGroups,
  type KitchenConfig,
} from "@/lib/kitchen-config";
import { normalizeDraftForDay } from "@/lib/kitchen-sync";
import { buildAutomaticReminders, buildNotificationsSummary } from "@/lib/reminders-engine";
import { getTimelineBlockForMinutes, resolveTimelineBlocks } from "@/lib/timeline-blocks";

describe("kitchen-config & customization (Hito 3.5)", () => {
  it("resolves default groups identically to CHECKLIST_GROUPS and keeps 121 items", () => {
    const config = createDefaultKitchenConfig();
    const resolved = resolveChecklistGroups(CHECKLIST_GROUPS, config);

    expect(resolved.map((g) => g.id)).toEqual(CHECKLIST_GROUPS.map((g) => g.id));
    expect(resolved.map((g) => g.items)).toEqual(CHECKLIST_GROUPS.map((g) => g.items));

    const progress = calculateProgress({}, {}, undefined, undefined, resolved);
    expect(progress.total).toBe(TOTAL_ITEMS);
  });

  it("adds custom daily and periodic tasks, hides/restores base tasks, and moves tasks without shifting keys", () => {
    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      hiddenTaskKeys: ["checkManana:0"], // Oculta "FIFO revisado en todas las cámaras"
      taskOverrides: {
        "checkManana:1": {
          title: "Caducidades revisadas (lácteos y salsas)",
          targetGroupId: "checkCierre",
        },
        "checkSemanal:0": {
          intervalDays: 10,
        },
      },
      customTasks: [
        {
          id: "custom:abatidor_junta",
          title: "Revisar junta y desagüe del abatidor",
          cadence: "diaria",
          groupId: "checkManana",
          shift: "manana",
        },
        {
          id: "custom:campana_ext",
          title: "Desmontar y desengrasar lamas campana central",
          cadence: "quincenal",
          intervalDays: 15,
          groupId: "checkQuincenal",
          shift: "tarde",
        },
      ],
    };

    const resolved = resolveChecklistGroups(CHECKLIST_GROUPS, config);
    const manana = resolved.find((g) => g.id === "checkManana");
    const cierre = resolved.find((g) => g.id === "checkCierre");
    const quincenal = resolved.find((g) => g.id === "checkQuincenal");
    const semanal = resolved.find((g) => g.id === "checkSemanal");

    // checkManana lost :0 (hidden) and :1 (moved), gained custom:abatidor_junta, and :2 kept its stable key!
    expect(manana?.items).not.toContain("FIFO revisado en todas las cámaras");
    expect(manana?.items).toContain("Todo tapado y etiquetado - nada destapado");
    expect(manana?.items).toContain("Revisar junta y desagüe del abatidor");
    const idxOfTapado = manana?.items.indexOf("Todo tapado y etiquetado - nada destapado") ?? -1;
    expect(getGroupItemKey(manana!, idxOfTapado)).toBe("checkManana:2");

    // Moved task appears in checkCierre with its original stable key checkManana:1
    const movedIdx = cierre?.items.indexOf("Caducidades revisadas (lácteos y salsas)") ?? -1;
    expect(movedIdx).toBeGreaterThanOrEqual(0);
    expect(getGroupItemKey(cierre!, movedIdx)).toBe("checkManana:1");

    // Marking checkManana:2 only completes that item, never shifted
    const checks = { [checkItemKey("checkManana", 2)]: true };
    expect(calculateProgress({}, checks, undefined, undefined, resolved).completed).toBe(1);

    // Moved task no longer blocks manana pending controls; custom task in manana does
    const pendingManana = getPendingControls("manana", {}, checks, {}, "2026-11-28", resolved);
    expect(pendingManana).not.toContain("FIFO revisado en todas las cámaras");
    expect(pendingManana).not.toContain("Caducidades revisadas (lácteos y salsas)");
    expect(pendingManana).toContain("Revisar junta y desagüe del abatidor");

    // Custom periodic interval & custom fortnightly task propagated cleanly
    expect(semanal?.itemIntervals?.[0]).toBe(10);
    expect(quincenal?.items).toContain("Desmontar y desengrasar lamas campana central");
  });

  it("reassigns accordion groups across shifts/blocks and respects custom block time ranges including overnight", () => {
    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      groupOverrides: {
        checkQuim: {
          title: "QUÍMICOS EN CIERRE",
          shift: "cierre",
          blockIds: ["cierre_noche"],
        },
      },
      blockSchedules: {
        apertura: { startTime: "07:00", endTime: "12:30" },
        servicio_mediodia: { startTime: "12:30", endTime: "16:30" },
        tarde_revision: { startTime: "16:30", endTime: "21:00" },
        cierre_noche: { startTime: "21:00", endTime: "07:00" },
      },
    };

    const resolvedGroups = resolveChecklistGroups(CHECKLIST_GROUPS, config);
    const blocks = resolveTimelineBlocks(config, resolvedGroups);

    const apertura = blocks.find((b) => b.id === "apertura");
    const cierre = blocks.find((b) => b.id === "cierre_noche");

    expect(formatBlockTimeWindow("07:00", "12:30")).toBe("07:00 – 12:29");
    expect(apertura?.timeWindow).toBe("07:00 – 12:29");
    expect(apertura?.groupIds).not.toContain("checkQuim");
    expect(cierre?.groupIds).toContain("checkQuim");

    // 06:45 belongs to overnight cierre_noche because apertura starts at 07:00 now
    expect(getTimelineBlockForMinutes(6 * 60 + 45, blocks).id).toBe("cierre_noche");
    // 07:00 switches to apertura
    expect(getTimelineBlockForMinutes(7 * 60, blocks).id).toBe("apertura");
    // 12:15 stays in apertura
    expect(getTimelineBlockForMinutes(12 * 60 + 15, blocks).id).toBe("apertura");
    // 23:30 is in cierre_noche
    expect(getTimelineBlockForMinutes(23 * 60 + 30, blocks).id).toBe("cierre_noche");
  });

  it("triggers custom scheduled alert rules relative to service opening (e.g., 20 min before breakfast) and filters weekdays", () => {
    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      serviceTimes: {
        ...createDefaultKitchenConfig().serviceTimes,
        desayunoOpen: "07:30",
      },
      customAlertRules: [
        {
          id: "rule_calidad_desayuno",
          enabled: true,
          title: "Calidad Mañana · 20 min antes de Desayuno",
          detail: "Confirmar buffet desayuno antes de apertura.",
          anchor: "desayunoOpen",
          fixedTime: "07:30",
          offsetMinutes: -20,
          windowDurationMinutes: 45,
          targetArea: "calidad",
          priority: "warning",
          weekdays: [],
        },
        {
          id: "rule_paused",
          enabled: false,
          title: "Regla pausada",
          detail: "",
          anchor: "fixed",
          fixedTime: "07:15",
          offsetMinutes: 0,
          windowDurationMinutes: 60,
          targetArea: "manana",
          priority: "info",
          weekdays: [],
        },
        {
          id: "rule_only_monday",
          enabled: true,
          title: "Solo lunes",
          detail: "",
          anchor: "fixed",
          fixedTime: "07:10",
          offsetMinutes: 0,
          windowDurationMinutes: 60,
          targetArea: "tarde",
          priority: "info",
          weekdays: [1],
        },
      ],
    };

    const draft = createEmptyDraft("2026-11-28"); // Saturday (day 6)
    draft.ordersDone = { pasteleria: true };
    draft.kitchenConfig = config;

    // 07:30 - 20 min = 07:10 (430 min)
    const triggerMin = resolveAlertRuleTriggerMinutes(config.customAlertRules[0]!, config, "verano");
    expect(triggerMin).toBe(7 * 60 + 10);

    // At 07:05 (425 min): too early
    const earlyAlerts = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-28",
      nowMinutes: 7 * 60 + 5,
      config,
    });
    expect(earlyAlerts.some((a) => a.id === "auto-custom-rule_calidad_desayuno")).toBe(false);

    // At 07:15 (435 min): inside 45-min window [07:10, 07:55); paused rule & Monday-only rule stay hidden
    const activeAlerts = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-28",
      nowMinutes: 7 * 60 + 15,
      config,
    });
    const desayunoAlert = activeAlerts.find((a) => a.id === "auto-custom-rule_calidad_desayuno");
    expect(desayunoAlert).toBeDefined();
    expect(desayunoAlert?.actionTarget).toBe("calidad");
    expect(desayunoAlert?.badge).toBe("07:10");
    expect(activeAlerts.some((a) => a.id === "auto-custom-rule_paused")).toBe(false);
    expect(activeAlerts.some((a) => a.id === "auto-custom-rule_only_monday")).toBe(false);

    // Included cleanly in unified notificationsSummary
    const summary = buildNotificationsSummary({
      draft,
      dateKey: "2026-11-28",
      nowMinutes: 7 * 60 + 15,
      currentShift: "manana",
      config,
    });
    expect(summary.urgentAlerts.some((a) => a.id === "auto-custom-rule_calidad_desayuno")).toBe(true);
  });

  it("preserves and sanitizes kitchenConfig across midnight day rollover", () => {
    const yesterdayDraft = createEmptyDraft("2026-11-27");
    yesterdayDraft.kitchenConfig = {
      ...createDefaultKitchenConfig(),
      hiddenTaskKeys: ["checkManana:0"],
      serviceTimes: {
        ...createDefaultKitchenConfig().serviceTimes,
        desayunoOpen: "08:00",
      },
    };

    const rolled = normalizeDraftForDay(yesterdayDraft, "2026-11-28");
    expect(rolled.kitchenConfig?.hiddenTaskKeys).toEqual(["checkManana:0"]);
    expect(rolled.kitchenConfig?.serviceTimes.desayunoOpen).toBe("08:00");

    // Malformed config gets sanitized cleanly without crashing
    const normalized = normalizeKitchenConfig({
      hiddenTaskKeys: ["checkManana:0", 123, "checkManana:0"],
      serviceTimes: { desayunoOpen: "invalid" },
      customTasks: [{ id: "bad", title: "" }],
    });
    expect(normalized.hiddenTaskKeys).toEqual(["checkManana:0"]);
    expect(normalized.serviceTimes.desayunoOpen).toBe("07:30");
    expect(normalized.customTasks).toEqual([]);
  });

  it("customizes cameras and temperature ranges across progress, alerts, sign-off, quality, report, and rollover", () => {
    const defaultResolved = resolveCameras(CAMARAS, createDefaultKitchenConfig());
    expect(defaultResolved).toEqual(CAMARAS);

    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      hiddenCameraIds: ["t16", "t17"], // Hide Bar Piscina and Show Cooking fridges
      cameraOverrides: {
        t0: { name: "Cámara Verduras", min: 1, max: 5 },
        t13: { name: "Buffet Frío Central", min: 0, max: 3 },
      },
      customCameras: [
        { id: "custom_cam:abatidor", name: "Abatidor Principal", min: -25, max: 3 },
      ],
    };

    const resolvedCameras = resolveCameras(CAMARAS, config);
    expect(resolvedCameras).toHaveLength(CAMARAS.length - 2 + 1); // 17 cameras
    expect(resolvedCameras.some((c) => c.id === "t16")).toBe(false);
    expect(resolvedCameras.find((c) => c.id === "t0")).toEqual({
      id: "t0",
      name: "Cámara Verduras",
      min: 1,
      max: 5,
    });
    expect(resolvedCameras.find((c) => c.id === "custom_cam:abatidor")).toEqual({
      id: "custom_cam:abatidor",
      name: "Abatidor Principal",
      min: -25,
      max: 3,
    });

    // t0 at 4.5 is OK under overridden 1..5; custom_cam:abatidor at 5 is out of range (-25..3)
    const temps = { t0: "4.5", "custom_cam:abatidor": "5" };
    const outOfRange = getOutOfRangeCameras(temps, resolvedCameras);
    expect(outOfRange).toHaveLength(1);
    expect(outOfRange[0]?.camera.name).toBe("Abatidor Principal");

    // Quality reuses overridden t13 (0..3)
    const draft = createEmptyDraft("2026-11-28");
    draft.kitchenConfig = config;
    draft.temps = temps;
    draft.quality.manana.coldTemp = "3.5";
    const qualityAlerts = getQualityOutOfRange(draft.quality, resolvedCameras);
    expect(qualityAlerts).toHaveLength(1);
    expect(qualityAlerts[0]?.camera.name).toContain("Buffet Frío Central");

    // Sign-off, pending controls, progress, automatic reminders, and Sanidad report honor resolvedCameras
    expect(
      validateSignOff({ temps, quality: draft.quality, accion: "", tieneFoto: false, cameras: resolvedCameras }).ok,
    ).toBe(false);
    const pending = getPendingControls("manana", temps, {}, undefined, undefined, undefined, resolvedCameras);
    expect(pending).not.toContain("Temperatura: Neveras bajo mesa - Bar Piscina");
    expect(pending).not.toContain("Temperatura: Abatidor Principal");
    expect(pending).not.toContain("Temperatura: Cámara Verduras");

    const progress = calculateProgress(temps, {}, undefined, undefined, undefined, resolvedCameras);
    expect(progress.total).toBe(17 + 103);
    expect(progress.completed).toBe(2);

    const report = buildSanidadReport([], temps, [], "20", "2026-11-28", undefined, undefined, undefined, undefined, undefined, undefined, undefined, resolvedCameras);
    expect(report).toContain("Cámara Verduras (1 a 5°C): 4.5°C [OK]");
    expect(report).toContain("Abatidor Principal (-25 a 3°C): 5°C [FUERA]");
    expect(report).not.toContain("Bar Piscina (0 a 4°C)");

    // Midnight rollover retains camera customization and sanitizes malformed bounds (min >= max rejected)
    const rolled = normalizeDraftForDay(draft, "2026-11-29");
    expect(rolled.kitchenConfig?.hiddenCameraIds).toEqual(["t16", "t17"]);
    expect(rolled.kitchenConfig?.customCameras).toHaveLength(1);

    const sanitized = normalizeKitchenConfig({
      hiddenCameraIds: ["t16", "t16", 42],
      cameraOverrides: {
        t0: { name: "Válida", min: 2, max: 6 },
        t1: { min: 10, max: 4 }, // invalid min >= max ignored
      },
      customCameras: [
        { id: "bad_bounds", name: "Mala", min: 10, max: 5 },
        { id: "ok_cam", name: "Vitrina", min: 0, max: 4 },
      ],
    });
    expect(sanitized.hiddenCameraIds).toEqual(["t16"]);
    expect(sanitized.cameraOverrides["t0"]).toEqual({ name: "Válida", min: 2, max: 6 });
    expect(sanitized.cameraOverrides["t1"]).toBeUndefined();
    expect(sanitized.customCameras).toEqual([{ id: "custom_cam:ok_cam", name: "Vitrina", min: 0, max: 4 }]);
  });

  it("maps buffet pre-opening quality to Mañana/Mediodía/Tarde (none on Cierre) and supports hotelOps customization", () => {
    const defaultBlocks = resolveTimelineBlocks(createDefaultKitchenConfig());
    expect(defaultBlocks.find((b) => b.id === "apertura")?.qualityHintShift).toBe("manana");
    expect(defaultBlocks.find((b) => b.id === "servicio_mediodia")?.qualityHintShift).toBe("tarde");
    expect(defaultBlocks.find((b) => b.id === "tarde_revision")?.qualityHintShift).toBe("noche");
    expect(defaultBlocks.find((b) => b.id === "cierre_noche")?.qualityHintShift).toBeUndefined();

    const baseConfig = createDefaultKitchenConfig();
    const customConfig: KitchenConfig = {
      ...baseConfig,
      hotelOps: {
        ...baseConfig.hotelOps,
        showPoolBar: false,
        showStaffDining: false,
        showFryers: false,
        fryerOilChangeDays: [1, 5],
        fryerWarningPolars: 12,
        qualityServices: {
          ...baseConfig.hotelOps.qualityServices,
          tarde: { ...baseConfig.hotelOps.qualityServices.tarde, enabled: false },
          noche: {
            ...baseConfig.hotelOps.qualityServices.noche,
            label: "Cena Show Buffet",
            blockId: "cierre_noche",
            includeHotTemp: false,
          },
        },
        qualityChecks: [
          ...baseConfig.hotelOps.qualityChecks,
          { id: "qcheck:alergenos", label: "Cartelería de alérgenos verificada", enabled: true },
        ],
      },
    };

    const customBlocks = resolveTimelineBlocks(customConfig);
    expect(customBlocks.find((b) => b.id === "servicio_mediodia")?.qualityHintShift).toBeUndefined();
    expect(customBlocks.find((b) => b.id === "tarde_revision")?.qualityHintShift).toBeUndefined();
    expect(customBlocks.find((b) => b.id === "cierre_noche")?.qualityHintShift).toBe("noche");
    expect(customBlocks.find((b) => b.id === "servicio_mediodia")?.includeFryers).toBe(false);

    const draft = createEmptyDraft("2026-11-30"); // Monday (day 1)
    draft.kitchenConfig = customConfig;
    draft.quality.noche.customerFood = true;
    draft.quality.noche.customChecks = { "qcheck:alergenos": true };
    draft.quality.noche.hotTemp = "40"; // ignored because includeHotTemp=false on noche!
    draft.quality.tarde.coldTemp = "9"; // ignored because tarde service is disabled!

    // Disabled hotTemp on noche and disabled tarde service must not trigger quality alerts
    expect(getQualityOutOfRange(draft.quality, CAMARAS, customConfig)).toHaveLength(0);

    // 2 enabled services (manana + noche): manana has 4 checks + 2 temps = 6; noche has 4 checks + 1 cold temp = 5 => total 11
    expect(calculateQualityProgress(draft.quality, CAMARAS, customConfig)).toEqual({
      completed: 2,
      total: 11,
    });

    const report = buildSanidadReport(
      [],
      {},
      [],
      "20",
      "2026-11-30",
      undefined,
      draft.quality,
      undefined,
      undefined,
      draft.buffetOpening,
      undefined,
      undefined,
      undefined,
      customConfig,
    );
    expect(report).toContain("Cena Show Buffet");
    expect(report).toContain("Cartelería de alérgenos verificada: Revisado");
    expect(report).not.toContain("APERTURA Y CHEQUEO COMEDOR DE PERSONAL:");

    // Custom fryer oil-change days & warning threshold
    expect(
      getFryerStatus(
        { id: "f1", name: "F1", filtered: false, polars: "13", lastChange: "", nextChange: "" },
        "20",
        "2026-11-30",
        { oilChangeDays: [1, 5], warningPolars: 12 },
      ),
    ).toContain("toca hoy (lunes y viernes)");
    expect(
      getFryerStatus(
        { id: "f1", name: "F1", filtered: false, polars: "13", lastChange: "", nextChange: "" },
        "20",
        "2026-11-29",
        { oilChangeDays: [1, 5], warningPolars: 12 },
      ),
    ).toContain("desde el 12%");

    // Midnight rollover keeps hotelOps intact
    const rolled = normalizeDraftForDay(draft, "2026-12-01");
    expect(rolled.kitchenConfig?.hotelOps.showPoolBar).toBe(false);
    expect(rolled.kitchenConfig?.hotelOps.fryerOilChangeDays).toEqual([1, 5]);
    expect(rolled.quality.noche.customChecks).toBeUndefined();
  });

  it("supports creating custom checklist blocks, placing/moving tasks inside them, and preserving across rollover", () => {
    const rawConfig: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      customGroups: [
        {
          id: "custom_grp:pasteleria",
          title: "OBRADOR PASTELERÍA",
          shift: "manana",
          blockIds: ["apertura"],
          scheduledTime: "08:30",
        },
      ],
      customTasks: [
        {
          id: "custom:fermentadora",
          title: "Revisar temperatura fermentadora",
          cadence: "diaria",
          groupId: "custom_grp:pasteleria",
          shift: "manana",
          scheduledTime: "08:45",
        },
      ],
      taskOverrides: {
        "checkManana:0": {
          targetGroupId: "custom_grp:pasteleria",
        },
      },
    };

    const config = normalizeKitchenConfig(rawConfig);
    expect(config.customGroups).toHaveLength(1);
    expect(config.customGroups[0]?.scheduledTime).toBe("08:30");

    const resolvedGroups = resolveChecklistGroups(CHECKLIST_GROUPS, config);
    const customBlock = resolvedGroups.find((g) => g.id === "custom_grp:pasteleria");
    expect(customBlock).toBeDefined();
    expect(customBlock?.scheduledTime).toBe("08:30");
    expect(customBlock?.items).toEqual([
      "FIFO revisado en todas las cámaras",
      "Revisar temperatura fermentadora",
    ]);
    expect(customBlock?.itemKeys).toEqual(["checkManana:0", "custom:fermentadora"]);
    expect(customBlock?.itemTimes).toEqual([undefined, "08:45"]);

    const blocks = resolveTimelineBlocks(config, resolvedGroups);
    const apertura = blocks.find((b) => b.id === "apertura");
    expect(apertura?.groupIds).toContain("custom_grp:pasteleria");

    const pendingManana = getPendingControls(
      "manana",
      {},
      { "checkManana:0": true },
      {},
      "2026-11-30",
      resolvedGroups,
    );
    expect(pendingManana).not.toContain("FIFO revisado en todas las cámaras");
    expect(pendingManana).toContain("Revisar temperatura fermentadora");

    const progress = calculateProgress({}, { "custom:fermentadora": true }, undefined, undefined, resolvedGroups);
    expect(progress.total).toBe(TOTAL_ITEMS + 1);
    expect(progress.completed).toBe(1);

    const draft = createEmptyDraft("2026-11-30");
    draft.kitchenConfig = config;
    const rolled = normalizeDraftForDay(draft, "2026-12-01");
    expect(rolled.kitchenConfig?.customGroups).toHaveLength(1);
    expect(rolled.kitchenConfig?.customGroups[0]?.id).toBe("custom_grp:pasteleria");
  });

  it("supports per-task scheduled hours, dynamic taskTime reminders, and auto-silencing when completed or hidden", () => {
    const config: KitchenConfig = {
      ...createDefaultKitchenConfig(),
      taskOverrides: {
        "checkManana:2": {
          scheduledTime: "10:00",
        },
      },
      customTasks: [
        {
          id: "custom:filtros",
          title: "Desengrasar filtros campana",
          cadence: "semanal",
          intervalDays: 7,
          groupId: "checkSemanal",
          shift: "tarde",
        },
      ],
      customAlertRules: [
        {
          id: "rule_task_daily",
          enabled: true,
          title: "Todo tapado y etiquetado",
          detail: "",
          anchor: "taskTime",
          fixedTime: "10:00",
          offsetMinutes: -15,
          windowDurationMinutes: 45,
          targetArea: "manana",
          priority: "warning",
          weekdays: [],
          taskKey: "checkManana:2",
          taskTitle: "Todo tapado y etiquetado",
        },
        {
          id: "rule_task_periodic",
          enabled: true,
          title: "Desengrasar filtros campana",
          detail: "",
          anchor: "fixed",
          fixedTime: "09:45",
          offsetMinutes: 0,
          windowDurationMinutes: 45,
          targetArea: "periodicas",
          priority: "warning",
          weekdays: [],
          taskKey: "custom:filtros",
          taskTitle: "Desengrasar filtros campana",
        },
      ],
    };

    expect(getTaskScheduledTime("checkManana:2", config)).toBe("10:00");
    expect(resolveAlertRuleTriggerMinutes(config.customAlertRules[0]!, config, "verano")).toBe(
      9 * 60 + 45,
    );

    const resolvedGroups = resolveChecklistGroups(CHECKLIST_GROUPS, config);
    const manana = resolvedGroups.find((g) => g.id === "checkManana");
    expect(manana?.itemTimes?.[2]).toBe("10:00");

    const draft = createEmptyDraft("2026-11-30");
    draft.ordersDone = { panesa: true, dsd: true, pasteleria: true };
    draft.kitchenConfig = config;

    // Both task reminders fire at 09:50 (window 09:45..10:29)
    const active = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 9 * 60 + 50,
      config,
      groups: resolvedGroups,
    });
    expect(active.some((r) => r.id === "auto-custom-rule_task_daily")).toBe(true);
    expect(active.some((r) => r.id === "auto-custom-rule_task_periodic")).toBe(true);

    // Completing the daily task & periodic task today automatically silences their reminders
    draft.checks["checkManana:2"] = true;
    draft.periodicTasks = {
      "custom:filtros": {
        lastDoneDate: "2026-11-30",
        intervalDays: 7,
        nextDueDate: "2026-12-07",
        lastDoneBy: "Admin",
      },
    };
    const silenced = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-30",
      nowMinutes: 9 * 60 + 50,
      config,
      groups: resolvedGroups,
    });
    expect(silenced.some((r) => r.id === "auto-custom-rule_task_daily")).toBe(false);
    expect(silenced.some((r) => r.id === "auto-custom-rule_task_periodic")).toBe(false);

    // Hiding a built-in task also silences its linked reminder even if unchecked
    draft.checks["checkManana:2"] = false;
    const configHidden: KitchenConfig = {
      ...config,
      hiddenTaskKeys: ["checkManana:2"],
    };
    const hiddenSilenced = buildAutomaticReminders({
      draft: { ...draft, kitchenConfig: configHidden },
      dateKey: "2026-11-30",
      nowMinutes: 9 * 60 + 50,
      config: configHidden,
      groups: resolveChecklistGroups(CHECKLIST_GROUPS, configHidden),
    });
    expect(hiddenSilenced.some((r) => r.id === "auto-custom-rule_task_daily")).toBe(false);
  });
});
