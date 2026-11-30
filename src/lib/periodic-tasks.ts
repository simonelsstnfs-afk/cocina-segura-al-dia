import {
  addDaysToDateKeyStrict as addDaysLocal,
  daysBetweenDateKeysStrict as daysBetweenLocal,
  parseDateKeyStrict as parseDateKeyLocal,
} from "./date-keys";

export type PeriodicGroupId = "checkSemanal" | "checkQuincenal" | "checkMensual";
export type PeriodicCadence = "semanal" | "quincenal" | "mensual";
export type PeriodicStatusKind = "never" | "ok" | "upcoming" | "due" | "overdue";

export interface PeriodicTaskRecord {
  lastDoneDate: string;
  intervalDays: number;
  nextDueDate: string;
  lastDoneBy: string;
}

export type PeriodicTasksMap = Record<string, PeriodicTaskRecord>;

export interface PeriodicTaskSpec {
  key: string;
  groupId: PeriodicGroupId;
  index: number;
  title: string;
  cadence: PeriodicCadence;
  cadenceLabel: string;
  cadenceShortLabel: string;
  defaultIntervalDays: number;
}

export interface EvaluatedPeriodicTask {
  spec: PeriodicTaskSpec;
  record: PeriodicTaskRecord | null;
  status: PeriodicStatusKind;
  daysUntilDue: number | null;
  daysOverdue: number;
  statusLabel: string;
}

export const PERIODIC_UPCOMING_WINDOW_DAYS = 2;

export const PERIODIC_GROUP_META: Record<
  PeriodicGroupId,
  {
    cadence: PeriodicCadence;
    label: string;
    shortLabel: string;
    defaultIntervalDays: number;
  }
> = {
  checkSemanal: {
    cadence: "semanal",
    label: "Semanal (cada 7 días)",
    shortLabel: "Semanal · 7d",
    defaultIntervalDays: 7,
  },
  checkQuincenal: {
    cadence: "quincenal",
    label: "Quincenal (cada 15 días)",
    shortLabel: "Quincenal · 15d",
    defaultIntervalDays: 15,
  },
  checkMensual: {
    cadence: "mensual",
    label: "Mensual (cada 30 días)",
    shortLabel: "Mensual · 30d",
    defaultIntervalDays: 30,
  },
};

const PERIODIC_GROUP_ORDER: PeriodicGroupId[] = ["checkSemanal", "checkQuincenal", "checkMensual"];

/** Type guard identifying checklist groups governed by multi-day periodic cadences. */
export function isPeriodicGroupId(groupId: string): groupId is PeriodicGroupId {
  return groupId === "checkSemanal" || groupId === "checkQuincenal" || groupId === "checkMensual";
}

function getDefaultIntervalForKey(key: string): number {
  const groupId = key.split(":")[0] ?? "";
  if (isPeriodicGroupId(groupId)) return PERIODIC_GROUP_META[groupId].defaultIntervalDays;
  return 7;
}

/** Creates an empty periodic task record map. */
export function createEmptyPeriodicTasks(): PeriodicTasksMap {
  return {};
}

/** Normalizes persisted periodic task records while discarding malformed entries. */
export function normalizePeriodicTasks(raw: unknown): PeriodicTasksMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: PeriodicTasksMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key.includes(":") || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as Record<string, unknown>;
    const lastDoneDate = typeof row["lastDoneDate"] === "string" ? row["lastDoneDate"].trim() : "";
    if (!parseDateKeyLocal(lastDoneDate)) continue;
    const rawInterval = Number(row["intervalDays"]);
    const fallbackInterval = getDefaultIntervalForKey(key);
    const intervalDays =
      Number.isInteger(rawInterval) && rawInterval > 0 && rawInterval <= 365
        ? rawInterval
        : fallbackInterval;
    const rawNextDue = typeof row["nextDueDate"] === "string" ? row["nextDueDate"].trim() : "";
    const nextDueDate = parseDateKeyLocal(rawNextDue)
      ? rawNextDue
      : addDaysLocal(lastDoneDate, intervalDays);
    const lastDoneBy = typeof row["lastDoneBy"] === "string" ? row["lastDoneBy"].trim() : "";
    result[key] = { lastDoneDate, intervalDays, nextDueDate, lastDoneBy };
  }
  return result;
}

