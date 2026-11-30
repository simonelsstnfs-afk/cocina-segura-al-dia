import {
  addDaysToDateKey,
  buildSanidadReport,
  type BuffetOpeningRecord,
  type CameraSpec,
  type ChecklistGroup,
  type FryerRecord,
  type JarsRecord,
  type KitchenConfig,
  type PeriodicTasksMap,
  type QualityRecord,
  type SavedShiftRecord,
  type ShiftId,
  type ShowCookingCleaningRecord,
} from "./appcc-data";

export interface AuditHistoryFilter {
  fromDate: string;
  toDate: string;
  shift: ShiftId | "todos";
  onlyIncidents: boolean;
  cameraQuery: string;
}

export interface EquipmentReincidence {
  equipmentName: string;
  count: number;
  lastDate: string;
  lastReading: string;
  severity: "alta" | "media";
}

export interface AuditHistorySummary {
  totalShifts: number;
  shiftsWithIncidents: number;
  totalOutOfRangeReadings: number;
  shiftsWithPhoto: number;
  uniqueDays: number;
}

function normalizeSearchText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function createDefaultAuditFilter(todayKey: string, daysBack = 30): AuditHistoryFilter {
  return {
    fromDate: todayKey ? addDaysToDateKey(todayKey, -daysBack) : "",
    toDate: todayKey,
    shift: "todos",
    onlyIncidents: false,
    cameraQuery: "",
  };
}

export function extractRecordDateKey(record: SavedShiftRecord): string {
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(record.fechaIso.trim());
  if (isoMatch?.[1]) return isoMatch[1];

  const esMatch = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(record.fecha);
  if (esMatch?.[1] && esMatch[2] && esMatch[3]) {
    const day = esMatch[1].padStart(2, "0");
    const month = esMatch[2].padStart(2, "0");
    return `${esMatch[3]}-${month}-${day}`;
  }
  return "";
}

export function extractEquipmentNameFromOutOfRange(entry: string): string {
  return entry.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

export function extractReadingFromOutOfRange(entry: string): string {
  const match = /\(([^)]*)\)\s*$/.exec(entry);
  return match?.[1]?.trim() ?? "";
}

export function recordHasIncident(record: SavedShiftRecord): boolean {
  return record.fueraDeRango.length > 0 || record.accion.trim().length > 0 || record.tieneFoto;
}

