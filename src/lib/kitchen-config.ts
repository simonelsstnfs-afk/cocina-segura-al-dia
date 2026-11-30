import { isPeriodicGroupId, PERIODIC_GROUP_META, type PeriodicGroupId } from "./periodic-tasks";

export type ConfigShiftId = "manana" | "tarde" | "cierre";
export type ConfigGroupShift = ConfigShiftId | "personal";
export type ConfigTimelineBlockId =
  | "apertura"
  | "servicio_mediodia"
  | "tarde_revision"
  | "cierre_noche";
export type TaskCadenceKind = "diaria" | "semanal" | "quincenal" | "mensual";
export type CustomReminderAnchor =
  | "fixed"
  | "taskTime"
  | "groupTime"
  | "desayunoOpen"
  | "poolBarOpen"
  | "lunchOpen"
  | "dinnerOpen"
  | "block_apertura"
  | "block_servicio_mediodia"
  | "block_tarde_revision"
  | "block_cierre_noche";
export type ConfigAlertPriority = "critical" | "warning" | "info";
export type ConfigAlertTarget =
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

export interface CustomChecklistGroupDefinition {
  id: string;
  title: string;
  shift: ConfigGroupShift;
  blockIds: ConfigTimelineBlockId[];
  scheduledTime?: string | undefined;
}

export interface CustomTaskDefinition {
  id: string;
  title: string;
  cadence: TaskCadenceKind;
  intervalDays?: number | undefined;
  groupId: string;
  shift: ConfigGroupShift;
  scheduledTime?: string | undefined;
}

export interface BuiltInTaskOverride {
  title?: string | undefined;
  targetGroupId?: string | undefined;
  intervalDays?: number | undefined;
  scheduledTime?: string | undefined;
}

export interface GroupOverride {
  title?: string | undefined;
  shift?: ConfigGroupShift | undefined;
  blockIds?: ConfigTimelineBlockId[] | undefined;
  scheduledTime?: string | undefined;
}

export interface BlockScheduleOverride {
  startTime: string;
  endTime: string;
  enabled?: boolean | undefined;
  label?: string | undefined;
}

export interface EffectiveBlockSchedule {
  startTime: string;
  endTime: string;
  enabled: boolean;
  label: string;
}

export interface ServiceTimeConfig {
  desayunoOpen: string;
  breakfastMachinesDeadline: string;
  poolBarOpen: string;
  lunchOpen: string;
  dinnerVeranoOpen: string;
  dinnerInviernoOpen: string;
}

export type ServiceScheduleId =
  | "desayuno"
  | "poolBar"
  | "almuerzo"
  | "cena"
  | "staffBreakfast"
  | "staffLunch"
  | "staffDinner";

export interface ServiceScheduleEntry {
  openTime: string;
  closeTime: string;
  winterOpenTime?: string | undefined;
  winterCloseTime?: string | undefined;
}

export type ServiceSchedulesConfig = Record<ServiceScheduleId, ServiceScheduleEntry>;

export interface AlertSettingsConfig {
  servicePreOpeningEnabled: boolean;
  servicePreOpeningLeadMinutes: number;
  breakfastMachinesEnabled: boolean;
  breakfastMachinesLeadMinutes: number;
}

export type CustomAlertServiceId = "manana" | "tarde" | "noche" | "poolBar";

export interface CustomAlertRule {
  id: string;
  enabled: boolean;
  title: string;
  detail: string;
  anchor: CustomReminderAnchor;
  fixedTime: string;
  offsetMinutes: number;
  windowDurationMinutes: number;
  targetArea: ConfigAlertTarget;
  priority: ConfigAlertPriority;
  weekdays: number[];
  taskKey?: string | undefined;
  taskTitle?: string | undefined;
  groupId?: string | undefined;
  groupTitle?: string | undefined;
  serviceId?: CustomAlertServiceId | undefined;
}

export interface CameraOverride {
  name?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
}

export interface CustomCameraDefinition {
  id: string;
  name: string;
  min: number;
  max: number;
}

export interface ResolvableCameraSpec {
  id: string;
  name: string;
  min: number;
  max: number;
}

export type ConfigQualityServiceId = "manana" | "tarde" | "noche";

export interface QualityServiceConfig {
  id: ConfigQualityServiceId;
  enabled: boolean;
  label: string;
  blockId: ConfigTimelineBlockId | "none";
  includeColdTemp: boolean;
  includeHotTemp: boolean;
  includeBuffetOpening: boolean;
  includeStaffDiningOpening: boolean;
}

export interface QualityCheckConfigItem {
  id: string;
  label: string;
  enabled: boolean;
  isBuiltIn?: boolean | undefined;
}

export interface HotelOperationsConfig {
  showPoolBar: boolean;
  showStaffDining: boolean;
  showFryers: boolean;
  showShowCooking: boolean;
  fryerOilChangeDays: number[];
  fryerWarningPolars: number;
  fryerDefaultLimitPolars: number;
  fryerBlockIds: ConfigTimelineBlockId[];
  showCookingIntervalDays: number;
  qualityServices: Record<ConfigQualityServiceId, QualityServiceConfig>;
  qualityChecks: QualityCheckConfigItem[];
}

export interface KitchenConfig {
  version: 1;
  hiddenTaskKeys: string[];
  taskOverrides: Record<string, BuiltInTaskOverride>;
  customTasks: CustomTaskDefinition[];
  customGroups: CustomChecklistGroupDefinition[];
  groupOverrides: Record<string, GroupOverride>;
  blockSchedules: Partial<Record<ConfigTimelineBlockId, BlockScheduleOverride>>;
  seasonalEnabled: boolean;
  serviceTimes: ServiceTimeConfig;
  serviceSchedules: ServiceSchedulesConfig;
  alertSettings: AlertSettingsConfig;
  customAlertRules: CustomAlertRule[];
  hiddenCameraIds: string[];
  cameraOverrides: Record<string, CameraOverride>;
  customCameras: CustomCameraDefinition[];
  hotelOps: HotelOperationsConfig;
}

export const CAMERA_RANGE_PRESETS: Array<{ label: string; min: number; max: number }> = [
  { label: "Nevera (0 a 4°C)", min: 0, max: 4 },
  { label: "Congelador (-30 a -18°C)", min: -30, max: -18 },
  { label: "Cuarto Frío (0 a 15°C)", min: 0, max: 15 },
  { label: "Caliente (65 a 90°C)", min: 65, max: 90 },
];

export const DEFAULT_SERVICE_TIMES: ServiceTimeConfig = {
  desayunoOpen: "07:30",
  breakfastMachinesDeadline: "11:30",
  poolBarOpen: "10:30",
  lunchOpen: "13:00",
  dinnerVeranoOpen: "19:00",
  dinnerInviernoOpen: "18:30",
};

export const DEFAULT_SERVICE_SCHEDULES: ServiceSchedulesConfig = {
  desayuno: { openTime: "07:30", closeTime: "10:30" },
  poolBar: { openTime: "10:30", closeTime: "18:30" },
  almuerzo: { openTime: "13:00", closeTime: "15:30", winterOpenTime: "13:00", winterCloseTime: "15:00" },
  cena: { openTime: "19:00", closeTime: "22:00", winterOpenTime: "18:30", winterCloseTime: "21:30" },
  staffBreakfast: { openTime: "06:45", closeTime: "09:00" },
  staffLunch: { openTime: "11:30", closeTime: "15:00" },
  staffDinner: { openTime: "17:45", closeTime: "20:00" },
};

export const DEFAULT_ALERT_SETTINGS: AlertSettingsConfig = {
  servicePreOpeningEnabled: true,
  servicePreOpeningLeadMinutes: 45,
  breakfastMachinesEnabled: true,
  breakfastMachinesLeadMinutes: 90,
};

