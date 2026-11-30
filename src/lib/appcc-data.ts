import {
  addDaysToDateKeyStrict,
  daysBetweenDateKeysStrict,
  formatDateKeyLocal,
  parseDateKeyStrict,
} from "./date-keys";
import {
  PERIODIC_GROUP_META,
  PERIODIC_UPCOMING_WINDOW_DAYS,
  createEmptyPeriodicTasks,
  evaluatePeriodicTask,
  evaluatePeriodicTasks,
  formatPeriodicTasksReport,
  getDueOrUpcomingPeriodicTasks,
  getPeriodicTaskSpecsFromGroups,
  isPeriodicGroupId,
  markPeriodicTaskDone,
  normalizePeriodicTasks,
  setPeriodicTaskLastDone,
  type EvaluatedPeriodicTask,
  type PeriodicCadence,
  type PeriodicGroupId,
  type PeriodicStatusKind,
  type PeriodicTaskRecord,
  type PeriodicTaskSpec,
  type PeriodicTasksMap,
} from "./periodic-tasks";
import {
  createDefaultHotelOps,
  createDefaultKitchenConfig,
  formatOilChangeDaysLabel,
  getActiveQualityChecks,
  getActiveServiceSchedule,
  getEffectiveBlockSchedule,
  getEnabledBlockIds,
  getQualityServiceForBlock,
  getTaskScheduledTime,
  normalizeHotelOps,
  normalizeKitchenConfig,
  type CustomChecklistGroupDefinition,
  type HotelOperationsConfig,
  type KitchenConfig,
  type QualityCheckConfigItem,
  type QualityServiceConfig,
  type ServiceScheduleId,
} from "./kitchen-config";
import type { ManualReminder } from "./reminders-engine";
import {
  createDefaultSuppliersState,
  normalizeSuppliersState,
  type SuppliersWorkspaceState,
} from "./suppliers-data";

export {
  createDefaultHotelOps,
  createDefaultKitchenConfig,
  formatOilChangeDaysLabel,
  getActiveQualityChecks,
  getActiveServiceSchedule,
  getEffectiveBlockSchedule,
  getEnabledBlockIds,
  getTaskScheduledTime,
  normalizeHotelOps,
  normalizeKitchenConfig,
  type CustomChecklistGroupDefinition,
  type HotelOperationsConfig,
  type ServiceScheduleId,
  type KitchenConfig,
  type QualityCheckConfigItem,
  type QualityServiceConfig,
  createDefaultSuppliersState,
  normalizeSuppliersState,
  type SuppliersWorkspaceState,
};

export {
  PERIODIC_GROUP_META,
  PERIODIC_UPCOMING_WINDOW_DAYS,
  createEmptyPeriodicTasks,
  evaluatePeriodicTask,
  evaluatePeriodicTasks,
  formatPeriodicTasksReport,
  getDueOrUpcomingPeriodicTasks,
  getPeriodicTaskSpecsFromGroups,
  isPeriodicGroupId,
  markPeriodicTaskDone,
  normalizePeriodicTasks,
  setPeriodicTaskLastDone,
  type EvaluatedPeriodicTask,
  type PeriodicCadence,
  type PeriodicGroupId,
  type PeriodicStatusKind,
  type PeriodicTaskRecord,
  type PeriodicTaskSpec,
  type PeriodicTasksMap,
};

export type ShiftId = "manana" | "tarde" | "cierre";

export interface CameraSpec {
  id: string;
  name: string;
  min: number;
  max: number;
}

export interface ChecklistGroup {
  id: string;
  shift: ShiftId | "personal";
  title: string;
  items: string[];
  itemKeys?: string[] | undefined;
  itemIntervals?: Array<number | undefined> | undefined;
  scheduledTime?: string | undefined;
  itemTimes?: Array<string | undefined> | undefined;
}

export interface SavedShiftRecord {
  id: string;
  fecha: string;
  fechaIso: string;
  turno: ShiftId;
  quien: string;
  accion: string;
  progreso: string;
  fueraDeRango: string[];
  tieneFoto: boolean;
  fotoNombre: string;
  fotoDataUrl?: string | undefined;
  fryers?: FryerRecord[];
  fryerLimit?: string;
  jars?: JarsRecord;
  quality?: QualityRecord;
  showCookingCleaning?: ShowCookingCleaningRecord;
  buffetOpening?: BuffetOpeningRecord;
  periodicTasks?: PeriodicTasksMap;
  temps?: Record<string, string>;
  checks?: Record<string, boolean>;
  cuenta?: string;
}

export type BuffetSeason = "verano" | "invierno";

export interface BuffetOpeningRecord {
  season: BuffetSeason;
  lunchOk: boolean;
  dinnerOk: boolean;
  poolBarOk: boolean;
  staffBreakfastOk: boolean;
  staffLunchOk: boolean;
  staffDinnerOk: boolean;
}

export const BUFFET_SEASON_LABELS: Record<BuffetSeason, string> = {
  verano: "Verano",
  invierno: "Invierno",
};

export const BUFFET_OPENING_ITEMS = [
  {
    id: "lunchOk",
    title: "Apertura bufet almuerzo (13:00)",
    checkLabel: "Comida y presentación OK",
    hours: { verano: "13:00 a 15:30", invierno: "13:00 a 15:00" },
  },
  {
    id: "dinnerOk",
    title: "Apertura bufet cena",
    checkLabel: "Comida y presentación OK",
    hours: { verano: "19:00 a 22:00", invierno: "18:30 a 21:30" },
  },
  {
    id: "poolBarOk",
    title: "Apertura y control Bar Piscina",
    checkLabel: "Comida y presentación OK",
    hours: { verano: "10:30 a 18:30", invierno: "10:30 a 18:30" },
  },
] as const;

export const STAFF_DINING_OPENING_ITEMS = [
  { id: "staffBreakfastOk", title: "Desayuno comedor de personal", checkLabel: "Apertura y chequeo OK", hours: "06:45 a 09:00" },
  { id: "staffLunchOk", title: "Almuerzo comedor de personal", checkLabel: "Apertura y chequeo OK", hours: "11:30 a 15:00" },
  { id: "staffDinnerOk", title: "Cena comedor de personal", checkLabel: "Apertura y chequeo OK", hours: "17:45 a 20:00" },
] as const;

export function createEmptyBuffetOpening(season: BuffetSeason = "verano"): BuffetOpeningRecord {
  return {
    season,
    lunchOk: false,
    dinnerOk: false,
    poolBarOk: false,
    staffBreakfastOk: false,
    staffLunchOk: false,
    staffDinnerOk: false,
  };
}

export function normalizeBuffetOpening(raw: unknown): BuffetOpeningRecord {
  const fallback = createEmptyBuffetOpening();
  if (!raw || typeof raw !== "object") return fallback;
  const row = raw as Record<string, unknown>;
  const season: BuffetSeason = row["season"] === "invierno" ? "invierno" : "verano";
  return {
    season,
    lunchOk: row["lunchOk"] === true,
    dinnerOk: row["dinnerOk"] === true,
    poolBarOk: row["poolBarOk"] === true,
    staffBreakfastOk: row["staffBreakfastOk"] === true,
    staffLunchOk: row["staffLunchOk"] === true,
    staffDinnerOk: row["staffDinnerOk"] === true,
  };
}

export function rollOverBuffetOpening(record: BuffetOpeningRecord): BuffetOpeningRecord {
  return createEmptyBuffetOpening(record.season);
}

