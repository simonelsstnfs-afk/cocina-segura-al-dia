import {
  CAMARAS,
  CHECKLIST_GROUPS,
  addDaysToDateKey,
  checkItemKey,
  evaluateTemperature,
  getActiveQualityChecks,
  getDueOrUpcomingPeriodicTasks,
  getFryerStatus,
  getGroupItemKey,
  getJarsStatus,
  getOutOfRangeCameras,
  getQualityOutOfRange,
  getQualityTemperatureSpecs,
  getShowCookingCleaningStatus,
  isQualityCheckDone,
  parseDateKey,
  parsePolarPercentage,
  type CameraSpec,
  type ChecklistGroup,
  type DailyDraft,
  type EvaluatedPeriodicTask,
  type ShiftId,
} from "./appcc-data";
import {
  ALERT_TARGET_LABELS,
  DEFAULT_ALERT_SETTINGS,
  DEFAULT_SERVICE_TIMES,
  formatMinutesAsHHMM,
  getActiveServiceSchedule,
  isMinutesInsideWindow,
  normalizeKitchenConfig,
  parseHHMMToMinutes,
  resolveAlertRuleTriggerMinutes,
  resolveCameras,
  resolveChecklistGroups,
  type KitchenConfig,
} from "./kitchen-config";
import { getOrdersForDate, type KitchenOrderRule } from "./kitchen-orders";
import { normalizeSuppliersState, supplierProfilesToOrderRules } from "./suppliers-data";

export type ReminderPriority = "critical" | "warning" | "info";
export type ReminderTargetShift = ShiftId | "cualquiera";
export type ReminderActionTarget =
  | "incident"
  | "manana"
  | "mediodia"
  | "tarde"
  | "cierre"
  | "calidad"
  | "freidoras"
  | "periodicas"
  | "personal"
  | "proveedores"
  | "control";

export interface ManualReminder {
  id: string;
  title: string;
  detail: string;
  dueDate: string;
  targetShift: ReminderTargetShift;
  createdBy: string;
  createdAt: string;
  done: boolean;
  doneBy?: string;
  doneAt?: string;
  source: "manual" | "suggested";
  suggestionKey?: string;
}

export interface AutoReminder {
  id: string;
  priority: ReminderPriority;
  title: string;
  detail: string;
  badge: string;
  actionLabel: string;
  actionTarget: ReminderActionTarget;
}

export interface SuggestedReminder {
  suggestionKey: string;
  title: string;
  detail: string;
  dueDate: string;
  targetShift: ReminderTargetShift;
  reasonLabel: string;
}

const PRIORITY_ORDER: Record<ReminderPriority, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const INCIDENT_FOLLOWUP_REGEX =
  /mantenimiento|aver[ií]a|rot[oa]|rotura|[oó]xido|pintar|t[eé]cnico|fuga|reparar/i;

function isValidTargetShift(value: unknown): value is ReminderTargetShift {
  return value === "manana" || value === "tarde" || value === "cierre" || value === "cualquiera";
}

/** Normalizes persisted handover/manual reminders, discarding malformed entries. */
export function normalizeManualReminders(raw: unknown): ManualReminder[] {
  if (!Array.isArray(raw)) return [];
  const result: ManualReminder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const id = typeof row["id"] === "string" ? row["id"].trim() : "";
    const title = typeof row["title"] === "string" ? row["title"].trim() : "";
    if (!id || !title) continue;
    const rawDue = typeof row["dueDate"] === "string" ? row["dueDate"].trim() : "";
    const dueDate = rawDue && parseDateKey(rawDue) ? rawDue : "";
    const reminder: ManualReminder = {
      id,
      title,
      detail: typeof row["detail"] === "string" ? row["detail"].trim() : "",
      dueDate,
      targetShift: isValidTargetShift(row["targetShift"]) ? row["targetShift"] : "cualquiera",
      createdBy: typeof row["createdBy"] === "string" ? row["createdBy"].trim() : "Cocina",
      createdAt: typeof row["createdAt"] === "string" ? row["createdAt"] : "",
      done: row["done"] === true,
      source: row["source"] === "suggested" ? "suggested" : "manual",
    };
    if (typeof row["doneBy"] === "string" && row["doneBy"].trim()) {
      reminder.doneBy = row["doneBy"].trim();
    }
    if (typeof row["doneAt"] === "string" && row["doneAt"].trim()) {
      reminder.doneAt = row["doneAt"].trim();
    }
    if (typeof row["suggestionKey"] === "string" && row["suggestionKey"].trim()) {
      reminder.suggestionKey = row["suggestionKey"].trim();
    }
    result.push(reminder);
  }
  return result;
}

