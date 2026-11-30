import { addDaysToDateKey, type ShiftId } from "./appcc-data";
import { getWeekdayFromDateKeyStrict, parseDateKeyStrict } from "./date-keys";

export type ChefRole = "jefe" | "segundo";
export type DayStatus = "trabajo" | "libre";

export interface DayScheduleOverride {
  jefe?: DayStatus;
  segundo?: DayStatus;
  shifts?: Partial<Record<ShiftId, ChefRole>>;
  note?: string;
}

export interface KitchenSchedule {
  headChefName: string;
  sousChefName: string;
  jefeDaysOff: number[];
  segundoDaysOff: number[];
  overrides: Record<string, DayScheduleOverride>;
}

export interface ResolvedDaySchedule {
  dateKey: string;
  jefeStatus: DayStatus;
  segundoStatus: DayStatus;
  isOverridden: boolean;
  note: string;
  workingChefs: ChefRole[];
  shifts: Record<ShiftId, ChefRole>;
}

export const DEFAULT_HEAD_CHEF = "Norman Elie";
export const DEFAULT_SOUS_CHEF = "Juanmi";

export const WEEKDAY_OPTIONS: Array<{ day: number; short: string; label: string }> = [
  { day: 1, short: "L", label: "Lunes" },
  { day: 2, short: "M", label: "Martes" },
  { day: 3, short: "X", label: "Miércoles" },
  { day: 4, short: "J", label: "Jueves" },
  { day: 5, short: "V", label: "Viernes" },
  { day: 6, short: "S", label: "Sábado" },
  { day: 0, short: "D", label: "Domingo" },
];

export function createDefaultSchedule(): KitchenSchedule {
  return {
    headChefName: DEFAULT_HEAD_CHEF,
    sousChefName: DEFAULT_SOUS_CHEF,
    jefeDaysOff: [],
    segundoDaysOff: [],
    overrides: {},
  };
}

function parseWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<number>();
  for (const item of raw) {
    if (typeof item === "number" && Number.isInteger(item) && item >= 0 && item <= 6) valid.add(item);
  }
  return [...valid].sort((a, b) => a - b);
}

function parseStatus(raw: unknown): DayStatus | undefined {
  return raw === "trabajo" || raw === "libre" ? raw : undefined;
}

function parseChef(raw: unknown): ChefRole | undefined {
  return raw === "jefe" || raw === "segundo" ? raw : undefined;
}

export function normalizeSchedule(raw: unknown): KitchenSchedule {
  const base = createDefaultSchedule();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const overrides: Record<string, DayScheduleOverride> = {};
  if (obj["overrides"] && typeof obj["overrides"] === "object") {
    for (const [key, val] of Object.entries(obj["overrides"] as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !val || typeof val !== "object") continue;
      const entry = val as Record<string, unknown>;
      const parsed: DayScheduleOverride = {};
      const jefe = parseStatus(entry["jefe"]);
      const segundo = parseStatus(entry["segundo"]);
      if (jefe) parsed.jefe = jefe;
      if (segundo) parsed.segundo = segundo;
      if (typeof entry["note"] === "string" && entry["note"].trim()) parsed.note = entry["note"];
      if (entry["shifts"] && typeof entry["shifts"] === "object") {
        const rawShifts = entry["shifts"] as Record<string, unknown>;
        const shifts: Partial<Record<ShiftId, ChefRole>> = {};
        for (const s of ["manana", "tarde", "cierre"] as const) {
          const chef = parseChef(rawShifts[s]);
          if (chef) shifts[s] = chef;
        }
        if (Object.keys(shifts).length > 0) parsed.shifts = shifts;
      }
      if (Object.keys(parsed).length > 0) overrides[key] = parsed;
    }
  }
  return {
    headChefName: typeof obj["headChefName"] === "string" && obj["headChefName"].trim() ? obj["headChefName"].trim() : base.headChefName,
    sousChefName: typeof obj["sousChefName"] === "string" && obj["sousChefName"].trim() ? obj["sousChefName"].trim() : base.sousChefName,
    jefeDaysOff: parseWeekdays(obj["jefeDaysOff"]),
    segundoDaysOff: parseWeekdays(obj["segundoDaysOff"]),
    overrides,
  };
}

export function getChefDisplayName(schedule: KitchenSchedule, role: ChefRole): string {
  return role === "jefe" ? `${schedule.headChefName} (Jefe Cocina)` : `${schedule.sousChefName} (Segundo)`;
}

export function getWeekdayFromDateKey(dateKey: string): number | null {
  return getWeekdayFromDateKeyStrict(dateKey);
}