export function calculateBuffetOpeningProgress(
  record: BuffetOpeningRecord,
  config?: KitchenConfig,
): { completed: number; total: number } {
  const hotelOps = config?.hotelOps;
  const buffetItems = hotelOps
    ? BUFFET_OPENING_ITEMS.filter((item) => {
        if (item.id === "poolBarOk") {
          return hotelOps.showPoolBar && hotelOps.qualityServices.manana.enabled && hotelOps.qualityServices.manana.includeBuffetOpening;
        }
        if (item.id === "lunchOk") {
          return hotelOps.qualityServices.tarde.enabled && hotelOps.qualityServices.tarde.includeBuffetOpening;
        }
        return hotelOps.qualityServices.noche.enabled && hotelOps.qualityServices.noche.includeBuffetOpening;
      })
    : BUFFET_OPENING_ITEMS;

  const staffItems = hotelOps
    ? hotelOps.showStaffDining
      ? STAFF_DINING_OPENING_ITEMS.filter((item) => {
          if (item.id === "staffBreakfastOk") {
            return hotelOps.qualityServices.manana.enabled && hotelOps.qualityServices.manana.includeStaffDiningOpening;
          }
          if (item.id === "staffLunchOk") {
            return hotelOps.qualityServices.tarde.enabled && hotelOps.qualityServices.tarde.includeStaffDiningOpening;
          }
          return hotelOps.qualityServices.noche.enabled && hotelOps.qualityServices.noche.includeStaffDiningOpening;
        })
      : []
    : STAFF_DINING_OPENING_ITEMS;

  const completed =
    buffetItems.filter((item) => record[item.id]).length +
    staffItems.filter((item) => record[item.id]).length;
  return { completed, total: buffetItems.length + staffItems.length };
}

export interface ResolvedBuffetOpeningItem {
  id: (typeof BUFFET_OPENING_ITEMS)[number]["id"];
  serviceId: Extract<ServiceScheduleId, "almuerzo" | "cena" | "poolBar">;
  title: string;
  checkLabel: string;
  hours: { verano: string; invierno: string };
  activeHours: string;
  hasSeasonalDiff: boolean;
}

export interface ResolvedStaffDiningItem {
  id: (typeof STAFF_DINING_OPENING_ITEMS)[number]["id"];
  serviceId: Extract<ServiceScheduleId, "staffBreakfast" | "staffLunch" | "staffDinner">;
  title: string;
  checkLabel: string;
  hours: string;
}

/** Resolves buffet & pool-bar opening cards dynamically from `kitchenConfig.serviceSchedules`. */
export function resolveBuffetOpeningItems(
  config?: KitchenConfig,
  season: BuffetSeason = "verano",
): ResolvedBuffetOpeningItem[] {
  const effective = config ?? createDefaultKitchenConfig();
  const lunchLabel = effective.hotelOps.qualityServices.tarde.label.trim() || "bufet almuerzo";
  const dinnerLabel = effective.hotelOps.qualityServices.noche.label.trim() || "bufet cena";
  const lunchSched = getActiveServiceSchedule("almuerzo", effective, season);
  const dinnerSched = getActiveServiceSchedule("cena", effective, season);
  const poolSched = getActiveServiceSchedule("poolBar", effective, season);

  return [
    {
      id: "lunchOk",
      serviceId: "almuerzo",
      title: `Apertura ${lunchLabel.charAt(0).toLowerCase()}${lunchLabel.slice(1)}`,
      checkLabel: "Comida y presentación OK",
      hours: { verano: lunchSched.veranoRange, invierno: lunchSched.inviernoRange },
      activeHours: lunchSched.activeRange,
      hasSeasonalDiff: lunchSched.hasSeasonalDiff,
    },
    {
      id: "dinnerOk",
      serviceId: "cena",
      title: `Apertura ${dinnerLabel.charAt(0).toLowerCase()}${dinnerLabel.slice(1)}`,
      checkLabel: "Comida y presentación OK",
      hours: { verano: dinnerSched.veranoRange, invierno: dinnerSched.inviernoRange },
      activeHours: dinnerSched.activeRange,
      hasSeasonalDiff: dinnerSched.hasSeasonalDiff,
    },
    {
      id: "poolBarOk",
      serviceId: "poolBar",
      title: "Apertura y control Bar Piscina",
      checkLabel: "Comida y presentación OK",
      hours: { verano: poolSched.veranoRange, invierno: poolSched.inviernoRange },
      activeHours: poolSched.activeRange,
      hasSeasonalDiff: poolSched.hasSeasonalDiff,
    },
  ];
}

/** Resolves staff dining room service schedules dynamically from `kitchenConfig.serviceSchedules`. */
export function resolveStaffDiningItems(
  config?: KitchenConfig,
  season: BuffetSeason = "verano",
): ResolvedStaffDiningItem[] {
  const effective = config ?? createDefaultKitchenConfig();
  return [
    {
      id: "staffBreakfastOk",
      serviceId: "staffBreakfast",
      title: "Desayuno comedor de personal",
      checkLabel: "Apertura y chequeo OK",
      hours: getActiveServiceSchedule("staffBreakfast", effective, season).activeRange,
    },
    {
      id: "staffLunchOk",
      serviceId: "staffLunch",
      title: "Almuerzo comedor de personal",
      checkLabel: "Apertura y chequeo OK",
      hours: getActiveServiceSchedule("staffLunch", effective, season).activeRange,
    },
    {
      id: "staffDinnerOk",
      serviceId: "staffDinner",
      title: "Cena comedor de personal",
      checkLabel: "Apertura y chequeo OK",
      hours: getActiveServiceSchedule("staffDinner", effective, season).activeRange,
    },
  ];
}

export function formatBuffetOpeningReport(record: BuffetOpeningRecord, config?: KitchenConfig): string[] {
  const hotelOps = config?.hotelOps;
  const seasonalEnabled = config?.seasonalEnabled !== false;
  const resolvedBuffet = resolveBuffetOpeningItems(config, record.season);
  const resolvedStaff = resolveStaffDiningItems(config, record.season);

  const buffetItems = hotelOps
    ? resolvedBuffet.filter((item) => {
        if (item.id === "poolBarOk") return hotelOps.showPoolBar;
        if (item.id === "lunchOk") return hotelOps.qualityServices.tarde.enabled;
        return hotelOps.qualityServices.noche.enabled;
      })
    : resolvedBuffet;

  const headerTitle =
    !hotelOps || hotelOps.showPoolBar
      ? "APERTURA DE BUFETS Y BAR PISCINA"
      : "APERTURA DE BUFETS";
  const headerLine = seasonalEnabled
    ? `${headerTitle} (Temporada: ${BUFFET_SEASON_LABELS[record.season]}):`
    : `${headerTitle}:`;

  const lines: string[] = [
    headerLine,
    ...buffetItems.map((item) => {
      const schedule = !item.hasSeasonalDiff
        ? item.activeHours
        : `${BUFFET_SEASON_LABELS[record.season]} ${item.hours[record.season]} | Verano ${item.hours.verano} / Invierno ${item.hours.invierno}`;
      return `- ${item.title} (${schedule}) — ${item.checkLabel}: ${record[item.id] ? "OK" : "Pendiente"}`;
    }),
  ];

  if (!hotelOps || hotelOps.showStaffDining) {
    lines.push(
      "APERTURA Y CHEQUEO COMEDOR DE PERSONAL:",
      ...resolvedStaff.map(
        (item) => `- ${item.title} (${item.hours}) — ${item.checkLabel}: ${record[item.id] ? "OK" : "Pendiente"}`,
      ),
    );
  }

  return lines;
}