/** Retains only unfinished handover/manual reminders across a day rollover. */
export function rollOverManualReminders(reminders: ManualReminder[]): ManualReminder[] {
  return reminders.filter((r) => !r.done);
}

/** Normalizes dismissed suggestion keys. */
export function normalizeDismissedSuggestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = item.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

/** Resolves the next shift and its corresponding date key for handover suggestions. */
export function getNextShiftAndDate(
  currentShift: ShiftId,
  dateKey: string,
): { shift: ShiftId; dueDate: string } {
  if (currentShift === "manana") return { shift: "tarde", dueDate: dateKey };
  if (currentShift === "tarde") return { shift: "cierre", dueDate: dateKey };
  const nextDay = dateKey ? addDaysToDateKey(dateKey, 1) : "";
  return { shift: "manana", dueDate: nextDay || dateKey };
}

/** Creates a new manual or suggested handover reminder. */
export function createManualReminder(params: {
  id: string;
  title: string;
  detail?: string;
  dueDate: string;
  targetShift: ReminderTargetShift;
  createdBy: string;
  nowIso: string;
  source?: "manual" | "suggested";
  suggestionKey?: string;
}): ManualReminder {
  const cleanTitle = params.title.trim();
  const cleanDetail = params.detail?.trim() ?? "";
  const cleanDue = params.dueDate.trim();
  const reminder: ManualReminder = {
    id: params.id,
    title: cleanTitle,
    detail: cleanDetail,
    dueDate: cleanDue && parseDateKey(cleanDue) ? cleanDue : "",
    targetShift: params.targetShift,
    createdBy: params.createdBy.trim() || "Cocina",
    createdAt: params.nowIso,
    done: false,
    source: params.source ?? "manual",
  };
  if (params.suggestionKey?.trim()) {
    reminder.suggestionKey = params.suggestionKey.trim();
  }
  return reminder;
}

/** Toggles completion status of a manual/handover reminder. */
export function toggleManualReminder(
  list: ManualReminder[],
  id: string,
  doneBy: string,
  nowIso: string,
): ManualReminder[] {
  return list.map((item) => {
    if (item.id !== id) return item;
    if (item.done) {
      const { doneBy: _db, doneAt: _da, ...rest } = item;
      return { ...rest, done: false };
    }
    return {
      ...item,
      done: true,
      doneBy: doneBy.trim() || "Cocina",
      doneAt: nowIso,
    };
  });
}

/** Deletes a manual/handover reminder by id. */
export function deleteManualReminder(list: ManualReminder[], id: string): ManualReminder[] {
  return list.filter((item) => item.id !== id);
}