export const DEFAULT_BLOCK_SCHEDULES: Record<ConfigTimelineBlockId, BlockScheduleOverride> = {
  apertura: { startTime: "06:00", endTime: "12:00", enabled: true },
  servicio_mediodia: { startTime: "12:00", endTime: "16:00", enabled: true },
  tarde_revision: { startTime: "16:00", endTime: "20:00", enabled: true },
  cierre_noche: { startTime: "20:00", endTime: "06:00", enabled: true },
};

export const HOTEL_3_SHIFTS_PRESET_SCHEDULES: Record<ConfigTimelineBlockId, BlockScheduleOverride> = {
  apertura: { startTime: "03:00", endTime: "11:00", enabled: true, label: "Mañana" },
  servicio_mediodia: { startTime: "08:00", endTime: "16:00", enabled: true, label: "Mediodía" },
  tarde_revision: { startTime: "14:00", endTime: "22:00", enabled: true, label: "Tarde" },
  cierre_noche: { startTime: "22:00", endTime: "03:00", enabled: false, label: "Cierre" },
};

export const TIMELINE_BLOCK_IDS: ConfigTimelineBlockId[] = [
  "apertura",
  "servicio_mediodia",
  "tarde_revision",
  "cierre_noche",
];

export const TIMELINE_BLOCK_SHORT_LABELS: Record<ConfigTimelineBlockId, string> = {
  apertura: "Mañana",
  servicio_mediodia: "Mediodía",
  tarde_revision: "Tarde",
  cierre_noche: "Cierre",
};

export const TIMELINE_BLOCK_LABELS: Record<ConfigTimelineBlockId, string> = {
  apertura: "Mañana (Apertura)",
  servicio_mediodia: "Mediodía (Servicio)",
  tarde_revision: "Tarde (Revisión)",
  cierre_noche: "Cierre y Noche",
};

export const ANCHOR_LABELS: Record<CustomReminderAnchor, string> = {
  fixed: "Hora fija del día",
  taskTime: "Hora de la tarea",
  groupTime: "Hora del bloque",
  desayunoOpen: "Apertura de Desayuno",
  poolBarOpen: "Apertura Bar Piscina",
  lunchOpen: "Apertura Almuerzo",
  dinnerOpen: "Apertura Cena",
  block_apertura: "Inicio franja Mañana",
  block_servicio_mediodia: "Inicio franja Mediodía",
  block_tarde_revision: "Inicio franja Tarde",
  block_cierre_noche: "Inicio franja Cierre / Noche",
};

export const ALERT_TARGET_LABELS: Record<ConfigAlertTarget, string> = {
  calidad: "Calidad y Bufets",
  manana: "Mañana",
  mediodia: "Mediodía",
  tarde: "Tarde",
  cierre: "Cierre",
  freidoras: "Freidoras",
  periodicas: "Periódicas",
  personal: "Personal y EPIs",
  proveedores: "Proveedores",
  control: "Control y Firmas",
  incident: "Incidencia",
};

/** Derives the legacy sign-off shift (`ConfigGroupShift`) from assigned timeline block IDs. */
export function deriveGroupShiftFromBlockIds(
  blockIds: ReadonlyArray<ConfigTimelineBlockId>,
  fallback: ConfigGroupShift = "manana",
): ConfigGroupShift {
  const first = blockIds[0];
  if (!first) return fallback;
  if (first === "apertura") return "manana";
  if (first === "servicio_mediodia" || first === "tarde_revision") return "tarde";
  return "cierre";
}

export const DEFAULT_QUALITY_SERVICES: Record<ConfigQualityServiceId, QualityServiceConfig> = {
  manana: {
    id: "manana",
    enabled: true,
    label: "Bufet Desayuno",
    blockId: "apertura",
    includeColdTemp: true,
    includeHotTemp: true,
    includeBuffetOpening: true,
    includeStaffDiningOpening: true,
  },
  tarde: {
    id: "tarde",
    enabled: true,
    label: "Bufet Almuerzo",
    blockId: "servicio_mediodia",
    includeColdTemp: true,
    includeHotTemp: true,
    includeBuffetOpening: true,
    includeStaffDiningOpening: true,
  },
  noche: {
    id: "noche",
    enabled: true,
    label: "Bufet Cena",
    blockId: "tarde_revision",
    includeColdTemp: true,
    includeHotTemp: true,
    includeBuffetOpening: true,
    includeStaffDiningOpening: true,
  },
};

export const DEFAULT_QUALITY_CHECK_ITEMS: QualityCheckConfigItem[] = [
  {
    id: "customerFood",
    label: "Calidad de la comida elaborada para el bufet de clientes",
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: "staffFood",
    label: "Calidad de la comida del personal",
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: "buffetSetup",
    label: "Preparación y organización del montaje del bufet de clientes",
    enabled: true,
    isBuiltIn: true,
  },
];

export function createDefaultHotelOps(): HotelOperationsConfig {
  return {
    showPoolBar: true,
    showStaffDining: true,
    showFryers: true,
    showShowCooking: true,
    fryerOilChangeDays: [4, 0],
    fryerWarningPolars: 14,
    fryerDefaultLimitPolars: 20,
    fryerBlockIds: ["servicio_mediodia", "tarde_revision"],
    showCookingIntervalDays: 15,
    qualityServices: {
      manana: { ...DEFAULT_QUALITY_SERVICES.manana },
      tarde: { ...DEFAULT_QUALITY_SERVICES.tarde },
      noche: { ...DEFAULT_QUALITY_SERVICES.noche },
    },
    qualityChecks: DEFAULT_QUALITY_CHECK_ITEMS.map((item) => ({ ...item })),
  };
}

export function createDefaultServiceSchedules(): ServiceSchedulesConfig {
  return {
    desayuno: { ...DEFAULT_SERVICE_SCHEDULES.desayuno },
    poolBar: { ...DEFAULT_SERVICE_SCHEDULES.poolBar },
    almuerzo: { ...DEFAULT_SERVICE_SCHEDULES.almuerzo },
    cena: { ...DEFAULT_SERVICE_SCHEDULES.cena },
    staffBreakfast: { ...DEFAULT_SERVICE_SCHEDULES.staffBreakfast },
    staffLunch: { ...DEFAULT_SERVICE_SCHEDULES.staffLunch },
    staffDinner: { ...DEFAULT_SERVICE_SCHEDULES.staffDinner },
  };
}

export function createDefaultAlertSettings(): AlertSettingsConfig {
  return { ...DEFAULT_ALERT_SETTINGS };
}

export function createDefaultKitchenConfig(): KitchenConfig {
  return {
    version: 1,
    hiddenTaskKeys: [],
    taskOverrides: {},
    customTasks: [],
    customGroups: [],
    groupOverrides: {},
    blockSchedules: {},
    seasonalEnabled: true,
    serviceTimes: { ...DEFAULT_SERVICE_TIMES },
    serviceSchedules: createDefaultServiceSchedules(),
    alertSettings: createDefaultAlertSettings(),
    customAlertRules: [],
    hiddenCameraIds: [],
    cameraOverrides: {},
    customCameras: [],
    hotelOps: createDefaultHotelOps(),
  };
}