export type QualityShift = "manana" | "tarde" | "noche";
export interface QualityShiftRecord {
  customerFood: boolean;
  staffFood: boolean;
  buffetSetup: boolean;
  coldTemp: string;
  hotTemp: string;
  customChecks?: Record<string, boolean> | undefined;
}
export type QualityRecord = Record<QualityShift, QualityShiftRecord>;
export const QUALITY_SHIFTS: Array<{ id: QualityShift; label: string }> = [
  { id: "manana", label: "Mañana" },
  { id: "tarde", label: "Tarde" },
  { id: "noche", label: "Noche" },
];
export const QUALITY_CHECKS = [
  { id: "customerFood", label: "Calidad de la comida elaborada para el bufet de clientes" },
  { id: "staffFood", label: "Calidad de la comida del personal" },
  { id: "buffetSetup", label: "Preparación y organización del montaje del bufet de clientes" },
] as const;

export function createEmptyQuality(): QualityRecord {
  const empty = (): QualityShiftRecord => ({ customerFood: false, staffFood: false, buffetSetup: false, coldTemp: "", hotTemp: "" });
  return { manana: empty(), tarde: empty(), noche: empty() };
}

export function normalizeQuality(raw: unknown): QualityRecord {
  const result = createEmptyQuality();
  if (!raw || typeof raw !== "object") return result;
  const source = raw as Record<string, unknown>;
  for (const shift of QUALITY_SHIFTS) {
    const value = source[shift.id];
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const normalizedCustom: Record<string, boolean> = {};
    if (row["customChecks"] && typeof row["customChecks"] === "object" && !Array.isArray(row["customChecks"])) {
      for (const [k, v] of Object.entries(row["customChecks"] as Record<string, unknown>)) {
        if (typeof v === "boolean") normalizedCustom[k] = v;
      }
    }
    result[shift.id] = {
      customerFood: row["customerFood"] === true,
      staffFood: row["staffFood"] === true,
      buffetSetup: row["buffetSetup"] === true,
      coldTemp: typeof row["coldTemp"] === "string" ? row["coldTemp"] : "",
      hotTemp: typeof row["hotTemp"] === "string" ? row["hotTemp"] : "",
      ...(Object.keys(normalizedCustom).length > 0 ? { customChecks: normalizedCustom } : {}),
    };
  }
  return result;
}

/** Reads whether a quality check (built-in or custom) is marked done on a shift row. */
export function isQualityCheckDone(row: QualityShiftRecord, checkId: string): boolean {
  if (checkId === "customerFood") return row.customerFood;
  if (checkId === "staffFood") return row.staffFood;
  if (checkId === "buffetSetup") return row.buffetSetup;
  return Boolean(row.customChecks?.[checkId]);
}

/** Reuse the actual buffet ranges; quality readings remain independent per shift. */
export function getQualityTemperatureSpecs(
  cameras?: ReadonlyArray<CameraSpec>,
): Array<{ field: "coldTemp" | "hotTemp"; camera: CameraSpec }> {
  const source = cameras ?? CAMARAS;
  const cold = source.find((c) => c.id === "t13") ?? CAMARAS.find((c) => c.id === "t13");
  const hot = source.find((c) => c.id === "t14") ?? CAMARAS.find((c) => c.id === "t14");
  if (!cold || !hot) return [];
  return [{ field: "coldTemp", camera: cold }, { field: "hotTemp", camera: hot }];
}

export function getQualityOutOfRange(
  quality: QualityRecord,
  cameras?: ReadonlyArray<CameraSpec>,
  config?: KitchenConfig,
): Array<{ camera: CameraSpec; value: string }> {
  const services = config?.hotelOps?.qualityServices;
  return QUALITY_SHIFTS.flatMap((shift) => {
    const svc = services?.[shift.id];
    if (svc && !svc.enabled) return [];
    const label = svc?.label ?? shift.label;
    return getQualityTemperatureSpecs(cameras).flatMap(({ field, camera }) => {
      if (svc && field === "coldTemp" && !svc.includeColdTemp) return [];
      if (svc && field === "hotTemp" && !svc.includeHotTemp) return [];
      const value = quality[shift.id][field];
      return evaluateTemperature(value, camera.min, camera.max) === "fuera"
        ? [{ camera: { ...camera, id: `quality-${shift.id}-${field}`, name: `${camera.name} · Calidad ${label}` }, value }]
        : [];
    });
  });
}

export function calculateQualityProgress(
  quality: QualityRecord,
  cameras?: ReadonlyArray<CameraSpec>,
  config?: KitchenConfig,
): { completed: number; total: number } {
  const tempSpecs = getQualityTemperatureSpecs(cameras);
  if (!config) {
    const completed = QUALITY_SHIFTS.reduce((sum, shift) => {
      const row = quality[shift.id];
      return (
        sum +
        QUALITY_CHECKS.filter((check) => row[check.id]).length +
        tempSpecs.filter(({ field, camera }) => evaluateTemperature(row[field], camera.min, camera.max) !== "pendiente").length
      );
    }, 0);
    return { completed, total: QUALITY_SHIFTS.length * (QUALITY_CHECKS.length + tempSpecs.length) };
  }

  const activeChecks = getActiveQualityChecks(config);
  const services = config.hotelOps.qualityServices;
  let completed = 0;
  let total = 0;

  for (const shift of QUALITY_SHIFTS) {
    const svc = services[shift.id];
    if (!svc.enabled) continue;
    const row = quality[shift.id];
    const activeSpecs = tempSpecs.filter(({ field }) =>
      field === "coldTemp" ? svc.includeColdTemp : svc.includeHotTemp,
    );
    total += activeChecks.length + activeSpecs.length;
    completed += activeChecks.filter((check) => isQualityCheckDone(row, check.id)).length;
    completed += activeSpecs.filter(
      ({ field, camera }) => evaluateTemperature(row[field], camera.min, camera.max) !== "pendiente",
    ).length;
  }

  return { completed, total };
}

export function formatQualityReport(
  quality: QualityRecord,
  cameras?: ReadonlyArray<CameraSpec>,
  config?: KitchenConfig,
): string[] {
  const tempSpecs = getQualityTemperatureSpecs(cameras);
  const services = config?.hotelOps?.qualityServices;
  const activeChecks = config
    ? getActiveQualityChecks(config)
    : QUALITY_CHECKS.map((c) => ({ id: c.id, label: c.label }));
  const enabledShifts = QUALITY_SHIFTS.filter((s) => !services || services[s.id].enabled);

  return [
    "CONTROL DE CALIDAD PRE-SERVICIO (BUFETS):",
    ...enabledShifts.flatMap((shift) => {
      const svc = services?.[shift.id];
      const row = quality[shift.id];
      const headerLabel = svc ? `${shift.label} (${svc.label})` : shift.label;
      const shiftSpecs = tempSpecs.filter(({ field }) =>
        svc ? (field === "coldTemp" ? svc.includeColdTemp : svc.includeHotTemp) : true,
      );
      return [
        `Turno ${headerLabel}:`,
        ...activeChecks.map(
          (check) => `- ${check.label}: ${isQualityCheckDone(row, check.id) ? "Revisado" : "Pendiente"}`,
        ),
        ...shiftSpecs.map(
          ({ field, camera }) =>
            `- ${camera.name} (${camera.min} a ${camera.max}°C): ${row[field] || "--"}°C [${evaluateTemperature(row[field], camera.min, camera.max).toUpperCase()}]`,
        ),
      ];
    }),
  ];
}

export interface FryerRecord {
  id: string;
  name: string;
  filtered: boolean;
  polars: string;
  lastChange: string;
  nextChange: string;
}

