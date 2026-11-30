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
}

export interface ServiceTimeConfig {
  desayunoOpen: string;
  breakfastMachinesDeadline: string;
  poolBarOpen: string;
  lunchOpen: string;
  dinnerVeranoOpen: string;
  dinnerInviernoOpen: string;
}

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
  serviceTimes: ServiceTimeConfig;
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

export const DEFAULT_BLOCK_SCHEDULES: Record<ConfigTimelineBlockId, BlockScheduleOverride> = {
  apertura: { startTime: "06:00", endTime: "12:00" },
  servicio_mediodia: { startTime: "12:00", endTime: "16:00" },
  tarde_revision: { startTime: "16:00", endTime: "20:00" },
  cierre_noche: { startTime: "20:00", endTime: "06:00" },
};

export const TIMELINE_BLOCK_IDS: ConfigTimelineBlockId[] = [
  "apertura",
  "servicio_mediodia",
  "tarde_revision",
  "cierre_noche",
];

export const TIMELINE_BLOCK_LABELS: Record<ConfigTimelineBlockId, string> = {
  apertura: "Mañana (Apertura)",
  servicio_mediodia: "Mediodía (Servicio)",
  tarde_revision: "Tarde (Revisión)",
  cierre_noche: "Cierre y Noche",
};

export const ANCHOR_LABELS: Record<CustomReminderAnchor, string> = {
  fixed: "Hora fija del día",
  taskTime: "Hora de la tarea",
  desayunoOpen: "Apertura de Desayuno",
  poolBarOpen: "Apertura Bar Piscina",
  lunchOpen: "Apertura Almuerzo",
  dinnerOpen: "Apertura Cena (según temporada)",
  block_apertura: "Inicio franja Mañana",
  block_servicio_mediodia: "Inicio franja Mediodía",
  block_tarde_revision: "Inicio franja Tarde",
  block_cierre_noche: "Inicio franja Cierre / Noche",
};

export const ALERT_TARGET_LABELS: Record<ConfigAlertTarget, string> = {
  calidad: "Calidad y Bufets",
  manana: "Mañana",
  tarde: "Tarde",
  cierre: "Cierre",
  freidoras: "Freidoras",
  periodicas: "Periódicas",
  personal: "Personal y EPIs",
  proveedores: "Proveedores",
  control: "Control y Firmas",
  incident: "Incidencia",
};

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

export function createDefaultKitchenConfig(): KitchenConfig {
  return {
    version: 1,
    hiddenTaskKeys: [],
    taskOverrides: {},
    customTasks: [],
    customGroups: [],
    groupOverrides: {},
    blockSchedules: {},
    serviceTimes: { ...DEFAULT_SERVICE_TIMES },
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
      const startTime = sanitizeTimeOrDefault(item["startTime"], def.startTime);
      const endTime = sanitizeTimeOrDefault(item["endTime"], def.endTime);
      if (startTime !== endTime) {
        blockSchedules[blockId] = { startTime, endTime };
      }
    }
  }

  const rawServices =
    row["serviceTimes"] && typeof row["serviceTimes"] === "object" && !Array.isArray(row["serviceTimes"])
      ? (row["serviceTimes"] as Record<string, unknown>)
      : {};
  const serviceTimes: ServiceTimeConfig = {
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
    serviceTimes,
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

  const buckets: Array<{
    base: T;
    items: string[];
    itemKeys: string[];
    itemIntervals: Array<number | undefined>;
    itemTimes: Array<string | undefined>;
  }> = baseGroups.map((group) => {
    const gOverride = effective.groupOverrides[group.id];
    return {
      base: {
        ...group,
        title: gOverride?.title ?? group.title,
        shift: gOverride?.shift ?? group.shift,
        ...(gOverride?.scheduledTime ? { scheduledTime: gOverride.scheduledTime } : {}),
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
      const title = tOverride?.title ?? rawTitle;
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

/** Resolves a block's effective [startTime, endTime] schedule from defaults + overrides. */
export function getEffectiveBlockSchedule(
  blockId: ConfigTimelineBlockId,
  config?: KitchenConfig,
): BlockScheduleOverride {
  const def = DEFAULT_BLOCK_SCHEDULES[blockId];
  const ov = config?.blockSchedules[blockId];
  if (!ov) return def;
  const startMin = parseHHMMToMinutes(ov.startTime);
  const endMin = parseHHMMToMinutes(ov.endTime);
  if (startMin === null || endMin === null || startMin === endMin) return def;
  return {
    startTime: formatMinutesAsHHMM(startMin),
    endTime: formatMinutesAsHHMM(endMin),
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
      const taskTime = rule.taskKey ? getTaskScheduledTime(rule.taskKey, config) : undefined;
      baseMinutes = parseHHMMToMinutes(taskTime ?? rule.fixedTime);
      break;
    }
    case "desayunoOpen":
      baseMinutes = parseHHMMToMinutes(config.serviceTimes.desayunoOpen);
      break;
    case "poolBarOpen":
      baseMinutes = parseHHMMToMinutes(config.serviceTimes.poolBarOpen);
      break;
    case "lunchOpen":
      baseMinutes = parseHHMMToMinutes(config.serviceTimes.lunchOpen);
      break;
    case "dinnerOpen":
      baseMinutes = parseHHMMToMinutes(
        season === "verano" ? config.serviceTimes.dinnerVeranoOpen : config.serviceTimes.dinnerInviernoOpen,
      );
      break;
    case "block_apertura":
      baseMinutes = parseHHMMToMinutes(getEffectiveBlockSchedule("apertura", config).startTime);
      break;
    case "block_servicio_mediodia":
      baseMinutes = parseHHMMToMinutes(getEffectiveBlockSchedule("servicio_mediodia", config).startTime);
      break;
    case "block_tarde_revision":
      baseMinutes = parseHHMMToMinutes(getEffectiveBlockSchedule("tarde_revision", config).startTime);
      break;
    case "block_cierre_noche":
      baseMinutes = parseHHMMToMinutes(getEffectiveBlockSchedule("cierre_noche", config).startTime);
      break;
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