/** Parses `"HH:MM"` into minutes from midnight (`0..1439`), returning null if malformed. */
export function parseHHMMToMinutes(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const match = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Formats minutes from midnight (wrapped modulo 1440) as `"HH:MM"`. */
export function formatMinutesAsHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/** Formats an exclusive `[startTime, endTime)` schedule into an inclusive label like `"06:00 – 11:59"`. */
export function formatBlockTimeWindow(startTime: string, endTime: string): string {
  const startMin = parseHHMMToMinutes(startTime);
  const endMin = parseHHMMToMinutes(endTime);
  if (startMin === null || endMin === null) return `${startTime} – ${endTime}`;
  const inclusiveEnd = formatMinutesAsHHMM(endMin - 1);
  return `${formatMinutesAsHHMM(startMin)} – ${inclusiveEnd}`;
}

function isValidGroupShift(value: unknown): value is ConfigGroupShift {
  return value === "manana" || value === "tarde" || value === "cierre" || value === "personal";
}

function isValidTimelineBlockId(value: unknown): value is ConfigTimelineBlockId {
  return (
    value === "apertura" ||
    value === "servicio_mediodia" ||
    value === "tarde_revision" ||
    value === "cierre_noche"
  );
}

function isValidCadence(value: unknown): value is TaskCadenceKind {
  return value === "diaria" || value === "semanal" || value === "quincenal" || value === "mensual";
}

function isValidAnchor(value: unknown): value is CustomReminderAnchor {
  return typeof value === "string" && value in ANCHOR_LABELS;
}

function isValidTarget(value: unknown): value is ConfigAlertTarget {
  return typeof value === "string" && value in ALERT_TARGET_LABELS;
}

function isValidPriority(value: unknown): value is ConfigAlertPriority {
  return value === "critical" || value === "warning" || value === "info";
}

function sanitizeTimeOrDefault(raw: unknown, fallback: string): string {
  return parseHHMMToMinutes(raw) !== null ? String(raw).trim() : fallback;
}

function sanitizeOptionalTime(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return parseHHMMToMinutes(trimmed) !== null ? trimmed : undefined;
}

export function getTaskScheduledTime(taskKey: string, config?: KitchenConfig): string | undefined {
  if (!config || !taskKey) return undefined;
  if (taskKey.startsWith("custom:")) {
    return sanitizeOptionalTime(config.customTasks.find((t) => t.id === taskKey)?.scheduledTime);
  }
  return sanitizeOptionalTime(config.taskOverrides[taskKey]?.scheduledTime);
}

const DEFAULT_CUSTOM_GROUP_BLOCKS: Record<ConfigGroupShift, ConfigTimelineBlockId[]> = {
  manana: ["apertura"],
  tarde: ["servicio_mediodia", "tarde_revision"],
  cierre: ["cierre_noche"],
  personal: [],
};

function sanitizeIntervalDays(raw: unknown): number | undefined {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= 365) return num;
  return undefined;
}

function sanitizeCameraTempBound(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const num = typeof raw === "string" ? Number(raw.trim().replace(",", ".")) : Number(raw);
  if (!Number.isFinite(num) || num < -60 || num > 150) return undefined;
  return Math.round(num * 10) / 10;
}

export function cadenceToPeriodicGroupId(cadence: Exclude<TaskCadenceKind, "diaria">): PeriodicGroupId {
  if (cadence === "semanal") return "checkSemanal";
  if (cadence === "quincenal") return "checkQuincenal";
  return "checkMensual";
}