/** Sorts reminders so overdue/due-today undone items appear first, followed by future and done items. */
export function getVisibleManualReminders(
  reminders: ManualReminder[],
  dateKey: string,
): ManualReminder[] {
  const rank = (r: ManualReminder): number => {
    if (r.done) return 3;
    if (!r.dueDate || !dateKey) return 1;
    if (r.dueDate < dateKey) return 0;
    if (r.dueDate === dateKey) return 1;
    return 2;
  };
  return [...reminders].sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/** Builds real-time, priority-sorted automatic APPCC reminders for the current day and time. */
export function buildAutomaticReminders(params: {
  draft: DailyDraft;
  dateKey: string;
  nowMinutes: number;
  config?: KitchenConfig | undefined;
  groups?: ChecklistGroup[] | undefined;
  cameras?: ReadonlyArray<CameraSpec> | undefined;
  supplierRules?: ReadonlyArray<KitchenOrderRule> | undefined;
}): AutoReminder[] {
  const { draft, dateKey, nowMinutes } = params;
  const effectiveConfig =
    params.config ?? (draft.kitchenConfig ? normalizeKitchenConfig(draft.kitchenConfig) : undefined);
  const serviceTimes = effectiveConfig?.serviceTimes ?? DEFAULT_SERVICE_TIMES;
  const effectiveGroups =
    params.groups ??
    (effectiveConfig ? resolveChecklistGroups(CHECKLIST_GROUPS, effectiveConfig) : CHECKLIST_GROUPS);
  const effectiveCameras =
    params.cameras ??
    (effectiveConfig ? resolveCameras(CAMARAS, effectiveConfig) : CAMARAS);
  const effectiveOrderRules =
    params.supplierRules ??
    (draft.suppliersState
      ? supplierProfilesToOrderRules(normalizeSuppliersState(draft.suppliersState).suppliers)
      : undefined);
  const reminders: AutoReminder[] = [];

  // 1. Out-of-range camera or quality temperatures
  const outOfRange = [
    ...getOutOfRangeCameras(draft.temps, effectiveCameras),
    ...getQualityOutOfRange(draft.quality, effectiveCameras, effectiveConfig),
  ];
  if (outOfRange.length > 0) {
    const needsPhoto = !draft.fotoDataUrl && !draft.fotoNombre;
    const needsAction = draft.accion.trim().length === 0;
    const detailSuffix = needsPhoto
      ? "Adjunta foto obligatoria y explica la medida correctiva."
      : needsAction
        ? "Foto adjunta: falta describir la acción correctiva."
        : "Evidencia registrada. Revisa las cámaras afectadas.";
    reminders.push({
      id: "auto-out-of-range",
      priority: "critical",
      title: `${outOfRange.length} temperatura(s) fuera de rango`,
      detail: `${outOfRange.map((o) => `${o.camera.name} (${o.value}°C)`).slice(0, 3).join(" · ")}. ${detailSuffix}`,
      badge: "Crítico",
      actionLabel: "Registrar incidencia",
      actionTarget: "incident",
    });
  }

  // 2. Today's pending supplier orders
  const pendingOrders = getOrdersForDate(dateKey, effectiveOrderRules).filter(
    (order) => !draft.ordersDone?.[order.id],
  );
  for (const order of pendingOrders) {
    const deadlineMin =
      parseHHMMToMinutes(order.deadlineTime) ?? (order.id === "panesa" ? 900 : 600);
    const timeText = order.deadlineTime ?? (order.id === "panesa" ? "15:00" : "10:00");
    const priority: ReminderPriority =
      nowMinutes >= deadlineMin - 30
        ? "critical"
        : nowMinutes >= deadlineMin - 120
          ? "warning"
          : "info";
    const badge =
      nowMinutes >= deadlineMin - 30
        ? `Antes ${timeText}`
        : nowMinutes >= deadlineMin - 120
          ? `Cierra ${timeText}`
          : "Hoy";
    reminders.push({
      id: `auto-order-${order.id}`,
      priority,
      title: `Pedido pendiente: ${order.name}`,
      detail: `${order.deadline} · ${order.detail || order.channel}`,
      badge,
      actionLabel: "Preparar pedido",
      actionTarget: "proveedores",
    });
  }

  // 3. Breakfast machines (respects alertSettings, hiddenTaskKeys, and bounded window)
  const alertSettings = effectiveConfig?.alertSettings ?? DEFAULT_ALERT_SETTINGS;
  const coffeeVisible = !effectiveConfig?.hiddenTaskKeys.includes("checkDesayunoMaquinas:0");
  const juiceVisible = !effectiveConfig?.hiddenTaskKeys.includes("checkDesayunoMaquinas:1");
  const coffeeMissing = coffeeVisible && !Boolean(draft.checks[checkItemKey("checkDesayunoMaquinas", 0)]);
  const juiceMissing = juiceVisible && !Boolean(draft.checks[checkItemKey("checkDesayunoMaquinas", 1)]);
  const machinesDeadlineMin = parseHHMMToMinutes(serviceTimes.breakfastMachinesDeadline) ?? 690;
  const machinesWindowStart = machinesDeadlineMin - alertSettings.breakfastMachinesLeadMinutes;
  const machinesWindowDuration = alertSettings.breakfastMachinesLeadMinutes + 90;
  if (
    alertSettings.breakfastMachinesEnabled &&
    (coffeeMissing || juiceMissing) &&
    isMinutesInsideWindow(nowMinutes, machinesWindowStart, machinesWindowDuration)
  ) {
    const missing = [
      coffeeMissing ? "Máquina de café" : "",
      juiceMissing ? "Máquina de zumo" : "",
    ]
      .filter(Boolean)
      .join(" y ");
    const isCritical = isMinutesInsideWindow(nowMinutes, machinesDeadlineMin - 30, 120);
    const priority: ReminderPriority = isCritical ? "critical" : "warning";
    reminders.push({
      id: "auto-breakfast-machines",
      priority,
      title: `${missing} antes de las ${serviceTimes.breakfastMachinesDeadline}`,
      detail: "Limpieza y revisión de mañana pendiente.",
      badge: isCritical ? `Límite ${serviceTimes.breakfastMachinesDeadline}` : "Mañana",
      actionLabel: "Ir a Mañana",
      actionTarget: "manana",
    });
  }

  // 4. Service pre-opening checks (unified serviceSchedules + seasonalEnabled + alertSettings)
  const hotelOps = effectiveConfig?.hotelOps;
  const season = draft.buffetOpening.season;
  const seasonalEnabled = effectiveConfig?.seasonalEnabled !== false;
  const preLead = alertSettings.servicePreOpeningLeadMinutes;

  const isMorningQualityComplete = (() => {
    const svc = hotelOps?.qualityServices.manana;
    if (svc && !svc.enabled) return true;
    const checksOk = getActiveQualityChecks(effectiveConfig).every((c) =>
      isQualityCheckDone(draft.quality.manana, c.id),
    );
    if (!checksOk) return false;
    const tempSpecs = getQualityTemperatureSpecs(effectiveCameras).filter(({ field }) =>
      field === "coldTemp" ? (svc?.includeColdTemp ?? true) : (svc?.includeHotTemp ?? true),
    );
    const tempsOk = tempSpecs.every(
      ({ field, camera }) =>
        evaluateTemperature(draft.quality.manana[field], camera.min, camera.max) !== "pendiente",
    );
    if (!tempsOk) return false;
    if (
      (!hotelOps || hotelOps.showStaffDining) &&
      (svc?.includeStaffDiningOpening ?? true) &&
      !draft.buffetOpening.staffBreakfastOk
    ) {
      return false;
    }
    return true;
  })();

  if (alertSettings.servicePreOpeningEnabled) {
    const desayunoOpenMin =
      parseHHMMToMinutes(getActiveServiceSchedule("desayuno", effectiveConfig, season).openTime) ?? 450;
    const poolBarOpenMin =
      parseHHMMToMinutes(getActiveServiceSchedule("poolBar", effectiveConfig, season).openTime) ?? 630;
    const lunchOpenMin =
      parseHHMMToMinutes(getActiveServiceSchedule("almuerzo", effectiveConfig, season).openTime) ?? 780;
    const dinnerOpenMin =
      parseHHMMToMinutes(getActiveServiceSchedule("cena", effectiveConfig, season).openTime) ??
      (season === "verano" ? 1140 : 1110);

    const openingWindows: Array<{
      id: string;
      title: string;
      openMin: number;
      afterDuration: number;
      enabled: boolean;
      done: boolean;
    }> = [
      {
        id: "desayuno",
        title: `Apertura ${hotelOps?.qualityServices.manana.label.toLowerCase() ?? "bufet desayuno"}`,
        openMin: desayunoOpenMin,
        afterDuration: 60,
        enabled: !hotelOps || hotelOps.qualityServices.manana.enabled,
        done: isMorningQualityComplete,
      },
      {
        id: "poolBarOk",
        title: "Apertura Bar Piscina",
        openMin: poolBarOpenMin,
        afterDuration: 60,
        enabled:
          !hotelOps ||
          (hotelOps.showPoolBar &&
            hotelOps.qualityServices.manana.enabled &&
            hotelOps.qualityServices.manana.includeBuffetOpening),
        done: draft.buffetOpening.poolBarOk,
      },
      {
        id: "lunchOk",
        title: `Apertura ${hotelOps?.qualityServices.tarde.label.toLowerCase() ?? "bufet almuerzo"}`,
        openMin: lunchOpenMin,
        afterDuration: 90,
        enabled:
          !hotelOps ||
          (hotelOps.qualityServices.tarde.enabled &&
            hotelOps.qualityServices.tarde.includeBuffetOpening),
        done: draft.buffetOpening.lunchOk,
      },
      {
        id: "dinnerOk",
        title: seasonalEnabled
          ? `Apertura ${hotelOps?.qualityServices.noche.label.toLowerCase() ?? "bufet cena"} (${season})`
          : `Apertura ${hotelOps?.qualityServices.noche.label.toLowerCase() ?? "bufet cena"}`,
        openMin: dinnerOpenMin,
        afterDuration: 90,
        enabled:
          !hotelOps ||
          (hotelOps.qualityServices.noche.enabled &&
            hotelOps.qualityServices.noche.includeBuffetOpening),
        done: draft.buffetOpening.dinnerOk,
      },
    ];

    for (const w of openingWindows) {
      if (
        w.enabled &&
        !w.done &&
        isMinutesInsideWindow(nowMinutes, w.openMin - preLead, preLead + w.afterDuration)
      ) {
        const isLate = isMinutesInsideWindow(nowMinutes, w.openMin, w.afterDuration);
        reminders.push({
          id: `auto-buffet-${w.id}`,
          priority: isLate ? "critical" : "warning",
          title: w.title,
          detail: "Comida, temperaturas y presentación pendientes en Calidad.",
          badge: isLate ? "En hora" : "Próxima",
          actionLabel: "Ir a Calidad",
          actionTarget: "calidad",
        });
      }
    }
  }

  // 5. Fryers (oil change days or high polar components)
  if (!hotelOps || hotelOps.showFryers) {
    const warningPolars = hotelOps?.fryerWarningPolars ?? 14;
    const oilChangeDays = hotelOps?.fryerOilChangeDays;
    for (const fryer of draft.fryers) {
      const status = getFryerStatus(fryer, draft.fryerLimit, dateKey, {
        oilChangeDays,
        warningPolars,
      });
      if (status.startsWith("CAMBIAR ACEITE")) {
        reminders.push({
          id: `auto-fryer-${fryer.id}`,
          priority: "critical",
          title: `Cambiar aceite: ${fryer.name}`,
          detail: status,
          badge: "Freidora",
          actionLabel: "Ir a Freidoras",
          actionTarget: "freidoras",
        });
      } else if (status.startsWith("PREPARAR CAMBIO")) {
        reminders.push({
          id: `auto-fryer-${fryer.id}`,
          priority: "warning",
          title: `Vigilar aceite: ${fryer.name}`,
          detail: status,
          badge: `≥${warningPolars}% polares`,
          actionLabel: "Ir a Freidoras",
          actionTarget: "freidoras",
        });
      }
    }
  }

  // 6. Spice, salt, and sugar jars periodic change
  const jarsStatus = getJarsStatus(draft.jars, dateKey);
  if (jarsStatus.startsWith("CAMBIAR BOTES")) {
    reminders.push({
      id: "auto-jars",
      priority: jarsStatus.includes("retraso") ? "critical" : "warning",
      title: "Cambio periódico de botes",
      detail: jarsStatus,
      badge: jarsStatus.includes("retraso") ? "Atrasado" : "Hoy",
      actionLabel: "Ir a Mañana",
      actionTarget: "manana",
    });
  }

  // 7. Periodic tasks (7d / 15d / 30d)
  const periodicUrgent = getDueOrUpcomingPeriodicTasks(
    effectiveGroups,
    draft.periodicTasks,
    dateKey,
    false,
  );
  let upcomingShown = 0;
  let hasShowCookingPeriodicAlert = false;
  for (const item of periodicUrgent) {
    if (item.spec.key === "checkQuincenal:4") hasShowCookingPeriodicAlert = true;
    if (item.status === "overdue") {
      reminders.push({
        id: `auto-periodic-${item.spec.key}`,
        priority: "critical",
        title: item.spec.title,
        detail: `${item.spec.cadenceShortLabel} · ${item.statusLabel}`,
        badge: `Vencida ${item.daysOverdue}d`,
        actionLabel: "Ver Periódicas",
        actionTarget: "periodicas",
      });
    } else if (item.status === "due") {
      reminders.push({
        id: `auto-periodic-${item.spec.key}`,
        priority: "warning",
        title: item.spec.title,
        detail: `${item.spec.cadenceShortLabel} · Toca hoy`,
        badge: "Hoy",
        actionLabel: "Ver Periódicas",
        actionTarget: "periodicas",
      });
    } else if (item.status === "upcoming" && upcomingShown < 2) {
      upcomingShown += 1;
      reminders.push({
        id: `auto-periodic-${item.spec.key}`,
        priority: "info",
        title: item.spec.title,
        detail: `${item.spec.cadenceShortLabel} · ${item.statusLabel}`,
        badge: `En ${item.daysUntilDue}d`,
        actionLabel: "Ver Periódicas",
        actionTarget: "periodicas",
      });
    }
  }

  // 8. Legacy show cooking 15-day cleaning fallback if not already emitted above
  if (!hasShowCookingPeriodicAlert && (!hotelOps || hotelOps.showShowCooking)) {
    const showCookingStatus = getShowCookingCleaningStatus(draft.showCookingCleaning, dateKey);
    if (showCookingStatus.startsWith("TOCA LIMPIEZA")) {
      reminders.push({
        id: "auto-show-cooking",
        priority: showCookingStatus.includes("retraso") ? "critical" : "warning",
        title: "Limpieza debajo de fuegos y plancha (Show Cooking)",
        detail: showCookingStatus,
        badge: `Cada ${hotelOps?.showCookingIntervalDays ?? 15} días`,
        actionLabel: "Ver Periódicas",
        actionTarget: "periodicas",
      });
    }
  }

  // 9. User-configured scheduled alert rules (relative to services, task/group hours, timeline blocks, or fixed time)
  if (effectiveConfig && effectiveConfig.customAlertRules.length > 0) {
    const weekday = dateKey ? (parseDateKey(dateKey)?.getDay() ?? null) : null;
    for (const rule of effectiveConfig.customAlertRules) {
      if (!rule.enabled) continue;
      if (rule.taskKey) {
        if (effectiveConfig.hiddenTaskKeys.includes(rule.taskKey)) continue;
        if (Boolean(draft.checks[rule.taskKey])) continue;
        if (dateKey && draft.periodicTasks?.[rule.taskKey]?.lastDoneDate === dateKey) continue;
      }
      if (rule.groupId) {
        const linkedGroup = effectiveGroups.find((g) => g.id === rule.groupId);
        if (!linkedGroup || linkedGroup.items.length === 0) continue;
        const allDone = linkedGroup.items.every((_, idx) => {
          const itemKey = getGroupItemKey(linkedGroup, idx);
          return Boolean(draft.checks[itemKey]) || (Boolean(dateKey) && draft.periodicTasks?.[itemKey]?.lastDoneDate === dateKey);
        });
        if (allDone) continue;
      }
      if (rule.serviceId) {
        if (rule.serviceId === "poolBar" && (!hotelOps?.showPoolBar || draft.buffetOpening.poolBarOk)) continue;
        if (rule.serviceId === "tarde" && ((hotelOps && !hotelOps.qualityServices.tarde.enabled) || draft.buffetOpening.lunchOk)) continue;
        if (rule.serviceId === "noche" && ((hotelOps && !hotelOps.qualityServices.noche.enabled) || draft.buffetOpening.dinnerOk)) continue;
        if (rule.serviceId === "manana" && ((hotelOps && !hotelOps.qualityServices.manana.enabled) || isMorningQualityComplete)) continue;
      }
      if (rule.weekdays.length > 0 && weekday !== null && !rule.weekdays.includes(weekday)) continue;
      const triggerMin = resolveAlertRuleTriggerMinutes(rule, effectiveConfig, season);
      if (triggerMin === null || !isMinutesInsideWindow(nowMinutes, triggerMin, rule.windowDurationMinutes)) {
        continue;
      }
      const triggerLabel = formatMinutesAsHHMM(triggerMin);
      reminders.push({
        id: `auto-custom-${rule.id}`,
        priority: rule.priority,
        title: rule.title,
        detail: rule.detail || `Recordatorio programado para las ${triggerLabel}`,
        badge: triggerLabel,
        actionLabel: `Ir a ${ALERT_TARGET_LABELS[rule.targetArea]}`,
        actionTarget: rule.targetArea,
      });
    }
  }

  return reminders.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
}

/** Suggests 1-tap manual handover reminders derived from current readings and incident notes. */
export function buildSuggestedReminders(params: {
  draft: DailyDraft;
  dateKey: string;
  currentShift: ShiftId;
  existingReminders: ManualReminder[];
  dismissedSuggestions: string[];
  cameras?: ReadonlyArray<CameraSpec> | undefined;
}): SuggestedReminder[] {
  const { draft, dateKey, currentShift, existingReminders, dismissedSuggestions } = params;
  const effectiveConfig = draft.kitchenConfig ? normalizeKitchenConfig(draft.kitchenConfig) : undefined;
  const effectiveCameras =
    params.cameras ??
    (effectiveConfig ? resolveCameras(CAMARAS, effectiveConfig) : CAMARAS);
  const blocked = new Set<string>(dismissedSuggestions);
  for (const existing of existingReminders) {
    if (!existing.done && existing.suggestionKey) {
      blocked.add(existing.suggestionKey);
    }
  }

  const suggestions: SuggestedReminder[] = [];
  const pushIfNew = (item: SuggestedReminder) => {
    if (blocked.has(item.suggestionKey)) return;
    blocked.add(item.suggestionKey);
    suggestions.push(item);
  };

  // 1. Re-measure any out-of-range camera or buffet temperature in 2 hours
  const outOfRange = [
    ...getOutOfRangeCameras(draft.temps, effectiveCameras),
    ...getQualityOutOfRange(draft.quality, effectiveCameras),
  ];
  for (const item of outOfRange) {
    pushIfNew({
      suggestionKey: `temp:${item.camera.id}:${dateKey}`,
      title: `Re-medir ${item.camera.name} en 2 h (estaba a ${item.value}°C)`,
      detail: `Rango esperado: ${item.camera.min} a ${item.camera.max}°C.`,
      dueDate: dateKey,
      targetShift: currentShift,
      reasonLabel: "Temperatura fuera de rango",
    });
  }

  // 2. Fryer polar threshold >= 14%
  const limitVal = parsePolarPercentage(draft.fryerLimit || "20") ?? 20;
  for (const fryer of draft.fryers) {
    const polars = parsePolarPercentage(fryer.polars);
    if (polars === null || polars < 14) continue;
    if (polars >= limitVal) {
      pushIfNew({
        suggestionKey: `fryer-change:${fryer.id}:${dateKey}`,
        title: `Confirmar cambio de aceite hoy en ${fryer.name} (${fryer.polars}%)`,
        detail: `Supera o alcanza el límite de ${limitVal}% de componentes polares.`,
        dueDate: dateKey,
        targetShift: "tarde",
        reasonLabel: "Polares al límite",
      });
    } else {
      const tomorrow = (dateKey ? addDaysToDateKey(dateKey, 1) : "") || dateKey;
      pushIfNew({
        suggestionKey: `fryer-prep:${fryer.id}:${dateKey}`,
        title: `Preparar cambio de aceite en ${fryer.name} (polares ${fryer.polars}%)`,
        detail: "En zona de aviso (14%–19%): dejar garrafas listas o programar cambio.",
        dueDate: tomorrow,
        targetShift: "tarde",
        reasonLabel: "Aviso polares ≥14%",
      });
    }
  }

  // 3. Maintenance / repair keywords in corrective action note
  const cleanAction = draft.accion.trim();
  if (cleanAction && INCIDENT_FOLLOWUP_REGEX.test(cleanAction)) {
    const next = getNextShiftAndDate(currentShift, dateKey);
    const excerpt = cleanAction.length > 75 ? `${cleanAction.slice(0, 72)}…` : cleanAction;
    pushIfNew({
      suggestionKey: `incident-followup:${dateKey}`,
      title: `Seguimiento incidencia: ${excerpt}`,
      detail: "Anotado como acción correctiva para verificar en el siguiente relevo.",
      dueDate: next.dueDate,
      targetShift: next.shift,
      reasonLabel: "Seguimiento mantenimiento",
    });
  }

  return suggestions;
}

export type NotificationsTabId = "urgente" | "relevo" | "cadencias";

export interface NotificationsSummary {
  urgentAlerts: AutoReminder[];
  manualReminders: ManualReminder[];
  undoneManualCount: number;
  suggestions: SuggestedReminder[];
  periodicSummary: {
    tasks: EvaluatedPeriodicTask[];
    overdueCount: number;
    dueCount: number;
    upcomingCount: number;
    actionableCount: number;
  };
  criticalCount: number;
  attentionCount: number;
  totalCount: number;
  hasOutOfRange: boolean;
  badgeTone: "critical" | "warning" | "neutral";
}

/**
 * Aggregates urgent real-time alerts, team handover notes/suggestions, and grouped
 * 7/15/30-day periodic cadences into a unified summary for the global Notifications modal.
 */
export function buildNotificationsSummary(params: {
  draft: DailyDraft;
  dateKey: string;
  nowMinutes: number;
  currentShift: ShiftId;
  config?: KitchenConfig | undefined;
  groups?: ChecklistGroup[] | undefined;
  cameras?: ReadonlyArray<CameraSpec> | undefined;
  supplierRules?: ReadonlyArray<KitchenOrderRule> | undefined;
}): NotificationsSummary {
  const { draft, dateKey, nowMinutes, currentShift } = params;
  const effectiveConfig =
    params.config ?? (draft.kitchenConfig ? normalizeKitchenConfig(draft.kitchenConfig) : undefined);
  const effectiveGroups =
    params.groups ??
    (effectiveConfig ? resolveChecklistGroups(CHECKLIST_GROUPS, effectiveConfig) : CHECKLIST_GROUPS);
  const effectiveCameras =
    params.cameras ??
    (effectiveConfig ? resolveCameras(CAMARAS, effectiveConfig) : CAMARAS);
  const effectiveOrderRules =
    params.supplierRules ??
    (draft.suppliersState
      ? supplierProfilesToOrderRules(normalizeSuppliersState(draft.suppliersState).suppliers)
      : undefined);
  const allAuto = buildAutomaticReminders({
    draft,
    dateKey,
    nowMinutes,
    config: effectiveConfig,
    groups: effectiveGroups,
    cameras: effectiveCameras,
    supplierRules: effectiveOrderRules,
  });
  const urgentAlerts = allAuto.filter(
    (rem) => !rem.id.startsWith("auto-periodic-") && rem.id !== "auto-show-cooking",
  );

  const manualReminders = getVisibleManualReminders(draft.manualReminders ?? [], dateKey);
  const undoneManualCount = manualReminders.filter((r) => !r.done).length;

  const suggestions = buildSuggestedReminders({
    draft,
    dateKey,
    currentShift,
    existingReminders: draft.manualReminders ?? [],
    dismissedSuggestions: draft.dismissedSuggestions ?? [],
    cameras: effectiveCameras,
  });

  const periodicTasks = getDueOrUpcomingPeriodicTasks(
    effectiveGroups,
    draft.periodicTasks,
    dateKey,
    false,
  );
  let overdueCount = 0;
  let dueCount = 0;
  let upcomingCount = 0;
  for (const item of periodicTasks) {
    if (item.status === "overdue") overdueCount += 1;
    else if (item.status === "due") dueCount += 1;
    else if (item.status === "upcoming") upcomingCount += 1;
  }
  const actionableCount = overdueCount + dueCount;

  const criticalCount =
    urgentAlerts.filter((a) => a.priority === "critical").length + overdueCount;
  const attentionCount =
    urgentAlerts.filter((a) => a.priority !== "info").length +
    undoneManualCount +
    suggestions.length +
    actionableCount;
  const totalCount =
    urgentAlerts.length + undoneManualCount + suggestions.length + actionableCount;
  const hasOutOfRange = urgentAlerts.some((a) => a.id === "auto-out-of-range");

  const badgeTone: NotificationsSummary["badgeTone"] =
    hasOutOfRange || criticalCount > 0
      ? "critical"
      : attentionCount > 0 || totalCount > 0
        ? "warning"
        : "neutral";

  return {
    urgentAlerts,
    manualReminders,
    undoneManualCount,
    suggestions,
    periodicSummary: {
      tasks: periodicTasks,
      overdueCount,
      dueCount,
      upcomingCount,
      actionableCount,
    },
    criticalCount,
    attentionCount,
    totalCount,
    hasOutOfRange,
    badgeTone,
  };
}

/** Picks the most relevant initial tab when opening the Centro de Avisos modal. */
export function getDefaultNotificationsTab(summary: NotificationsSummary): NotificationsTabId {
  if (summary.urgentAlerts.length > 0) return "urgente";
  if (summary.undoneManualCount + summary.suggestions.length > 0) return "relevo";
  if (summary.periodicSummary.tasks.length > 0) return "cadencias";
  return "relevo";
}