export function createFryer(id: string, name: string): FryerRecord {
  return { id, name, filtered: false, polars: "", lastChange: "", nextChange: "" };
}

export function parsePolarPercentage(raw: string): number | null {
  if (!/^\d+(?:[.,]\d+)?$/.test(raw.trim())) return null;
  const value = Number(raw.trim().replace(",", "."));
  return value >= 0 && value <= 100 ? value : null;
}

export function getFryerStatus(
  fryer: FryerRecord,
  limit: string,
  dateKey: string,
  options?: { oilChangeDays?: ReadonlyArray<number> | undefined; warningPolars?: number | undefined },
): string {
  const oilDays = options?.oilChangeDays;
  const warningPolars = options?.warningPolars ?? 14;
  const value = parsePolarPercentage(fryer.polars);
  const threshold = parsePolarPercentage(limit || "20");
  if (value !== null && threshold !== null && threshold > 0 && value >= threshold) return "CAMBIAR ACEITE";
  if (fryer.polars && value === null) return "Medición no válida (0 a 100%)";
  if (fryer.lastChange && fryer.lastChange === dateKey && value !== null && value < warningPolars) return "Cambio de aceite registrado hoy";
  if (dateKey && isOilChangeDay(dateKey, oilDays) && fryer.lastChange !== dateKey) {
    const daysText = oilDays ? formatOilChangeDaysLabel(oilDays) : "jueves y domingo";
    return `CAMBIAR ACEITE · toca hoy (${daysText})`;
  }
  if (fryer.nextChange && dateKey && fryer.nextChange <= dateKey && fryer.lastChange !== dateKey) return "CAMBIAR ACEITE";
  if (value === null) return "Medición diaria pendiente";
  if (threshold === null || threshold === 0) return "Medición registrada · límite pendiente";
  if (value >= warningPolars) return `PREPARAR CAMBIO DE ACEITE · componentes polares desde el ${warningPolars}%`;
  return "Por debajo del límite de componentes polares";
}

export function normalizeFryers(raw: unknown): FryerRecord[] {
  if (!Array.isArray(raw)) return [createFryer("f1", "Freidora 1")];
  const rows = raw.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"));
  return rows.map((r, i) => ({
    id: typeof r["id"] === "string" ? r["id"] : `f${i + 1}`,
    name: typeof r["name"] === "string" ? r["name"] : `Freidora ${i + 1}`,
    filtered: r["filtered"] === true,
    polars: typeof r["polars"] === "string" ? r["polars"] : "",
    lastChange: typeof r["lastChange"] === "string" ? r["lastChange"] : "",
    nextChange: typeof r["nextChange"] === "string" ? r["nextChange"] : "",
  }));
}

export function rollOverFryers(fryers: FryerRecord[]): FryerRecord[] {
  return fryers.map((fryer) => ({ ...fryer, filtered: false, polars: "" }));
}

/** Cambio de aceite fijo (por defecto: jueves y domingo). */
export function isOilChangeDay(
  dateKey: string,
  oilChangeDays: ReadonlyArray<number> = [4, 0],
): boolean {
  const day = parseDateKey(dateKey)?.getDay();
  return day !== undefined && oilChangeDays.includes(day);
}

export function getNextOilChangeDay(
  dateKey: string,
  oilChangeDays: ReadonlyArray<number> = [4, 0],
): string {
  if (oilChangeDays.length === 0) return "";
  for (let i = 1; i <= 7; i += 1) {
    const next = addDaysToDateKey(dateKey, i);
    if (next && isOilChangeDay(next, oilChangeDays)) return next;
  }
  return "";
}

export interface JarsRecord {
  lastChange: string;
  intervalDays: string;
}

export function createEmptyJars(): JarsRecord {
  return { lastChange: "", intervalDays: "7" };
}

export function normalizeJars(raw: unknown): JarsRecord {
  if (!raw || typeof raw !== "object") return createEmptyJars();
  const row = raw as Record<string, unknown>;
  return {
    lastChange: typeof row["lastChange"] === "string" ? row["lastChange"] : "",
    intervalDays: typeof row["intervalDays"] === "string" ? row["intervalDays"] : "7",
  };
}

export function parseIntervalDays(raw: string): number | null {
  const value = Number(String(raw).trim());
  return Number.isInteger(value) && value > 0 && value <= 365 ? value : null;
}

export function parseDateKey(dateKey: string): Date | null {
  return parseDateKeyStrict(dateKey);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  return addDaysToDateKeyStrict(dateKey, days);
}

export function daysBetweenDateKeys(fromKey: string, toKey: string): number {
  return daysBetweenDateKeysStrict(fromKey, toKey);
}

export function getJarsNextChange(jars: JarsRecord): string {
  const interval = parseIntervalDays(jars.intervalDays);
  if (!jars.lastChange.trim() || interval === null) return "";
  return addDaysToDateKey(jars.lastChange, interval);
}

export function getJarsStatus(jars: JarsRecord, dateKey: string): string {
  if (!jars.lastChange.trim()) return "Pendiente: apunta la fecha del último cambio de botes";
  if (parseDateKey(jars.lastChange) === null) return "Fecha del último cambio no válida";
  const interval = parseIntervalDays(jars.intervalDays);
  if (interval === null) return "Periodicidad no válida: pon días mayor que 0";
  const next = addDaysToDateKey(jars.lastChange, interval);
  if (!dateKey) return `Próximo cambio: ${next}`;
  if (next <= dateKey) {
    const late = daysBetweenDateKeys(next, dateKey);
    return late > 0 ? `CAMBIAR BOTES · ${late} día(s) de retraso` : "CAMBIAR BOTES · toca hoy";
  }
  return `Próximo cambio: ${next} (en ${daysBetweenDateKeys(dateKey, next)} día(s))`;
}

export function formatJarsReport(jars: JarsRecord, dateKey: string): string[] {
  const interval = parseIntervalDays(jars.intervalDays);
  return [
    `- Último cambio: ${jars.lastChange || "Sin registrar"} | Periodicidad: ${interval ? `cada ${interval} días` : "Sin definir"} | Próximo cambio: ${getJarsNextChange(jars) || "Sin programar"} | ${getJarsStatus(jars, dateKey)}`,
  ];
}

export const SHOW_COOKING_CLEANING_DAYS = 15;

export interface ShowCookingCleaningRecord {
  lastCleaning: string;
  nextCleaning: string;
}

export function createEmptyShowCookingCleaning(): ShowCookingCleaningRecord {
  return { lastCleaning: "", nextCleaning: "" };
}

export function normalizeShowCookingCleaning(raw: unknown): ShowCookingCleaningRecord {
  if (!raw || typeof raw !== "object") return createEmptyShowCookingCleaning();
  const row = raw as Record<string, unknown>;
  return {
    lastCleaning: typeof row["lastCleaning"] === "string" ? row["lastCleaning"] : "",
    nextCleaning: typeof row["nextCleaning"] === "string" ? row["nextCleaning"] : "",
  };
}

export function getShowCookingNextCleaning(record: ShowCookingCleaningRecord): string {
  if (record.nextCleaning.trim()) {
    return parseDateKey(record.nextCleaning) ? record.nextCleaning.trim() : "";
  }
  if (!record.lastCleaning.trim() || parseDateKey(record.lastCleaning) === null) return "";
  return addDaysToDateKey(record.lastCleaning, SHOW_COOKING_CLEANING_DAYS);
}