export interface PeriodicGroupInput {
  id: string;
  items: string[];
  itemKeys?: string[] | undefined;
  itemIntervals?: Array<number | undefined> | undefined;
}

/** Extracts all periodic task specs (weekly, fortnightly, monthly) from checklist groups. */
export function getPeriodicTaskSpecsFromGroups(
  groups: ReadonlyArray<PeriodicGroupInput>,
): PeriodicTaskSpec[] {
  const specs: PeriodicTaskSpec[] = [];
  for (const groupId of PERIODIC_GROUP_ORDER) {
    const group = groups.find((g) => g.id === groupId);
    if (!group) continue;
    const meta = PERIODIC_GROUP_META[groupId];
    group.items.forEach((title, index) => {
      const key = group.itemKeys?.[index] ?? `${groupId}:${index}`;
      const customInterval = group.itemIntervals?.[index];
      const defaultIntervalDays =
        customInterval !== undefined &&
        Number.isInteger(customInterval) &&
        customInterval > 0 &&
        customInterval <= 365
          ? customInterval
          : meta.defaultIntervalDays;
      const cadenceShortLabel =
        defaultIntervalDays === meta.defaultIntervalDays
          ? meta.shortLabel
          : `Cada ${defaultIntervalDays}d`;
      specs.push({
        key,
        groupId,
        index,
        title,
        cadence: meta.cadence,
        cadenceLabel: meta.label,
        cadenceShortLabel,
        defaultIntervalDays,
      });
    });
  }
  return specs;
}

/** Evaluates whether a single periodic task is on track, upcoming, due today, or overdue. */
export function evaluatePeriodicTask(
  spec: PeriodicTaskSpec,
  map: PeriodicTasksMap | undefined,
  dateKey: string,
): EvaluatedPeriodicTask {
  const record = map?.[spec.key] ?? null;
  if (!record || !parseDateKeyLocal(record.lastDoneDate) || !parseDateKeyLocal(record.nextDueDate)) {
    return {
      spec,
      record: null,
      status: "never",
      daysUntilDue: null,
      daysOverdue: 0,
      statusLabel: "Sin primera fecha registrada",
    };
  }
  if (!dateKey || !parseDateKeyLocal(dateKey)) {
    return {
      spec,
      record,
      status: "ok",
      daysUntilDue: null,
      daysOverdue: 0,
      statusLabel: `Próxima: ${record.nextDueDate}`,
    };
  }
  const diff = daysBetweenLocal(dateKey, record.nextDueDate);
  if (diff < 0) {
    const daysOverdue = Math.abs(diff);
    return {
      spec,
      record,
      status: "overdue",
      daysUntilDue: diff,
      daysOverdue,
      statusLabel: `Vencida hace ${daysOverdue} día(s)`,
    };
  }
  if (diff === 0) {
    return {
      spec,
      record,
      status: "due",
      daysUntilDue: 0,
      daysOverdue: 0,
      statusLabel: "Toca hoy",
    };
  }
  if (diff <= PERIODIC_UPCOMING_WINDOW_DAYS) {
    return {
      spec,
      record,
      status: "upcoming",
      daysUntilDue: diff,
      daysOverdue: 0,
      statusLabel: `Próxima en ${diff} día(s) (${record.nextDueDate})`,
    };
  }
  return {
    spec,
    record,
    status: "ok",
    daysUntilDue: diff,
    daysOverdue: 0,
    statusLabel: `Al día · próxima ${record.nextDueDate} (en ${diff} día(s))`,
  };
}

/** Evaluates all periodic tasks across checklist groups for the given dateKey. */
export function evaluatePeriodicTasks(
  groups: ReadonlyArray<PeriodicGroupInput>,
  map: PeriodicTasksMap | undefined,
  dateKey: string,
): EvaluatedPeriodicTask[] {
  return getPeriodicTaskSpecsFromGroups(groups).map((spec) => evaluatePeriodicTask(spec, map, dateKey));
}