const WEEKDAY_NAMES_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export function formatOilChangeDaysLabel(days: ReadonlyArray<number>): string {
  const valid = Array.from(
    new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  );
  if (valid.length === 0) return "sin día fijo";
  const names = valid.map((d) => WEEKDAY_NAMES_ES[d] ?? String(d));
  if (names.length === 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

export function normalizeHotelOps(raw: unknown): HotelOperationsConfig {
  const fallback = createDefaultHotelOps();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fallback;
  const row = raw as Record<string, unknown>;

  const fryerOilChangeDays = Array.isArray(row["fryerOilChangeDays"])
    ? Array.from(
        new Set(
          row["fryerOilChangeDays"].filter(
            (d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6,
          ),
        ),
      )
    : fallback.fryerOilChangeDays;

  const rawLimit = Number(row["fryerDefaultLimitPolars"]);
  const fryerDefaultLimitPolars =
    Number.isFinite(rawLimit) && rawLimit >= 2 && rawLimit <= 99
      ? Math.round(rawLimit)
      : fallback.fryerDefaultLimitPolars;

  const rawWarning = Number(row["fryerWarningPolars"]);
  const fryerWarningPolars =
    Number.isFinite(rawWarning) && rawWarning >= 1 && rawWarning < fryerDefaultLimitPolars
      ? Math.round(rawWarning)
      : Math.min(fallback.fryerWarningPolars, fryerDefaultLimitPolars - 1);

  const fryerBlockIds = Array.isArray(row["fryerBlockIds"])
    ? Array.from(
        new Set(
          row["fryerBlockIds"].filter((b): b is ConfigTimelineBlockId => isValidTimelineBlockId(b)),
        ),
      )
    : fallback.fryerBlockIds;

  const rawInterval = Number(row["showCookingIntervalDays"]);
  const showCookingIntervalDays =
    Number.isInteger(rawInterval) && rawInterval >= 1 && rawInterval <= 365
      ? rawInterval
      : fallback.showCookingIntervalDays;

  const rawServices =
    row["qualityServices"] &&
    typeof row["qualityServices"] === "object" &&
    !Array.isArray(row["qualityServices"])
      ? (row["qualityServices"] as Record<string, unknown>)
      : {};

  const normalizeService = (id: ConfigQualityServiceId): QualityServiceConfig => {
    const def = DEFAULT_QUALITY_SERVICES[id];
    const entry = rawServices[id];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return { ...def };
    const item = entry as Record<string, unknown>;
    const blockVal = item["blockId"];
    const blockId: ConfigTimelineBlockId | "none" =
      blockVal === "none" || isValidTimelineBlockId(blockVal) ? blockVal : def.blockId;
    return {
      id,
      enabled: typeof item["enabled"] === "boolean" ? item["enabled"] : def.enabled,
      label: typeof item["label"] === "string" && item["label"].trim() ? item["label"].trim() : def.label,
      blockId,
      includeColdTemp:
        typeof item["includeColdTemp"] === "boolean" ? item["includeColdTemp"] : def.includeColdTemp,
      includeHotTemp:
        typeof item["includeHotTemp"] === "boolean" ? item["includeHotTemp"] : def.includeHotTemp,
      includeBuffetOpening:
        typeof item["includeBuffetOpening"] === "boolean"
          ? item["includeBuffetOpening"]
          : def.includeBuffetOpening,
      includeStaffDiningOpening:
        typeof item["includeStaffDiningOpening"] === "boolean"
          ? item["includeStaffDiningOpening"]
          : def.includeStaffDiningOpening,
    };
  };

  const builtInIds = new Set(DEFAULT_QUALITY_CHECK_ITEMS.map((c) => c.id));
  const seenCheckIds = new Set<string>();
  const parsedChecks: QualityCheckConfigItem[] = [];

  if (Array.isArray(row["qualityChecks"])) {
    for (const entry of row["qualityChecks"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const rawId = typeof item["id"] === "string" ? item["id"].trim() : "";
      const label = typeof item["label"] === "string" ? item["label"].trim() : "";
      if (!rawId || !label || seenCheckIds.has(rawId)) continue;
      seenCheckIds.add(rawId);
      parsedChecks.push({
        id: rawId,
        label,
        enabled: typeof item["enabled"] === "boolean" ? item["enabled"] : true,
        isBuiltIn: builtInIds.has(rawId),
      });
    }
  }

  for (const defCheck of DEFAULT_QUALITY_CHECK_ITEMS) {
    if (!seenCheckIds.has(defCheck.id)) {
      parsedChecks.push({ ...defCheck });
    }
  }

  return {
    showPoolBar: typeof row["showPoolBar"] === "boolean" ? row["showPoolBar"] : fallback.showPoolBar,
    showStaffDining:
      typeof row["showStaffDining"] === "boolean" ? row["showStaffDining"] : fallback.showStaffDining,
    showFryers: typeof row["showFryers"] === "boolean" ? row["showFryers"] : fallback.showFryers,
    showShowCooking:
      typeof row["showShowCooking"] === "boolean" ? row["showShowCooking"] : fallback.showShowCooking,
    fryerOilChangeDays,
    fryerWarningPolars,
    fryerDefaultLimitPolars,
    fryerBlockIds,
    showCookingIntervalDays,
    qualityServices: {
      manana: normalizeService("manana"),
      tarde: normalizeService("tarde"),
      noche: normalizeService("noche"),
    },
    qualityChecks: parsedChecks,
  };
}

export function getQualityServiceForBlock(
  blockId: ConfigTimelineBlockId,
  config?: KitchenConfig,
): QualityServiceConfig | null {
  const services = config?.hotelOps?.qualityServices ?? DEFAULT_QUALITY_SERVICES;
  const order: ConfigQualityServiceId[] = ["manana", "tarde", "noche"];
  for (const id of order) {
    const svc = services[id];
    if (svc && svc.enabled && svc.blockId === blockId) {
      return svc;
    }
  }
  return null;
}

export function getActiveQualityChecks(config?: KitchenConfig): QualityCheckConfigItem[] {
  const checks = config?.hotelOps?.qualityChecks ?? DEFAULT_QUALITY_CHECK_ITEMS;
  return checks.filter((item) => item.enabled);
}

/** Normalizes persisted kitchen customization settings, discarding malformed entries. */
export function normalizeKitchenConfig(raw: unknown): KitchenConfig {
  const fallback = createDefaultKitchenConfig();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fallback;
  const row = raw as Record<string, unknown>;

  const hiddenSet = new Set<string>();
  const hiddenTaskKeys: string[] = [];
  if (Array.isArray(row["hiddenTaskKeys"])) {
    for (const key of row["hiddenTaskKeys"]) {
      if (typeof key !== "string") continue;
      const clean = key.trim();
      if (!clean || hiddenSet.has(clean)) continue;
      hiddenSet.add(clean);
      hiddenTaskKeys.push(clean);
    }
  }

  const taskOverrides: Record<string, BuiltInTaskOverride> = {};
  if (row["taskOverrides"] && typeof row["taskOverrides"] === "object" && !Array.isArray(row["taskOverrides"])) {
    for (const [key, val] of Object.entries(row["taskOverrides"] as Record<string, unknown>)) {
      if (!key.trim() || !val || typeof val !== "object" || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      const override: BuiltInTaskOverride = {};
      if (typeof item["title"] === "string" && item["title"].trim()) {
        override.title = item["title"].trim();
      }
      if (typeof item["targetGroupId"] === "string" && item["targetGroupId"].trim()) {
        override.targetGroupId = item["targetGroupId"].trim();
      }
      const interval = sanitizeIntervalDays(item["intervalDays"]);
      if (interval !== undefined) override.intervalDays = interval;
      const scheduledTime = sanitizeOptionalTime(item["scheduledTime"]);
      if (scheduledTime !== undefined) override.scheduledTime = scheduledTime;
      if (
        override.title !== undefined ||
        override.targetGroupId !== undefined ||
        override.intervalDays !== undefined ||
        override.scheduledTime !== undefined
      ) {
        taskOverrides[key] = override;
      }
    }
  }

  const customTasks: CustomTaskDefinition[] = [];
  const seenCustomIds = new Set<string>();
  if (Array.isArray(row["customTasks"])) {
    for (const entry of row["customTasks"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const rawId = typeof item["id"] === "string" ? item["id"].trim() : "";
      const id = rawId.startsWith("custom:") ? rawId : rawId ? `custom:${rawId}` : "";
      const title = typeof item["title"] === "string" ? item["title"].trim() : "";
      if (!id || !title || seenCustomIds.has(id)) continue;
      seenCustomIds.add(id);
      const cadence: TaskCadenceKind = isValidCadence(item["cadence"]) ? item["cadence"] : "diaria";
      const shift: ConfigGroupShift = isValidGroupShift(item["shift"])
        ? item["shift"]
        : cadence === "diaria"
          ? "manana"
          : "tarde";
      const rawGroupId = typeof item["groupId"] === "string" ? item["groupId"].trim() : "";
      const groupId =
        cadence !== "diaria"
          ? cadenceToPeriodicGroupId(cadence)
          : rawGroupId || `check${shift.charAt(0).toUpperCase()}${shift.slice(1)}`;
      const intervalDays = sanitizeIntervalDays(item["intervalDays"]);
      const scheduledTime = sanitizeOptionalTime(item["scheduledTime"]);
      const task: CustomTaskDefinition = { id, title, cadence, groupId, shift };
      if (intervalDays !== undefined) task.intervalDays = intervalDays;
      if (scheduledTime !== undefined) task.scheduledTime = scheduledTime;
      customTasks.push(task);
    }
  }

  const customGroups: CustomChecklistGroupDefinition[] = [];
  const seenCustomGroupIds = new Set<string>();
  if (Array.isArray(row["customGroups"])) {
    for (const entry of row["customGroups"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const rawId = typeof item["id"] === "string" ? item["id"].trim() : "";
      const id = rawId.startsWith("custom_grp:") ? rawId : rawId ? `custom_grp:${rawId}` : "";
      const title = typeof item["title"] === "string" ? item["title"].trim() : "";
      if (!id || !title || seenCustomGroupIds.has(id)) continue;
      seenCustomGroupIds.add(id);
      const shift: ConfigGroupShift = isValidGroupShift(item["shift"]) ? item["shift"] : "manana";
      const blockIds = Array.isArray(item["blockIds"])
        ? Array.from(
            new Set(item["blockIds"].filter((b): b is ConfigTimelineBlockId => isValidTimelineBlockId(b))),
          )
        : DEFAULT_CUSTOM_GROUP_BLOCKS[shift];
      const scheduledTime = sanitizeOptionalTime(item["scheduledTime"]);
      const customGroup: CustomChecklistGroupDefinition = { id, title, shift, blockIds };
      if (scheduledTime !== undefined) customGroup.scheduledTime = scheduledTime;
      customGroups.push(customGroup);
    }
  }

  const groupOverrides: Record<string, GroupOverride> = {};
  if (row["groupOverrides"] && typeof row["groupOverrides"] === "object" && !Array.isArray(row["groupOverrides"])) {
    for (const [groupId, val] of Object.entries(row["groupOverrides"] as Record<string, unknown>)) {
      if (!groupId.trim() || !val || typeof val !== "object" || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      const override: GroupOverride = {};
      if (typeof item["title"] === "string" && item["title"].trim()) {
        override.title = item["title"].trim();
      }
      if (isValidGroupShift(item["shift"])) {
        override.shift = item["shift"];
      }
      if (Array.isArray(item["blockIds"])) {
        const blocks = Array.from(
          new Set(item["blockIds"].filter((b): b is ConfigTimelineBlockId => isValidTimelineBlockId(b))),
        );
        override.blockIds = blocks;
      }
      const scheduledTime = sanitizeOptionalTime(item["scheduledTime"]);
      if (scheduledTime !== undefined) override.scheduledTime = scheduledTime;
      if (
        override.title !== undefined ||
        override.shift !== undefined ||
        override.blockIds !== undefined ||
        override.scheduledTime !== undefined
      ) {
        groupOverrides[groupId] = override;
      }
    }
  }

  const blockSchedules: Partial<Record<ConfigTimelineBlockId, BlockScheduleOverride>> = {};
  if (row["blockSchedules"] && typeof row["blockSchedules"] === "object" && !Array.isArray(row["blockSchedules"])) {
    for (const blockId of TIMELINE_BLOCK_IDS) {
      const val = (row["blockSchedules"] as Record<string, unknown>)[blockId];
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      const def = DEFAULT_BLOCK_SCHEDULES[blockId];
      const rawStart = sanitizeTimeOrDefault(item["startTime"], def.startTime);
      const rawEnd = sanitizeTimeOrDefault(item["endTime"], def.endTime);
      const startTime = rawStart === rawEnd ? def.startTime : rawStart;
      const endTime = rawStart === rawEnd ? def.endTime : rawEnd;
      const enabled = item["enabled"] !== false;
      const label =
        typeof item["label"] === "string" && item["label"].trim()
          ? item["label"].trim().slice(0, 32)
          : undefined;
      if (startTime !== def.startTime || endTime !== def.endTime || !enabled || label !== undefined) {
        blockSchedules[blockId] = {
          startTime,
          endTime,
          enabled,
          ...(label !== undefined ? { label } : {}),
        };
      }
    }
    const anyEnabled = TIMELINE_BLOCK_IDS.some(
      (blockId) => blockSchedules[blockId]?.enabled !== false,
    );
    if (!anyEnabled) {
      const prevApertura = blockSchedules.apertura ?? DEFAULT_BLOCK_SCHEDULES.apertura;
      blockSchedules.apertura = { ...prevApertura, enabled: true };
    }
  }

  const seasonalEnabled = typeof row["seasonalEnabled"] === "boolean" ? row["seasonalEnabled"] : true;

  const rawServices =
    row["serviceTimes"] && typeof row["serviceTimes"] === "object" && !Array.isArray(row["serviceTimes"])
      ? (row["serviceTimes"] as Record<string, unknown>)
      : {};
  const rawLegacyServiceTimes: ServiceTimeConfig = {
    desayunoOpen: sanitizeTimeOrDefault(rawServices["desayunoOpen"], DEFAULT_SERVICE_TIMES.desayunoOpen),
    breakfastMachinesDeadline: sanitizeTimeOrDefault(
      rawServices["breakfastMachinesDeadline"],
      DEFAULT_SERVICE_TIMES.breakfastMachinesDeadline,
    ),
    poolBarOpen: sanitizeTimeOrDefault(rawServices["poolBarOpen"], DEFAULT_SERVICE_TIMES.poolBarOpen),
    lunchOpen: sanitizeTimeOrDefault(rawServices["lunchOpen"], DEFAULT_SERVICE_TIMES.lunchOpen),
    dinnerVeranoOpen: sanitizeTimeOrDefault(
      rawServices["dinnerVeranoOpen"],
      DEFAULT_SERVICE_TIMES.dinnerVeranoOpen,
    ),
    dinnerInviernoOpen: sanitizeTimeOrDefault(
      rawServices["dinnerInviernoOpen"],
      DEFAULT_SERVICE_TIMES.dinnerInviernoOpen,
    ),
  };

  const rawSchedules =
    row["serviceSchedules"] && typeof row["serviceSchedules"] === "object" && !Array.isArray(row["serviceSchedules"])
      ? (row["serviceSchedules"] as Record<string, unknown>)
      : {};

  const normalizeScheduleEntry = (
    id: ServiceScheduleId,
    legacyOpenOverride?: string,
    legacyWinterOpenOverride?: string,
  ): ServiceScheduleEntry => {
    const def = DEFAULT_SERVICE_SCHEDULES[id];
    const entry =
      rawSchedules[id] && typeof rawSchedules[id] === "object" && !Array.isArray(rawSchedules[id])
        ? (rawSchedules[id] as Record<string, unknown>)
        : {};
    const parsedOpen = sanitizeOptionalTime(entry["openTime"]);
    const openTime =
      parsedOpen && (parsedOpen !== def.openTime || !legacyOpenOverride)
        ? parsedOpen
        : legacyOpenOverride && legacyOpenOverride !== def.openTime
          ? legacyOpenOverride
          : parsedOpen ?? def.openTime;
    const closeTime = sanitizeTimeOrDefault(entry["closeTime"], def.closeTime);
    const hasWinter = def.winterOpenTime !== undefined || entry["winterOpenTime"] !== undefined || legacyWinterOpenOverride !== undefined;
    if (!hasWinter) {
      return { openTime, closeTime };
    }
    const defWinterOpen = def.winterOpenTime ?? def.openTime;
    const defWinterClose = def.winterCloseTime ?? def.closeTime;
    const parsedWinterOpen = sanitizeOptionalTime(entry["winterOpenTime"]);
    const winterOpenTime =
      parsedWinterOpen && (parsedWinterOpen !== defWinterOpen || !legacyWinterOpenOverride)
        ? parsedWinterOpen
        : legacyWinterOpenOverride && legacyWinterOpenOverride !== defWinterOpen
          ? legacyWinterOpenOverride
          : parsedWinterOpen ?? defWinterOpen;
    const winterCloseTime = sanitizeTimeOrDefault(entry["winterCloseTime"], defWinterClose);
    return { openTime, closeTime, winterOpenTime, winterCloseTime };
  };

  const serviceSchedules: ServiceSchedulesConfig = {
    desayuno: normalizeScheduleEntry("desayuno", rawLegacyServiceTimes.desayunoOpen),
    poolBar: normalizeScheduleEntry("poolBar", rawLegacyServiceTimes.poolBarOpen),
    almuerzo: normalizeScheduleEntry("almuerzo", rawLegacyServiceTimes.lunchOpen),
    cena: normalizeScheduleEntry(
      "cena",
      rawLegacyServiceTimes.dinnerVeranoOpen,
      rawLegacyServiceTimes.dinnerInviernoOpen,
    ),
    staffBreakfast: normalizeScheduleEntry("staffBreakfast"),
    staffLunch: normalizeScheduleEntry("staffLunch"),
    staffDinner: normalizeScheduleEntry("staffDinner"),
  };

  const serviceTimes: ServiceTimeConfig = {
    desayunoOpen: serviceSchedules.desayuno.openTime,
    breakfastMachinesDeadline: rawLegacyServiceTimes.breakfastMachinesDeadline,
    poolBarOpen: serviceSchedules.poolBar.openTime,
    lunchOpen: serviceSchedules.almuerzo.openTime,
    dinnerVeranoOpen: serviceSchedules.cena.openTime,
    dinnerInviernoOpen: serviceSchedules.cena.winterOpenTime ?? serviceSchedules.cena.openTime,
  };

  const rawAlertSettings =
    row["alertSettings"] && typeof row["alertSettings"] === "object" && !Array.isArray(row["alertSettings"])
      ? (row["alertSettings"] as Record<string, unknown>)
      : {};
  const rawPreLead = Number(rawAlertSettings["servicePreOpeningLeadMinutes"]);
  const rawMachinesLead = Number(rawAlertSettings["breakfastMachinesLeadMinutes"]);
  const alertSettings: AlertSettingsConfig = {
    servicePreOpeningEnabled:
      typeof rawAlertSettings["servicePreOpeningEnabled"] === "boolean"
        ? rawAlertSettings["servicePreOpeningEnabled"]
        : DEFAULT_ALERT_SETTINGS.servicePreOpeningEnabled,
    servicePreOpeningLeadMinutes:
      Number.isInteger(rawPreLead) && rawPreLead >= 5 && rawPreLead <= 180
        ? rawPreLead
        : DEFAULT_ALERT_SETTINGS.servicePreOpeningLeadMinutes,
    breakfastMachinesEnabled:
      typeof rawAlertSettings["breakfastMachinesEnabled"] === "boolean"
        ? rawAlertSettings["breakfastMachinesEnabled"]
        : DEFAULT_ALERT_SETTINGS.breakfastMachinesEnabled,
    breakfastMachinesLeadMinutes:
      Number.isInteger(rawMachinesLead) && rawMachinesLead >= 15 && rawMachinesLead <= 240
        ? rawMachinesLead
        : DEFAULT_ALERT_SETTINGS.breakfastMachinesLeadMinutes,
  };

  const isValidAlertServiceId = (val: unknown): val is CustomAlertServiceId =>
    val === "manana" || val === "tarde" || val === "noche" || val === "poolBar";

  const customAlertRules: CustomAlertRule[] = [];
  const seenRuleIds = new Set<string>();
  if (Array.isArray(row["customAlertRules"])) {
    for (const entry of row["customAlertRules"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const id = typeof item["id"] === "string" ? item["id"].trim() : "";
      const title = typeof item["title"] === "string" ? item["title"].trim() : "";
      if (!id || !title || seenRuleIds.has(id)) continue;
      seenRuleIds.add(id);

      const rawOffset = Number(item["offsetMinutes"]);
      const offsetMinutes =
        Number.isFinite(rawOffset) && rawOffset >= -360 && rawOffset <= 360 ? Math.round(rawOffset) : 0;
      const rawDuration = Number(item["windowDurationMinutes"]);
      const windowDurationMinutes =
        Number.isInteger(rawDuration) && rawDuration >= 5 && rawDuration <= 720 ? rawDuration : 60;
      const weekdays = Array.isArray(item["weekdays"])
        ? Array.from(
            new Set(
              item["weekdays"].filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6),
            ),
          )
        : [];

      const taskKey = typeof item["taskKey"] === "string" && item["taskKey"].trim() ? item["taskKey"].trim() : undefined;
      const taskTitle =
        typeof item["taskTitle"] === "string" && item["taskTitle"].trim() ? item["taskTitle"].trim() : undefined;
      const groupId = typeof item["groupId"] === "string" && item["groupId"].trim() ? item["groupId"].trim() : undefined;
      const groupTitle =
        typeof item["groupTitle"] === "string" && item["groupTitle"].trim() ? item["groupTitle"].trim() : undefined;
      const serviceId = isValidAlertServiceId(item["serviceId"]) ? item["serviceId"] : undefined;

      customAlertRules.push({
        id,
        enabled: item["enabled"] !== false,
        title,
        detail: typeof item["detail"] === "string" ? item["detail"].trim() : "",
        anchor: isValidAnchor(item["anchor"]) ? item["anchor"] : "fixed",
        fixedTime: sanitizeTimeOrDefault(item["fixedTime"], "09:00"),
        offsetMinutes,
        windowDurationMinutes,
        targetArea: isValidTarget(item["targetArea"]) ? item["targetArea"] : "calidad",
        priority: isValidPriority(item["priority"]) ? item["priority"] : "warning",
        weekdays,
        ...(taskKey ? { taskKey } : {}),
        ...(taskTitle ? { taskTitle } : {}),
        ...(groupId ? { groupId } : {}),
        ...(groupTitle ? { groupTitle } : {}),
        ...(serviceId ? { serviceId } : {}),
      });
    }
  }

  const hiddenCameraSet = new Set<string>();
  const hiddenCameraIds: string[] = [];
  if (Array.isArray(row["hiddenCameraIds"])) {
    for (const id of row["hiddenCameraIds"]) {
      if (typeof id !== "string") continue;
      const clean = id.trim();
      if (!clean || hiddenCameraSet.has(clean)) continue;
      hiddenCameraSet.add(clean);
      hiddenCameraIds.push(clean);
    }
  }

  const cameraOverrides: Record<string, CameraOverride> = {};
  if (row["cameraOverrides"] && typeof row["cameraOverrides"] === "object" && !Array.isArray(row["cameraOverrides"])) {
    for (const [camId, val] of Object.entries(row["cameraOverrides"] as Record<string, unknown>)) {
      if (!camId.trim() || !val || typeof val !== "object" || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      const override: CameraOverride = {};
      if (typeof item["name"] === "string" && item["name"].trim()) {
        override.name = item["name"].trim();
      }
      const min = sanitizeCameraTempBound(item["min"]);
      const max = sanitizeCameraTempBound(item["max"]);
      if (min !== undefined && max !== undefined) {
        if (min < max) {
          override.min = min;
          override.max = max;
        }
      } else {
        if (min !== undefined) override.min = min;
        if (max !== undefined) override.max = max;
      }
      if (override.name !== undefined || override.min !== undefined || override.max !== undefined) {
        cameraOverrides[camId.trim()] = override;
      }
    }
  }

  const customCameras: CustomCameraDefinition[] = [];
  const seenCustomCamIds = new Set<string>();
  if (Array.isArray(row["customCameras"])) {
    for (const entry of row["customCameras"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const rawId = typeof item["id"] === "string" ? item["id"].trim() : "";
      const id = rawId.startsWith("custom_cam:") ? rawId : rawId ? `custom_cam:${rawId}` : "";
      const name = typeof item["name"] === "string" ? item["name"].trim() : "";
      const min = sanitizeCameraTempBound(item["min"]);
      const max = sanitizeCameraTempBound(item["max"]);
      if (!id || !name || seenCustomCamIds.has(id) || min === undefined || max === undefined || min >= max) {
        continue;
      }
      seenCustomCamIds.add(id);
      customCameras.push({ id, name, min, max });
    }
  }

  const hotelOps = normalizeHotelOps(row["hotelOps"]);

  return {
    version: 1,
    hiddenTaskKeys,
    taskOverrides,
    customTasks,
    customGroups,
    groupOverrides,
    blockSchedules,
    seasonalEnabled,
    serviceTimes,
    serviceSchedules,
    alertSettings,
    customAlertRules,
    hiddenCameraIds,
    cameraOverrides,
    customCameras,
    hotelOps,
  };
}

export interface ResolvableChecklistGroup {
  id: string;
  shift: ConfigGroupShift;
  title: string;
  items: string[];
  itemKeys?: string[] | undefined;
  itemIntervals?: Array<number | undefined> | undefined;
  scheduledTime?: string | undefined;
  itemTimes?: Array<string | undefined> | undefined;
}

export type ResolvedChecklistGroup<T extends ResolvableChecklistGroup> = T & {
  itemKeys: string[];
  itemIntervals: Array<number | undefined>;
  itemTimes: Array<string | undefined>;
};

/**
 * Resolves effective checklist groups by applying kitchen customizations (renamed titles,
 * hidden tasks, tasks moved between groups/shifts, custom blocks, group reassignments, and custom tasks)
 * while preserving stable `itemKeys` so hiding/reordering never shifts existing daily checks.
 */
export function resolveChecklistGroups<T extends ResolvableChecklistGroup>(
  baseGroups: ReadonlyArray<T>,
  config?: KitchenConfig,
): Array<ResolvedChecklistGroup<T>> {
  const effective = config ?? createDefaultKitchenConfig();
  const hiddenSet = new Set(effective.hiddenTaskKeys);

  const machinesDeadline = sanitizeTimeOrDefault(
    effective.serviceTimes?.breakfastMachinesDeadline,
    DEFAULT_SERVICE_TIMES.breakfastMachinesDeadline,
  );
  const hasCustomMachinesDeadline =
    machinesDeadline !== DEFAULT_SERVICE_TIMES.breakfastMachinesDeadline;

  const buckets: Array<{
    base: T;
    items: string[];
    itemKeys: string[];
    itemIntervals: Array<number | undefined>;
    itemTimes: Array<string | undefined>;
  }> = baseGroups.map((group) => {
    const gOverride = effective.groupOverrides[group.id];
    const defaultTitle =
      group.id === "checkDesayunoMaquinas" && hasCustomMachinesDeadline
        ? group.title.replace("11:30", machinesDeadline)
        : group.title;
    const defaultScheduledTime =
      group.id === "checkDesayunoMaquinas" ? machinesDeadline : group.scheduledTime;
    const scheduledTime = gOverride?.scheduledTime ?? defaultScheduledTime;
    return {
      base: {
        ...group,
        title: gOverride?.title ?? defaultTitle,
        shift: gOverride?.shift ?? group.shift,
        ...(scheduledTime ? { scheduledTime } : {}),
      } as T,
      items: [],
      itemKeys: [],
      itemIntervals: [],
      itemTimes: [],
    };
  });

  const existingIds = new Set(buckets.map((b) => b.base.id));
  for (const cg of effective.customGroups) {
    if (existingIds.has(cg.id)) continue;
    existingIds.add(cg.id);
    const gOverride = effective.groupOverrides[cg.id];
    const effectiveTime = gOverride?.scheduledTime ?? cg.scheduledTime;
    buckets.push({
      base: {
        id: cg.id,
        shift: gOverride?.shift ?? cg.shift,
        title: gOverride?.title ?? cg.title,
        items: [],
        ...(effectiveTime ? { scheduledTime: effectiveTime } : {}),
      } as unknown as T,
      items: [],
      itemKeys: [],
      itemIntervals: [],
      itemTimes: [],
    });
  }

  const bucketById = new Map(buckets.map((b) => [b.base.id, b]));

  for (const group of baseGroups) {
    group.items.forEach((rawTitle, idx) => {
      const key = `${group.id}:${idx}`;
      if (hiddenSet.has(key)) return;

      const tOverride = effective.taskOverrides[key];
      const baseTitle =
        group.id === "checkDesayunoMaquinas" && hasCustomMachinesDeadline
          ? rawTitle.replace("11:30", machinesDeadline)
          : rawTitle;
      const title = tOverride?.title ?? baseTitle;
      const targetGroupId =
        tOverride?.targetGroupId && bucketById.has(tOverride.targetGroupId)
          ? tOverride.targetGroupId
          : group.id;
      const targetBucket = bucketById.get(targetGroupId);
      if (!targetBucket) return;

      const defaultPeriodicInterval = isPeriodicGroupId(targetGroupId)
        ? PERIODIC_GROUP_META[targetGroupId].defaultIntervalDays
        : undefined;
      const interval = tOverride?.intervalDays ?? defaultPeriodicInterval;

      targetBucket.items.push(title);
      targetBucket.itemKeys.push(key);
      targetBucket.itemIntervals.push(interval);
      targetBucket.itemTimes.push(sanitizeOptionalTime(tOverride?.scheduledTime));
    });
  }

  for (const custom of effective.customTasks) {
    let targetGroupId = custom.groupId;
    if (custom.cadence !== "diaria") {
      targetGroupId = cadenceToPeriodicGroupId(custom.cadence);
    }
    let targetBucket = bucketById.get(targetGroupId);
    if (!targetBucket) {
      targetBucket =
        buckets.find((b) => b.base.shift === custom.shift && !isPeriodicGroupId(b.base.id)) ??
        buckets[0];
    }
    if (!targetBucket) continue;

    const fallbackInterval =
      custom.cadence !== "diaria"
        ? PERIODIC_GROUP_META[cadenceToPeriodicGroupId(custom.cadence)].defaultIntervalDays
        : undefined;

    targetBucket.items.push(custom.title);
    targetBucket.itemKeys.push(custom.id);
    targetBucket.itemIntervals.push(custom.intervalDays ?? fallbackInterval);
    targetBucket.itemTimes.push(sanitizeOptionalTime(custom.scheduledTime));
  }

  return buckets.map((b) => ({
    ...b.base,
    items: b.items,
    itemKeys: b.itemKeys,
    itemIntervals: b.itemIntervals,
    itemTimes: b.itemTimes,
  }));
}

/**
 * Resolves effective monitored cameras/equipment by filtering hidden built-in cameras,
 * applying name/range overrides (enforcing min < max), and appending custom cameras.
 */
export function resolveCameras<T extends ResolvableCameraSpec>(
  baseCameras: ReadonlyArray<T>,
  config?: KitchenConfig,
): ResolvableCameraSpec[] {
  const effective = config ?? createDefaultKitchenConfig();
  const hiddenSet = new Set(effective.hiddenCameraIds);
  const seenIds = new Set<string>();
  const resolved: ResolvableCameraSpec[] = [];

  for (const cam of baseCameras) {
    if (hiddenSet.has(cam.id)) continue;
    const ov = effective.cameraOverrides[cam.id];
    const name = ov?.name ?? cam.name;
    const candMin = ov?.min ?? cam.min;
    const candMax = ov?.max ?? cam.max;
    const validBounds = candMin < candMax;
    seenIds.add(cam.id);
    resolved.push({
      id: cam.id,
      name,
      min: validBounds ? candMin : cam.min,
      max: validBounds ? candMax : cam.max,
    });
  }

  for (const custom of effective.customCameras) {
    if (seenIds.has(custom.id) || custom.min >= custom.max) continue;
    seenIds.add(custom.id);
    resolved.push({
      id: custom.id,
      name: custom.name,
      min: custom.min,
      max: custom.max,
    });
  }

  return resolved;
}

/** Resolves a block's effective `[startTime, endTime]`, enabled state, and display label. */
export function getEffectiveBlockSchedule(
  blockId: ConfigTimelineBlockId,
  config?: KitchenConfig,
): EffectiveBlockSchedule {
  const def = DEFAULT_BLOCK_SCHEDULES[blockId];
  const defaultLabel = TIMELINE_BLOCK_SHORT_LABELS[blockId];
  const ov = config?.blockSchedules[blockId];
  if (!ov) {
    return {
      startTime: def.startTime,
      endTime: def.endTime,
      enabled: def.enabled !== false,
      label: defaultLabel,
    };
  }
  const startMin = parseHHMMToMinutes(ov.startTime);
  const endMin = parseHHMMToMinutes(ov.endTime);
  const validRange = startMin !== null && endMin !== null && startMin !== endMin;
  return {
    startTime: validRange ? formatMinutesAsHHMM(startMin) : def.startTime,
    endTime: validRange ? formatMinutesAsHHMM(endMin) : def.endTime,
    enabled: ov.enabled !== false,
    label: ov.label?.trim() || defaultLabel,
  };
}

/** Returns enabled timeline block IDs in canonical display order (always at least 1). */
export function getEnabledBlockIds(config?: KitchenConfig): ConfigTimelineBlockId[] {
  const enabled = TIMELINE_BLOCK_IDS.filter(
    (blockId) => getEffectiveBlockSchedule(blockId, config).enabled,
  );
  return enabled.length > 0 ? enabled : ["apertura"];
}

/** Updates a service schedule entry and mirrors its opening time to legacy `serviceTimes`. */
export function updateServiceSchedule(
  config: KitchenConfig,
  serviceId: ServiceScheduleId,
  patch: Partial<ServiceScheduleEntry>,
): KitchenConfig {
  const baseSchedules = config.serviceSchedules ?? createDefaultServiceSchedules();
  const prevEntry = baseSchedules[serviceId] ?? DEFAULT_SERVICE_SCHEDULES[serviceId];
  const nextEntry: ServiceScheduleEntry = {
    ...prevEntry,
    ...patch,
  };
  const nextServiceSchedules: ServiceSchedulesConfig = {
    ...baseSchedules,
    [serviceId]: nextEntry,
  };

  const nextServiceTimes: ServiceTimeConfig = {
    ...(config.serviceTimes ?? DEFAULT_SERVICE_TIMES),
  };
  if (serviceId === "desayuno") nextServiceTimes.desayunoOpen = nextEntry.openTime;
  if (serviceId === "poolBar") nextServiceTimes.poolBarOpen = nextEntry.openTime;
  if (serviceId === "almuerzo") nextServiceTimes.lunchOpen = nextEntry.openTime;
  if (serviceId === "cena") {
    nextServiceTimes.dinnerVeranoOpen = nextEntry.openTime;
    nextServiceTimes.dinnerInviernoOpen = nextEntry.winterOpenTime ?? nextEntry.openTime;
  }

  return {
    ...config,
    serviceSchedules: nextServiceSchedules,
    serviceTimes: nextServiceTimes,
  };
}

export interface ResolvedServiceHours {
  openTime: string;
  closeTime: string;
  hasSeasonalDiff: boolean;
  veranoRange: string;
  inviernoRange: string;
  activeRange: string;
}

/** Resolves a service's effective opening/closing range respecting seasonal toggle and legacy overrides. */
export function getActiveServiceSchedule(
  serviceId: ServiceScheduleId,
  config?: KitchenConfig,
  season: "verano" | "invierno" = "verano",
): ResolvedServiceHours {
  const def = DEFAULT_SERVICE_SCHEDULES[serviceId];
  const entry = config?.serviceSchedules?.[serviceId] ?? def;
  const legacy = config?.serviceTimes;

  let veranoOpen = entry.openTime;
  let inviernoOpen = entry.winterOpenTime ?? entry.openTime;
  if (legacy) {
    if (serviceId === "desayuno" && veranoOpen === def.openTime && legacy.desayunoOpen !== DEFAULT_SERVICE_TIMES.desayunoOpen) {
      veranoOpen = legacy.desayunoOpen;
      inviernoOpen = legacy.desayunoOpen;
    } else if (serviceId === "poolBar" && veranoOpen === def.openTime && legacy.poolBarOpen !== DEFAULT_SERVICE_TIMES.poolBarOpen) {
      veranoOpen = legacy.poolBarOpen;
      inviernoOpen = legacy.poolBarOpen;
    } else if (serviceId === "almuerzo" && veranoOpen === def.openTime && legacy.lunchOpen !== DEFAULT_SERVICE_TIMES.lunchOpen) {
      veranoOpen = legacy.lunchOpen;
      inviernoOpen = entry.winterOpenTime ?? legacy.lunchOpen;
    } else if (serviceId === "cena") {
      if (veranoOpen === def.openTime && legacy.dinnerVeranoOpen !== DEFAULT_SERVICE_TIMES.dinnerVeranoOpen) {
        veranoOpen = legacy.dinnerVeranoOpen;
      }
      if (
        inviernoOpen === (def.winterOpenTime ?? def.openTime) &&
        legacy.dinnerInviernoOpen !== DEFAULT_SERVICE_TIMES.dinnerInviernoOpen
      ) {
        inviernoOpen = legacy.dinnerInviernoOpen;
      }
    }
  }

  const veranoClose = entry.closeTime;
  const inviernoClose = entry.winterCloseTime ?? entry.closeTime;
  const seasonalEnabled = config?.seasonalEnabled !== false;

  const veranoRange = `${veranoOpen} a ${veranoClose}`;
  const inviernoRange = `${inviernoOpen} a ${inviernoClose}`;
  const hasSeasonalDiff = seasonalEnabled && (veranoOpen !== inviernoOpen || veranoClose !== inviernoClose);

  const activeOpen = seasonalEnabled && season === "invierno" ? inviernoOpen : veranoOpen;
  const activeClose = seasonalEnabled && season === "invierno" ? inviernoClose : veranoClose;

  return {
    openTime: activeOpen,
    closeTime: activeClose,
    hasSeasonalDiff,
    veranoRange,
    inviernoRange,
    activeRange: `${activeOpen} a ${activeClose}`,
  };
}

/** Resolves the configured scheduled time for a checklist group, if any. */
export function getGroupScheduledTime(
  groupId: string,
  config?: KitchenConfig,
): string | undefined {
  if (!config || !groupId) return undefined;
  const overrideTime = sanitizeOptionalTime(config.groupOverrides[groupId]?.scheduledTime);
  if (overrideTime) return overrideTime;
  const customGroup = config.customGroups.find((g) => g.id === groupId);
  const customTime = sanitizeOptionalTime(customGroup?.scheduledTime);
  if (customTime) return customTime;
  if (groupId === "checkDesayunoMaquinas") {
    return sanitizeOptionalTime(config.serviceTimes?.breakfastMachinesDeadline);
  }
  return undefined;
}

/** Checks whether a service's opening hour falls inside its assigned timeline shift block. */
export function validateServiceWithinBlock(
  serviceId: ServiceScheduleId,
  blockId: ConfigTimelineBlockId | "none",
  config?: KitchenConfig,
  season: "verano" | "invierno" = "verano",
): {
  isInside: boolean;
  serviceOpenTime: string;
  blockWindow: string;
  blockLabel: string;
  blockEnabled: boolean;
} {
  const svc = getActiveServiceSchedule(serviceId, config, season);
  if (blockId === "none") {
    return {
      isInside: true,
      serviceOpenTime: svc.openTime,
      blockWindow: "",
      blockLabel: "Solo en Zonas",
      blockEnabled: true,
    };
  }
  const block = getEffectiveBlockSchedule(blockId, config);
  const blockWindow = formatBlockTimeWindow(block.startTime, block.endTime);
  const openMin = parseHHMMToMinutes(svc.openTime);
  const startMin = parseHHMMToMinutes(block.startTime);
  const endMin = parseHHMMToMinutes(block.endTime);
  const isInside =
    block.enabled &&
    openMin !== null &&
    startMin !== null &&
    endMin !== null &&
    isMinutesInBlockRange(openMin, startMin, endMin);

  return {
    isInside,
    serviceOpenTime: svc.openTime,
    blockWindow,
    blockLabel: block.label,
    blockEnabled: block.enabled,
  };
}

/** Computes the exact trigger minute of day (`0..1439`) for a custom alert rule. */
export function resolveAlertRuleTriggerMinutes(
  rule: CustomAlertRule,
  config: KitchenConfig,
  season: "verano" | "invierno",
): number | null {
  let baseMinutes: number | null = null;
  switch (rule.anchor) {
    case "fixed":
      return parseHHMMToMinutes(rule.fixedTime);
    case "taskTime": {
      if (!rule.taskKey) return null;
      const taskTime = getTaskScheduledTime(rule.taskKey, config);
      if (!taskTime) return null;
      baseMinutes = parseHHMMToMinutes(taskTime);
      break;
    }
    case "groupTime": {
      if (!rule.groupId) return null;
      const groupTime = getGroupScheduledTime(rule.groupId, config);
      if (!groupTime) return null;
      baseMinutes = parseHHMMToMinutes(groupTime);
      break;
    }
    case "desayunoOpen":
      baseMinutes = parseHHMMToMinutes(getActiveServiceSchedule("desayuno", config, season).openTime);
      break;
    case "poolBarOpen":
      baseMinutes = parseHHMMToMinutes(getActiveServiceSchedule("poolBar", config, season).openTime);
      break;
    case "lunchOpen":
      baseMinutes = parseHHMMToMinutes(getActiveServiceSchedule("almuerzo", config, season).openTime);
      break;
    case "dinnerOpen":
      baseMinutes = parseHHMMToMinutes(getActiveServiceSchedule("cena", config, season).openTime);
      break;
    case "block_apertura": {
      const sched = getEffectiveBlockSchedule("apertura", config);
      if (!sched.enabled) return null;
      baseMinutes = parseHHMMToMinutes(sched.startTime);
      break;
    }
    case "block_servicio_mediodia": {
      const sched = getEffectiveBlockSchedule("servicio_mediodia", config);
      if (!sched.enabled) return null;
      baseMinutes = parseHHMMToMinutes(sched.startTime);
      break;
    }
    case "block_tarde_revision": {
      const sched = getEffectiveBlockSchedule("tarde_revision", config);
      if (!sched.enabled) return null;
      baseMinutes = parseHHMMToMinutes(sched.startTime);
      break;
    }
    case "block_cierre_noche": {
      const sched = getEffectiveBlockSchedule("cierre_noche", config);
      if (!sched.enabled) return null;
      baseMinutes = parseHHMMToMinutes(sched.startTime);
      break;
    }
  }
  if (baseMinutes === null) return null;
  return (((baseMinutes + rule.offsetMinutes) % 1440) + 1440) % 1440;
}

/** Returns true if `nowMinutes` lies within `[startMinutes, startMinutes + durationMinutes)` wrapping midnight. */
export function isMinutesInsideWindow(
  nowMinutes: number,
  startMinutes: number,
  durationMinutes: number,
): boolean {
  const now = ((Math.round(nowMinutes) % 1440) + 1440) % 1440;
  const start = ((Math.round(startMinutes) % 1440) + 1440) % 1440;
  const end = start + Math.max(1, durationMinutes);
  if (end <= 1440) {
    return now >= start && now < end;
  }
  return now >= start || now < end - 1440;
}

/** Returns true if `nowMinutes` falls inside `[startMinutes, endMinutes)`, supporting overnight spans. */
export function isMinutesInBlockRange(
  nowMinutes: number,
  startMinutes: number,
  endMinutes: number,
): boolean {
  const now = ((Math.round(nowMinutes) % 1440) + 1440) % 1440;
  const start = ((Math.round(startMinutes) % 1440) + 1440) % 1440;
  const end = ((Math.round(endMinutes) % 1440) + 1440) % 1440;
  if (start === end) return true;
  if (start < end) return now >= start && now < end;
  return now >= start || now < end;
}