export function getShowCookingCleaningStatus(record: ShowCookingCleaningRecord, dateKey: string): string {
  if (record.lastCleaning.trim() && parseDateKey(record.lastCleaning) === null) {
    return "Fecha de última limpieza no válida";
  }
  if (record.nextCleaning.trim() && parseDateKey(record.nextCleaning) === null) {
    return "Fecha programada no válida";
  }
  const next = getShowCookingNextCleaning(record);
  if (!next) return "Pendiente: apunta la última limpieza o programa la próxima fecha (cada 15 días)";
  if (!dateKey) return `Próxima limpieza programada: ${next}`;
  if (next <= dateKey) {
    const late = daysBetweenDateKeys(next, dateKey);
    return late > 0
      ? `TOCA LIMPIEZA (CADA 15 DÍAS) · ${late} día(s) de retraso`
      : "TOCA LIMPIEZA (CADA 15 DÍAS) · hoy";
  }
  return `Próxima limpieza programada: ${next} (en ${daysBetweenDateKeys(dateKey, next)} día(s))`;
}

export function formatShowCookingReport(record: ShowCookingCleaningRecord, dateKey: string): string[] {
  return [
    `- Debajo de fuegos y plancha del bufet del show cooking (cada ${SHOW_COOKING_CLEANING_DAYS} días) | Última limpieza: ${record.lastCleaning || "Sin registrar"} | Próxima programada: ${getShowCookingNextCleaning(record) || "Sin programar"} | ${getShowCookingCleaningStatus(record, dateKey)}`,
  ];
}

export interface DailyDraft {
  dateKey: string;
  checksVersion: number;
  temps: Record<string, string>;
  checks: Record<string, boolean>;
  accion: string;
  quien: string;
  fotoNombre: string;
  fotoDataUrl: string;
  fryers: FryerRecord[];
  fryerLimit: string;
  jars: JarsRecord;
  quality: QualityRecord;
  showCookingCleaning: ShowCookingCleaningRecord;
  buffetOpening: BuffetOpeningRecord;
  ordersDone?: Record<string, boolean>;
  periodicTasks?: PeriodicTasksMap;
  manualReminders?: ManualReminder[];
  dismissedSuggestions?: string[];
  kitchenConfig?: KitchenConfig;
  suppliersState?: SuppliersWorkspaceState;
}

export type TempStatus = "pendiente" | "ok" | "fuera";

export const CAMARAS: CameraSpec[] = [
  { id: "t0", name: "Cámara Ensalada", min: 0, max: 4 },
  { id: "t1", name: "Cámara Pastelería", min: 0, max: 4 },
  { id: "t2", name: "Cámara Desayuno", min: 0, max: 4 },
  { id: "t3", name: "Cámara Pescadería", min: 0, max: 4 },
  { id: "t4", name: "Cámara Carnicería", min: 0, max: 4 },
  { id: "t5", name: "Congelador General", min: -30, max: -18 },
  { id: "t6", name: "Congelador Desayuno", min: -30, max: -18 },
  { id: "t7", name: "Cuarto Frío Carnicería", min: 0, max: 15 },
  { id: "t8", name: "Cuarto Frío Pescadería", min: 0, max: 15 },
  { id: "t9", name: "Cuarto Frío Pastelería", min: 0, max: 15 },
  { id: "t10", name: "Cuarto Frío Ensaladas", min: 0, max: 15 },
  { id: "t11", name: "Cuarto Frío Desayuno", min: 0, max: 15 },
  { id: "t12", name: "Neveras bajo mesa", min: 0, max: 4 },
  { id: "t16", name: "Neveras bajo mesa - Bar Piscina", min: 0, max: 4 },
  { id: "t17", name: "Neveras bajo mesa - Show Cooking", min: 0, max: 4 },
  { id: "t13", name: "Buffet Frío", min: 0, max: 4 },
  { id: "t14", name: "Buffet Caliente", min: 65, max: 90 },
  { id: "t15", name: "Armarios Calientes", min: 65, max: 90 },
];