const STATUS_PRIORITY: Record<PeriodicStatusKind, number> = {
  overdue: 0,
  due: 1,
  upcoming: 2,
  never: 3,
  ok: 4,
};

/** Returns overdue, due, and upcoming periodic tasks sorted by urgency. */
export function getDueOrUpcomingPeriodicTasks(
  groups: ReadonlyArray<PeriodicGroupInput>,
  map: PeriodicTasksMap | undefined,
  dateKey: string,
  includeNever = false,
): EvaluatedPeriodicTask[] {
  return evaluatePeriodicTasks(groups, map, dateKey)
    .filter((item) => {
      if (item.status === "overdue" || item.status === "due" || item.status === "upcoming") return true;
      return includeNever && item.status === "never";
    })
    .sort((a, b) => {
      const pDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (pDiff !== 0) return pDiff;
      if (a.status === "overdue") return b.daysOverdue - a.daysOverdue;
      if (a.status === "upcoming") return (a.daysUntilDue ?? 99) - (b.daysUntilDue ?? 99);
      return a.spec.key.localeCompare(b.spec.key);
    });
}

/** Records a periodic task as completed on `dateKey` and computes the next due date. */
export function markPeriodicTaskDone(
  map: PeriodicTasksMap | undefined,
  key: string,
  dateKey: string,
  doneBy: string,
  intervalDays: number,
): PeriodicTasksMap {
  if (!parseDateKeyLocal(dateKey)) return { ...(map ?? {}) };
  const safeInterval =
    Number.isInteger(intervalDays) && intervalDays > 0 && intervalDays <= 365
      ? intervalDays
      : getDefaultIntervalForKey(key);
  const nextDueDate = addDaysLocal(dateKey, safeInterval);
  return {
    ...(map ?? {}),
    [key]: {
      lastDoneDate: dateKey,
      intervalDays: safeInterval,
      nextDueDate,
      lastDoneBy: doneBy.trim(),
    },
  };
}

/** Sets or clears a periodic task's `lastDoneDate` and recomputes `nextDueDate`. */
export function setPeriodicTaskLastDone(
  map: PeriodicTasksMap | undefined,
  key: string,
  lastDoneDate: string,
  doneBy: string,
  intervalDays: number,
): PeriodicTasksMap {
  const next = { ...(map ?? {}) };
  const cleanDate = lastDoneDate.trim();
  if (!cleanDate) {
    delete next[key];
    return next;
  }
  if (!parseDateKeyLocal(cleanDate)) return next;
  const safeInterval =
    Number.isInteger(intervalDays) && intervalDays > 0 && intervalDays <= 365
      ? intervalDays
      : getDefaultIntervalForKey(key);
  const prevBy = next[key]?.lastDoneBy ?? "";
  next[key] = {
    lastDoneDate: cleanDate,
    intervalDays: safeInterval,
    nextDueDate: addDaysLocal(cleanDate, safeInterval),
    lastDoneBy: doneBy.trim() || prevBy,
  };
  return next;
}

/** Formats all periodic tasks for inclusion in the Sanidad compliance report. */
export function formatPeriodicTasksReport(
  groups: ReadonlyArray<PeriodicGroupInput>,
  map: PeriodicTasksMap | undefined,
  dateKey: string,
): string[] {
  const evaluated = evaluatePeriodicTasks(groups, map, dateKey);
  if (evaluated.length === 0) return [];
  const lines: string[] = [];
  for (const groupId of PERIODIC_GROUP_ORDER) {
    const meta = PERIODIC_GROUP_META[groupId];
    const items = evaluated.filter((item) => item.spec.groupId === groupId);
    if (items.length === 0) continue;
    lines.push(`${meta.label.toUpperCase()}:`);
    for (const item of items) {
      const last = item.record?.lastDoneDate || "Sin registrar";
      const by = item.record?.lastDoneBy || "Sin firma";
      const next = item.record?.nextDueDate || "Sin programar";
      lines.push(`- ${item.spec.title} | Última: ${last} (${by}) | Próxima: ${next} | ${item.statusLabel}`);
    }
  }
  return lines;
}