export function filterAuditHistory(
  history: ReadonlyArray<SavedShiftRecord>,
  filter: AuditHistoryFilter,
): SavedShiftRecord[] {
  const query = normalizeSearchText(filter.cameraQuery);
  const indexed = history
    .map((record, index) => ({ record, index, dateKey: extractRecordDateKey(record) }))
    .filter(({ record, dateKey }) => {
      if (filter.fromDate && (!dateKey || dateKey < filter.fromDate)) return false;
      if (filter.toDate && (!dateKey || dateKey > filter.toDate)) return false;
      if (filter.shift !== "todos" && record.turno !== filter.shift) return false;
      if (filter.onlyIncidents && !recordHasIncident(record)) return false;
      if (query) {
        const haystack = normalizeSearchText(
          `${record.fueraDeRango.join(" ")} ${record.accion} ${record.quien} ${record.fecha}`,
        );
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

  indexed.sort((a, b) => {
    const cmp = (b.record.fechaIso || b.dateKey).localeCompare(a.record.fechaIso || a.dateKey);
    if (cmp !== 0) return cmp;
    return b.index - a.index;
  });

  return indexed.map((entry) => entry.record);
}

export function computeEquipmentReincidence(
  history: ReadonlyArray<SavedShiftRecord>,
  referenceDateKey: string,
  windowDays: 7 | 30 = 30,
  minOccurrences = 2,
): EquipmentReincidence[] {
  const startDateKey = referenceDateKey ? addDaysToDateKey(referenceDateKey, -(windowDays - 1)) : "";
  const grouped = new Map<
    string,
    { equipmentName: string; count: number; lastDate: string; lastIso: string; lastReading: string }
  >();

  for (const record of history) {
    if (record.fueraDeRango.length === 0) continue;
    const dateKey = extractRecordDateKey(record);
    if (referenceDateKey) {
      if (!dateKey || dateKey < startDateKey || dateKey > referenceDateKey) continue;
    }

    for (const rawEntry of record.fueraDeRango) {
      const equipmentName = extractEquipmentNameFromOutOfRange(rawEntry);
      if (!equipmentName) continue;
      const key = normalizeSearchText(equipmentName);
      const reading = extractReadingFromOutOfRange(rawEntry);
      const sortStamp = record.fechaIso || dateKey;
      const existing = grouped.get(key);

      if (!existing) {
        grouped.set(key, {
          equipmentName,
          count: 1,
          lastDate: dateKey,
          lastIso: sortStamp,
          lastReading: reading,
        });
      } else {
        existing.count += 1;
        if (sortStamp >= existing.lastIso) {
          existing.lastDate = dateKey;
          existing.lastIso = sortStamp;
          existing.lastReading = reading || existing.lastReading;
        }
      }
    }
  }

  return Array.from(grouped.values())
    .filter((item) => item.count >= minOccurrences)
    .map((item) => ({
      equipmentName: item.equipmentName,
      count: item.count,
      lastDate: item.lastDate,
      lastReading: item.lastReading,
      severity: (item.count >= 3 ? "alta" : "media") as "alta" | "media",
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.lastDate !== a.lastDate) return b.lastDate.localeCompare(a.lastDate);
      return a.equipmentName.localeCompare(b.equipmentName, "es");
    });
}

export function summarizeAuditHistory(records: ReadonlyArray<SavedShiftRecord>): AuditHistorySummary {
  const days = new Set<string>();
  let shiftsWithIncidents = 0;
  let totalOutOfRangeReadings = 0;
  let shiftsWithPhoto = 0;

  for (const record of records) {
    const dateKey = extractRecordDateKey(record);
    if (dateKey) days.add(dateKey);
    if (record.fueraDeRango.length > 0 || record.accion.trim().length > 0) {
      shiftsWithIncidents += 1;
    }
    totalOutOfRangeReadings += record.fueraDeRango.length;
    if (record.tieneFoto) shiftsWithPhoto += 1;
  }

  return {
    totalShifts: records.length,
    shiftsWithIncidents,
    totalOutOfRangeReadings,
    shiftsWithPhoto,
    uniqueDays: days.size,
  };
}

export function buildAuditRangeReport(params: {
  records: SavedShiftRecord[];
  rangeLabel: string;
  currentTemps: Record<string, string>;
  fryers: FryerRecord[];
  fryerLimit: string;
  dateKey: string;
  jars: JarsRecord;
  quality?: QualityRecord | undefined;
  showCookingCleaning: ShowCookingCleaningRecord;
  teamHeader: string;
  buffetOpening?: BuffetOpeningRecord | undefined;
  periodicTasks?: PeriodicTasksMap | undefined;
  customGroups?: ChecklistGroup[] | undefined;
  customCameras?: ReadonlyArray<CameraSpec> | undefined;
  kitchenConfig?: KitchenConfig | undefined;
}): string {
  const chronologicalRecords = [...params.records].sort((a, b) =>
    (a.fechaIso || extractRecordDateKey(a)).localeCompare(b.fechaIso || extractRecordDateKey(b)),
  );

  const report = buildSanidadReport(
    chronologicalRecords,
    params.currentTemps,
    params.fryers,
    params.fryerLimit,
    params.dateKey,
    params.jars,
    params.quality,
    params.showCookingCleaning,
    params.teamHeader,
    params.buffetOpening,
    params.periodicTasks,
    params.customGroups,
    params.customCameras,
    params.kitchenConfig,
  );

  const lines = report.split("\n");
  lines.splice(
    1,
    0,
    `RANGO AUDITADO: ${params.rangeLabel} (${chronologicalRecords.length} turno(s) firmado(s))`,
  );
  return lines.join("\n");
}