export const CHECKLIST_GROUPS: ChecklistGroup[] = [
  {
    id: "checkManana",
    shift: "manana",
    title: "ALMACENAMIENTO Y FIFO",
    items: [
      "FIFO revisado en todas las cámaras",
      "Fechas caducidad revisadas - todos los productos",
      "Todo tapado y etiquetado - nada destapado",
      "Zona seco verduras: limpia y ordenada",
      "Zona seco cocina: ordenado y limpio",
      "Palets limpios en todas las zonas",
      "Lavamanos todas las zonas: temperatura agua OK",
      "Botes especias, sal, azúcar y otros: etiquetados con producto y fecha",
      "Botes limpios por dentro y por fuera - sin restos ni grumos",
    ],
  },
  {
    id: "checkQuim",
    shift: "manana",
    title: "QUÍMICOS",
    items: [
      "Productos químicos en su zona adecuada",
      "Concentración lejía alimentaria correcta",
      "Bote de lejía alimentaria: dosifica correctamente la lejía",
    ],
  },
  {
    id: "checkTarde",
    shift: "tarde",
    title: "DURANTE SERVICIO - TARDE",
    items: [
      "Superficies limpias entre elaboraciones",
      "Bajo mesas y bordes limpios",
      "Boquillas grifos y alrededores limpios",
      "Dispensadores papel y jabón llenos y limpios",
      "Freidoras limpias + medición componentes polares",
      "Cambio aceite si toca",
      "Mise en place en orden + trabajo en equipo",
      "Ronda de supervisión: Bar Piscina, Fisquito y Barbacoa",
    ],
  },
  {
    id: "checkSemanal",
    shift: "tarde",
    title: "SEMANAL - 1 vez por semana",
    items: [
      "Ventiladores: limpieza + revisar óxido",
      "Revisar rotura azulejos en toda cocina",
      "Limpieza profunda hornos, marmitas, campanas",
      "Revisión trampas plagas",
      "Limpieza profunda evaporadores",
      "Cambio periódico de botes: vaciar, lavar y renovar los deteriorados",
      "Rodapiés del pasillo entrada cocina: limpios",
      "Techo de los hornos: revisar si necesita pintar",
    ],
  },
  {
    id: "checkCierre",
    shift: "cierre",
    title: "LIMPIEZA GENERAL - CIERRE",
    items: [
      "Suelo de toda la cocina: limpio",
      "Planchas limpias y recogidas",
      "Campana extractora de cocina y puntos de venta: limpia",
      "Bar Piscina limpio",
      "Buffet frío y caliente: toda la maquinaria y muebles limpios",
      "Carros de bufetear: limpios y desinfectados",
      "Torres de almacenar: limpias por dentro y por fuera",
      "Tren lavado: limpieza + filtros - perfecto estado",
      "Platería y marmitón: puesto limpio sig. turno",
      "Lavamanos: limpieza interna",
      "Botes de especias, sal, azúcar y otros: cerrados y en su zona",
      "Palets de almacenaje de tapas y material de trabajo: limpios",
      "Botes de harina: limpios por dentro y por fuera",
      "Botes de puré de patatas: limpios por dentro y por fuera",
      "Estanterías de enlatados: limpias; zonas con óxido comunicadas a mantenimiento",
      "Aspersores rojos contra incendios: sin grasa; limpieza por mantenimiento autorizado",
      "Dispensadores de papel y jabón: limpios",
      "Dispensadores con papel y jabón disponibles",
    ],
  },
  {
    id: "checkCamaras",
    shift: "cierre",
    title: "CÁMARAS - POR CADA UNA DE LAS 12",
    items: [
      "Estanterías limpias - las 12 cámaras",
      "Suelo limpio - las 12 cámaras",
      "Evaporador limpio sin hielo",
      "Todo tapado y etiquetado + FIFO revisado",
    ],
  },
  {
    id: "checkBasura",
    shift: "cierre",
    title: "BASURA Y CIERRE ADMIN",
    items: [
      "Cuarto basura limpio",
      "Pesar desperdicios - partida caliente",
      "Cuadrantes: limpieza, temp, polares, FIFO",
      "Cubos de basura y reciclaje de toda la cocina: limpios y con tapa (diario)",
    ],
  },
  {
    id: "checkDetalle",
    shift: "cierre",
    title: "LIMPIEZA DETALLADA",
    items: [
      "Enchufes limpios (sin mojar, con cuidado)",
      "Detrás y debajo de las máquinas",
      "Interior de los muebles",
      "Paredes",
      "Puertas",
      "Gomas de puertas y neveras",
      "Estantes",
      "Fregaderos",
    ],
  },
  {
    id: "checkEquiposDiarios",
    shift: "cierre",
    title: "LIMPIEZA Y REVISIÓN DIARIA - EQUIPOS Y ZONAS",
    items: [
      "Tostadoras: limpias y revisadas",
      "Cestas de pan: limpias y revisadas",
      "Desagües: limpios y sin obstrucciones",
      "Tiradores de puertas: limpios",
      "Hornos: limpios y revisados",
      "Fogones: limpios y revisados",
      "Barbacoa: limpia y revisada",
      "Baño María: limpio y revisado",
      "Cortaverduras: limpio y revisado",
      "Abatidor: limpio y revisado",
      "Armarios calientes: limpios y revisados",
      "Zona de trinche: limpia y revisada",
      "Cuecepasta: limpio y revisado",
      "Cortina de viento: limpia y funcionando",
      "Matamoscas: limpio y funcionando",
      "Muebles del bufet caliente: puertas por fuera y por dentro, y estantes",
      "Parte baja de las planchas: puertas y parte interior",
      "Bufet del show cooking caliente: hornos de pizza y pan limpios",
      "Lámparas del bufet caliente: revisar que estén todas operativas",
      "Comedor de personal: limpieza de todas las máquinas",
      "Dispensadores de jabón: tren de lavado y central de higiene",
    ],
  },
  {
    id: "checkDesayunoMaquinas",
    shift: "manana",
    title: "LIMPIEZA DE MAÑANA — ANTES DE LAS 11:30",
    items: [
      "Máquina de café: limpia y revisada (antes de las 11:30)",
      "Máquina de zumo: limpia y revisada (antes de las 11:30)",
    ],
  },
  {
    id: "checkQuincenal",
    shift: "tarde",
    title: "LIMPIEZA Y REVISIÓN QUINCENAL - CADA 15 DÍAS",
    items: [
      "Techos: limpios y revisados",
      "Lámparas: limpias y revisadas",
      "Congeladores: limpieza y revisión",
      "Arcones: limpieza y revisión",
      "Debajo de los fuegos y plancha del bufet del show cooking: limpieza y revisión",
    ],
  },
  {
    id: "checkMensual",
    shift: "tarde",
    title: "MENSUAL - 1 VEZ AL MES",
    items: [
      "Material de trabajo en cocina y bufet: revisar si se necesita (pinzas, cucharones, sartenes, ollas, bandejas, gastros cuadrados y de todos los tamaños)",
    ],
  },
  {
    id: "checkPersonal",
    shift: "personal",
    title: "PERSONAL - UNIFORMES Y HORARIOS",
    items: [
      "Todo el personal perfectamente uniformado y con plaquita identificativa",
      "Horarios listos con 15 días de antelación",
      "Entrada del personal a su hora",
      "Salida del personal a su hora",
    ],
  },
  ...(["manana", "tarde", "cierre"] as const).map((shift): ChecklistGroup => ({
    id: `checkComedorPersonal_${shift}`,
    shift,
    title: "COMEDOR DE PERSONAL - DISPONIBILIDAD POR TURNO",
    items: ["Cubiertos, vasos y platos suficientes durante todo el turno"],
  })),
  {
    id: "checkEpis",
    shift: "personal",
    title: "EPIs Y SEÑALIZACIÓN - DISPONIBILIDAD",
    items: [
      "Protectores auditivos (tapa oídos) disponibles para el personal",
      "Gafas protectoras disponibles para el personal",
      "Guantes de metal disponibles para el personal",
      "Chalecos para el frío disponibles para el personal",
      "Conos de señalización de piso resbaladizo disponibles",
    ],
  },
];

/** Remap deleted duplicates without transferring a tick to a different task. */
export function migrateCleaningChecks(checks: Record<string, boolean>, version = 1): Record<string, boolean> {
  if (version >= 3) return { ...checks };
  let next = { ...checks };
  if (version < 2) {
    for (const key of Object.keys(next)) {
      if (key.startsWith("checkDetalle:") || key.startsWith("checkBasura:")) delete next[key];
    }
    // Old grouped surfaces and buffet scope expanded: require a fresh check.
    delete next["checkCierre:0"];
    delete next["checkCierre:4"];
    for (let i = 0; i <= 6; i += 1) next[checkItemKey("checkDetalle", i)] = checks[checkItemKey("checkDetalle", i)] === true;
    next["checkDetalle:7"] = checks["checkDetalle:8"] === true;
    if (checks["checkDetalle:7"]) next["checkCierre:2"] = true;
    if (checks["checkDetalle:9"]) next["checkCierre:9"] = true;
    next["checkBasura:0"] = checks["checkBasura:0"] === true;
    next["checkBasura:1"] = checks["checkBasura:2"] === true;
    next["checkBasura:2"] = checks["checkBasura:3"] === true;
    next["checkBasura:3"] = checks["checkBasura:4"] === true;
  }
  if (version < 3) {
    const prev = { ...next };
    for (const key of Object.keys(next)) {
      if (key.startsWith("checkEquiposDiarios:")) delete next[key];
    }
    if (prev["checkEquiposDiarios:0"]) next["checkDesayunoMaquinas:0"] = true;
    if (prev["checkEquiposDiarios:1"]) next["checkDesayunoMaquinas:1"] = true;
    for (let i = 2; i <= 22; i += 1) {
      if (prev[`checkEquiposDiarios:${i}`]) next[`checkEquiposDiarios:${i - 2}`] = true;
    }
  }
  return next;
}

export const SHIFT_LABELS: Record<ShiftId, string> = {
  manana: "Mañana",
  tarde: "Tarde",
  cierre: "Cierre",
};

export const TOTAL_CHECKBOXES = CHECKLIST_GROUPS.reduce((sum, g) => sum + g.items.length, 0);
export const TOTAL_ITEMS = CAMARAS.length + TOTAL_CHECKBOXES;

export function checkItemKey(groupId: string, index: number): string {
  return `${groupId}:${index}`;
}

export function getGroupItemKey(
  group: { id: string; itemKeys?: string[] | undefined },
  index: number,
): string {
  return group.itemKeys?.[index] ?? checkItemKey(group.id, index);
}

export function sanitizeTemperatureInput(raw: string): string {
  let value = raw.replace(/[\u2212\u2013\u2014]/g, "-").replace(/[^0-9.,-]/g, "");
  const negative = value.startsWith("-");
  value = value.replace(/-/g, "");
  const sepIndex = value.search(/[.,]/);
  if (sepIndex >= 0) {
    const separator = value[sepIndex];
    const head = value.slice(0, sepIndex);
    const tail = value.slice(sepIndex + 1).replace(/[.,]/g, "");
    value = `${head}${separator}${tail}`;
  }
  return negative ? `-${value}` : value;
}

export function toggleTemperatureSign(raw: string | undefined): string {
  const clean = sanitizeTemperatureInput(raw ?? "");
  if (clean.startsWith("-")) return clean.slice(1);
  return `-${clean}`;
}