export function resolveDaySchedule(schedule: KitchenSchedule, dateKey: string): ResolvedDaySchedule {
  const weekday = getWeekdayFromDateKey(dateKey);
  const defaultJefe: DayStatus =
    weekday !== null && schedule.jefeDaysOff.includes(weekday) ? "libre" : "trabajo";
  const defaultSegundo: DayStatus =
    weekday !== null && schedule.segundoDaysOff.includes(weekday) ? "libre" : "trabajo";
  const override = schedule.overrides[dateKey];
  const jefeStatus = override?.jefe ?? defaultJefe;
  const segundoStatus = override?.segundo ?? defaultSegundo;
  const workingChefs: ChefRole[] = [];
  if (jefeStatus === "trabajo") workingChefs.push("jefe");
  if (segundoStatus === "trabajo") workingChefs.push("segundo");
  const defaultShiftChef: ChefRole = workingChefs.length === 1 && workingChefs[0] === "segundo" ? "segundo" : "jefe";
  return {
    dateKey,
    jefeStatus,
    segundoStatus,
    isOverridden: Boolean(override),
    note: override?.note ?? "",
    workingChefs,
    shifts: {
      manana: override?.shifts?.manana ?? defaultShiftChef,
      tarde: override?.shifts?.tarde ?? defaultShiftChef,
      cierre: override?.shifts?.cierre ?? defaultShiftChef,
    },
  };
}

export function formatOnDutySummary(schedule: KitchenSchedule, dateKey: string): string {
  if (!dateKey) return `${schedule.headChefName} y ${schedule.sousChefName}`;
  const day = resolveDaySchedule(schedule, dateKey);
  if (day.jefeStatus === "trabajo" && day.segundoStatus === "trabajo") {
    return `Hoy trabajan: ${schedule.headChefName} y ${schedule.sousChefName}`;
  }
  if (day.jefeStatus === "trabajo") return `Hoy en cocina: ${schedule.headChefName} · ${schedule.sousChefName} libre`;
  if (day.segundoStatus === "trabajo") return `Hoy en cocina: ${schedule.sousChefName} · ${schedule.headChefName} libre`;
  return `Hoy libran ${schedule.headChefName} y ${schedule.sousChefName}`;
}

export function toggleWeekdayOff(schedule: KitchenSchedule, role: ChefRole, weekday: number): KitchenSchedule {
  const key = role === "jefe" ? "jefeDaysOff" : "segundoDaysOff";
  const current = schedule[key];
  const next = current.includes(weekday) ? current.filter((d) => d !== weekday) : [...current, weekday].sort((a, b) => a - b);
  return { ...schedule, [key]: next };
}

export function setDayChefStatus(schedule: KitchenSchedule, dateKey: string, role: ChefRole, status: DayStatus): KitchenSchedule {
  const prev = schedule.overrides[dateKey] ?? {};
  return {
    ...schedule,
    overrides: { ...schedule.overrides, [dateKey]: { ...prev, [role]: status } },
  };
}

export function swapDayBetweenChefs(schedule: KitchenSchedule, dateKey: string): KitchenSchedule {
  const resolved = resolveDaySchedule(schedule, dateKey);
  const prev = schedule.overrides[dateKey] ?? {};
  const flip = (c: ChefRole): ChefRole => (c === "jefe" ? "segundo" : "jefe");
  const note = prev.note?.trim() ? prev.note : "Cambio de turno entre jefes";
  if (resolved.jefeStatus !== resolved.segundoStatus) {
    const nextJefe = resolved.segundoStatus;
    const nextSegundo = resolved.jefeStatus;
    const nextShifts: Partial<Record<ShiftId, ChefRole>> | undefined = prev.shifts
      ? {
          ...(prev.shifts.manana ? { manana: flip(prev.shifts.manana) } : {}),
          ...(prev.shifts.tarde ? { tarde: flip(prev.shifts.tarde) } : {}),
          ...(prev.shifts.cierre ? { cierre: flip(prev.shifts.cierre) } : {}),
        }
      : undefined;
    return {
      ...schedule,
      overrides: {
        ...schedule.overrides,
        [dateKey]: { ...prev, jefe: nextJefe, segundo: nextSegundo, ...(nextShifts ? { shifts: nextShifts } : {}), note },
      },
    };
  }
  return {
    ...schedule,
    overrides: {
      ...schedule.overrides,
      [dateKey]: {
        ...prev,
        shifts: {
          manana: flip(resolved.shifts.manana),
          tarde: flip(resolved.shifts.tarde),
          cierre: flip(resolved.shifts.cierre),
        },
        note,
      },
    },
  };
}

export function setDayShiftChef(schedule: KitchenSchedule, dateKey: string, shift: ShiftId, chef: ChefRole): KitchenSchedule {
  const prev = schedule.overrides[dateKey] ?? {};
  return {
    ...schedule,
    overrides: { ...schedule.overrides, [dateKey]: { ...prev, shifts: { ...prev.shifts, [shift]: chef } } },
  };
}

export function setDayNote(schedule: KitchenSchedule, dateKey: string, note: string): KitchenSchedule {
  const prev = schedule.overrides[dateKey] ?? {};
  return { ...schedule, overrides: { ...schedule.overrides, [dateKey]: { ...prev, note } } };
}

export function clearDayOverride(schedule: KitchenSchedule, dateKey: string): KitchenSchedule {
  const next = { ...schedule.overrides };
  delete next[dateKey];
  return { ...schedule, overrides: next };
}

export function getNextDaysRange(startDateKey: string, count: number): string[] {
  if (!parseDateKeyStrict(startDateKey)) return [];
  return Array.from({ length: count }, (_, i) => addDaysToDateKey(startDateKey, i));
}

export function formatShortDateLabel(dateKey: string): string {
  const date = parseDateKeyStrict(dateKey);
  if (!date) return dateKey;
  const text = date.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}