export function evaluateTemperature(raw: string | undefined, min: number, max: number): TempStatus {
  if (!raw || raw.trim() === "") return "pendiente";
  const normalized = raw.trim().replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value)) return "pendiente";
  return value >= min && value <= max ? "ok" : "fuera";
}

export function getOutOfRangeCameras(
  temps: Record<string, string>,
  cameras: ReadonlyArray<CameraSpec> = CAMARAS,
): Array<{ camera: CameraSpec; value: string }> {
  return cameras.flatMap((camera) => {
    const raw = temps[camera.id];
    return evaluateTemperature(raw, camera.min, camera.max) === "fuera" && raw !== undefined
      ? [{ camera, value: raw.trim() }]
      : [];
  });
}

export function calculateProgress(
  temps: Record<string, string>,
  checks: Record<string, boolean>,
  periodicTasks?: PeriodicTasksMap,
  dateKey?: string,
  customGroups?: ChecklistGroup[],
  customCameras?: ReadonlyArray<CameraSpec>,
): { completed: number; total: number; percent: number } {
  const groups = customGroups ?? CHECKLIST_GROUPS;
  const activeCameras = customCameras ?? CAMARAS;
  const tempDone = activeCameras.filter((c) => evaluateTemperature(temps[c.id], c.min, c.max) !== "pendiente").length;
  const useCadence = periodicTasks !== undefined && Boolean(dateKey);
  let checkDone = 0;
  let totalCheckboxes = 0;
  for (const group of groups) {
    totalCheckboxes += group.items.length;
    if (useCadence && isPeriodicGroupId(group.id)) {
      const periodicGroupId = group.id;
      const meta = PERIODIC_GROUP_META[periodicGroupId];
      group.items.forEach((item, idx) => {
        const key = getGroupItemKey(group, idx);
        if (checks[key]) {
          checkDone += 1;
          return;
        }
        const defaultIntervalDays = group.itemIntervals?.[idx] ?? meta.defaultIntervalDays;
        const evaluated = evaluatePeriodicTask(
          {
            key,
            groupId: periodicGroupId,
            index: idx,
            title: item,
            cadence: meta.cadence,
            cadenceLabel: meta.label,
            cadenceShortLabel: meta.shortLabel,
            defaultIntervalDays,
          },
          periodicTasks,
          dateKey ?? "",
        );
        if (evaluated.status === "ok" || evaluated.status === "upcoming") {
          checkDone += 1;
        }
      });
      continue;
    }
    group.items.forEach((_, idx) => {
      if (checks[getGroupItemKey(group, idx)]) checkDone += 1;
    });
  }
  const total = activeCameras.length + totalCheckboxes;
  const completed = tempDone + checkDone;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 100;
  return { completed, total, percent };
}

export function validateSignOff(params: {
  temps: Record<string, string>;
  quality?: QualityRecord;
  accion: string;
  tieneFoto: boolean;
  cameras?: ReadonlyArray<CameraSpec> | undefined;
  kitchenConfig?: KitchenConfig | undefined;
}): { ok: true } | { ok: false; message: string } {
  const outOfRange = [
    ...getOutOfRangeCameras(params.temps, params.cameras),
    ...(params.quality ? getQualityOutOfRange(params.quality, params.cameras, params.kitchenConfig) : []),
  ];
  if (outOfRange.length > 0) {
    if (!params.tieneFoto) {
      return { ok: false, message: "Hay temperaturas fuera de rango. Adjunta una foto obligatoria antes de firmar." };
    }
    if (params.accion.trim().length === 0) {
      return { ok: false, message: "Explica qué medida correctiva aplicaste para la temperatura fuera de rango." };
    }
  }
  return { ok: true };
}

export function buildSanidadReport(records: SavedShiftRecord[], currentTemps: Record<string, string>, fryers: FryerRecord[] = [], fryerLimit = "", dateKey = "", jars: JarsRecord = createEmptyJars(), quality?: QualityRecord, showCookingCleaning: ShowCookingCleaningRecord = createEmptyShowCookingCleaning(), teamHeader = "NORMAN ELIE (JEFE COCINA)", buffetOpening?: BuffetOpeningRecord, periodicTasks?: PeriodicTasksMap, customGroups?: ChecklistGroup[], customCameras?: ReadonlyArray<CameraSpec>, kitchenConfig?: KitchenConfig): string {
  const groups = customGroups ?? CHECKLIST_GROUPS;
  const activeCameras = customCameras ?? CAMARAS;
  const hotelOps = kitchenConfig?.hotelOps;
  const lines: string[] = [
    `INFORME APPCC COCINA - ${teamHeader}`,
    `Generado: ${new Date().toLocaleString("es-ES")}`,
    "============================================================",
    "",
    "REGISTRO DE TURNOS FIRMADOS:",
  ];

  if (records.length === 0) {
    lines.push("Sin turnos firmados todavía.");
  } else {
    for (const r of records) {
      const incidencias = r.fueraDeRango.length > 0 ? ` | FUERA DE RANGO: ${r.fueraDeRango.join(", ")}` : "";
      const foto = r.tieneFoto ? ` | Foto: ${r.fotoNombre || "Adjunta"}` : "";
      const accion = r.accion.trim() ? ` | Acción: ${r.accion.trim()}` : "";
      const cuenta = r.cuenta?.trim() ? ` | Cuenta: ${r.cuenta.trim()}` : "";
      lines.push(`${r.fecha} | Turno ${SHIFT_LABELS[r.turno]} | ${r.quien} | ${r.progreso}${cuenta}${incidencias}${foto}${accion}`);
      if (r.fryers?.length && (!hotelOps || hotelOps.showFryers)) {
        lines.push(...formatFryerReport(r.fryers, r.fryerLimit ?? "", r.fechaIso.slice(0, 10), kitchenConfig));
      }
      if (r.jars) lines.push(...formatJarsReport(r.jars, r.fechaIso.slice(0, 10)));
      if (r.quality) lines.push(...formatQualityReport(r.quality, activeCameras, kitchenConfig));
      if (r.buffetOpening) lines.push(...formatBuffetOpeningReport(r.buffetOpening, kitchenConfig));
      if (r.showCookingCleaning && (!hotelOps || hotelOps.showShowCooking)) {
        lines.push(...formatShowCookingReport(r.showCookingCleaning, r.fechaIso.slice(0, 10)));
      }
      if (r.periodicTasks && Object.keys(r.periodicTasks).length > 0) {
        lines.push(...formatPeriodicTasksReport(groups, r.periodicTasks, r.fechaIso.slice(0, 10)));
      }
    }
  }

  lines.push("", "TEMPERATURAS ACTUALES EN PANTALLA:");
  for (const cam of activeCameras) {
    const raw = currentTemps[cam.id]?.trim() ?? "";
    const status = evaluateTemperature(raw, cam.min, cam.max);
    const badge = status === "ok" ? "OK" : status === "fuera" ? "FUERA" : "PENDIENTE";
    const lectura = raw ? `${raw}°C` : "--";
    lines.push(`- ${cam.name} (${cam.min} a ${cam.max}°C): ${lectura} [${badge}]`);
  }

  if (fryers.length && (!hotelOps || hotelOps.showFryers)) {
    lines.push("", `FREIDORAS - REGISTRO DIARIO ${dateKey}:`, ...formatFryerReport(fryers, fryerLimit, dateKey, kitchenConfig));
  }
  lines.push("", "BOTES DE ESPECIAS, SAL, AZÚCAR Y OTROS - CAMBIO PERIÓDICO:", ...formatJarsReport(jars, dateKey));
  if (!hotelOps || hotelOps.showShowCooking) {
    const intervalLabel = hotelOps?.showCookingIntervalDays ?? SHOW_COOKING_CLEANING_DAYS;
    lines.push("", `PROGRAMACIÓN CADA ${intervalLabel} DÍAS - SHOW COOKING:`, ...formatShowCookingReport(showCookingCleaning, dateKey));
  }
  if (quality) lines.push("", "CALIDAD ACTUAL EN PANTALLA:", ...formatQualityReport(quality, activeCameras, kitchenConfig));
  if (buffetOpening) lines.push("", "APERTURA ACTUAL EN PANTALLA:", ...formatBuffetOpeningReport(buffetOpening, kitchenConfig));
  if (periodicTasks) {
    lines.push("", "TAREAS PERIÓDICAS (SEMANAL, QUINCENAL Y MENSUAL):", ...formatPeriodicTasksReport(groups, periodicTasks, dateKey));
  }
  return lines.join("\n");
}

export function formatFryerReport(
  fryers: FryerRecord[],
  limit: string,
  dateKey: string,
  config?: KitchenConfig,
): string[] {
  const warningPolars = config?.hotelOps?.fryerWarningPolars ?? 14;
  const oilChangeDays = config?.hotelOps?.fryerOilChangeDays;
  return fryers.map((f) => `- ${f.name} | Filtrado diario: ${f.filtered ? "Realizado" : "Pendiente"} | Componentes polares: ${f.polars ? `${f.polars}%` : "Pendiente"} | Aviso desde: ${warningPolars}% | Límite: ${limit || String(config?.hotelOps?.fryerDefaultLimitPolars ?? 20)}% | Último cambio: ${f.lastChange || "Sin registrar"} | Próximo cambio previsto: ${f.nextChange || "Sin programar"} | ${getFryerStatus(f, limit, dateKey, { oilChangeDays, warningPolars })}`);
}

export function getLocalDateKey(date = new Date()): string {
  return formatDateKeyLocal(date);
}

export function createEmptyDraft(dateKey: string): DailyDraft {
  return { dateKey, checksVersion: 3, temps: {}, checks: {}, accion: "", quien: "", fotoNombre: "", fotoDataUrl: "", fryers: [createFryer("f1", "Freidora 1")], fryerLimit: "20", jars: createEmptyJars(), quality: createEmptyQuality(), showCookingCleaning: createEmptyShowCookingCleaning(), buffetOpening: createEmptyBuffetOpening(), ordersDone: {}, periodicTasks: createEmptyPeriodicTasks(), manualReminders: [], dismissedSuggestions: [], kitchenConfig: createDefaultKitchenConfig(), suppliersState: createDefaultSuppliersState() };
}
/** Controles de temperatura, limpieza y FIFO sin rellenar para el turno que se firma. */
export function getPendingControls(
  shift: ShiftId,
  temps: Record<string, string>,
  checks: Record<string, boolean>,
  periodicTasks?: PeriodicTasksMap,
  dateKey?: string,
  customGroups?: ChecklistGroup[],
  customCameras?: ReadonlyArray<CameraSpec>,
): string[] {
  const groups = customGroups ?? CHECKLIST_GROUPS;
  const activeCameras = customCameras ?? CAMARAS;
  const pending: string[] = [];
  if (shift === "manana") {
    for (const cam of activeCameras) {
      if (evaluateTemperature(temps[cam.id] ?? "", cam.min, cam.max) === "pendiente") pending.push(`Temperatura: ${cam.name}`);
    }
  }
  const useCadence = periodicTasks !== undefined && Boolean(dateKey);
  for (const group of groups.filter((g) => g.shift === shift)) {
    // When cadence mode is active, weekly/fortnightly/monthly tasks never block daily shift sign-offs.
    if (useCadence && isPeriodicGroupId(group.id)) {
      continue;
    }
    group.items.forEach((item, idx) => {
      if (!checks[getGroupItemKey(group, idx)]) pending.push(item);
    });
  }
  return pending;
}

/** Controles de personal y EPIs sin marcar. */
export function getPendingPersonalControls(
  checks: Record<string, boolean>,
  customGroups?: ChecklistGroup[],
): string[] {
  const groups = customGroups ?? CHECKLIST_GROUPS;
  const pending: string[] = [];
  for (const group of groups.filter((g) => g.shift === "personal")) {
    group.items.forEach((item, idx) => {
      if (!checks[getGroupItemKey(group, idx)]) pending.push(item);
    });
  }
  return pending;
}

export interface AdminShiftSummary {
  shift: ShiftId;
  label: string;
  pending: string[];
  signedBy: string;
  signedAccount: string;
  signedAt: string;
}

export interface AdminPendingWorkSummary {
  shifts: AdminShiftSummary[];
  qualityCompleted: number;
  qualityTotal: number;
  qualityPendingCount: number;
  personalPending: string[];
  ordersCompleted: number;
  ordersTotal: number;
  ordersPendingCount: number;
  periodicOverdueCount: number;
  periodicDueCount: number;
}

export function buildAdminPendingSummary(
  draft: DailyDraft,
  todayShiftRecords: Partial<Record<ShiftId, SavedShiftRecord>>,
  ordersSummary: { completed: number; total: number },
  customGroups?: ChecklistGroup[],
  customCameras?: ReadonlyArray<CameraSpec>,
): AdminPendingWorkSummary {
  const groups = customGroups ?? CHECKLIST_GROUPS;
  const activeCameras = customCameras ?? CAMARAS;
  const shifts: AdminShiftSummary[] = (["manana", "tarde", "cierre"] as const).map((shift) => {
    const record = todayShiftRecords[shift];
    return {
      shift,
      label: SHIFT_LABELS[shift],
      pending: getPendingControls(shift, draft.temps, draft.checks, draft.periodicTasks, draft.dateKey, groups, activeCameras),
      signedBy: record?.quien ?? "",
      signedAccount: record?.cuenta ?? "",
      signedAt: record?.fecha ?? "",
    };
  });
  const quality = calculateQualityProgress(draft.quality, activeCameras);
  const opening = calculateBuffetOpeningProgress(draft.buffetOpening);
  const qualityCompleted = quality.completed + opening.completed;
  const qualityTotal = quality.total + opening.total;
  const personalPending = getPendingPersonalControls(draft.checks, groups);
  const evaluatedPeriodic = evaluatePeriodicTasks(groups, draft.periodicTasks, draft.dateKey);
  const periodicOverdueCount = evaluatedPeriodic.filter((e) => e.status === "overdue").length;
  const periodicDueCount = evaluatedPeriodic.filter((e) => e.status === "due").length;
  return {
    shifts,
    qualityCompleted,
    qualityTotal,
    qualityPendingCount: qualityTotal - qualityCompleted,
    personalPending,
    ordersCompleted: ordersSummary.completed,
    ordersTotal: ordersSummary.total,
    ordersPendingCount: Math.max(0, ordersSummary.total - ordersSummary.completed),
    periodicOverdueCount,
    periodicDueCount,
  };
}
/** Textos de control que aparecen más de una vez en la aplicación. */
export function findDuplicateChecklistItems(): string[] {
  const seen = new Set<string>();
  const dups: string[] = [];
  for (const g of CHECKLIST_GROUPS) {
    if (g.id.startsWith("checkComedorPersonal_")) continue; // mismo control a propósito en cada turno
    for (const item of g.items) {
      const k = item.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
      if (seen.has(k)) dups.push(item);
      seen.add(k);
    }
  }
  return dups;
}
