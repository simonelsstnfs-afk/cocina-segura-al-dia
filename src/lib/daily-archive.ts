import {
  CAMARAS,
  CHECKLIST_GROUPS,
  QUALITY_CHECKS,
  QUALITY_SHIFTS,
  SHIFT_LABELS,
  SHOW_COOKING_CLEANING_DAYS,
  calculateProgress,
  createEmptyBuffetOpening,
  createEmptyJars,
  createEmptyQuality,
  createEmptyShowCookingCleaning,
  evaluateTemperature,
  formatBuffetOpeningReport,
  formatFryerReport,
  formatJarsReport,
  formatPeriodicTasksReport,
  formatQualityReport,
  formatShowCookingReport,
  getGroupItemKey,
  getOutOfRangeCameras,
  getQualityOutOfRange,
  getQualityTemperatureSpecs,
  isPeriodicGroupId,
  normalizeBuffetOpening,
  normalizeFryers,
  normalizeJars,
  normalizePeriodicTasks,
  normalizeQuality,
  normalizeShowCookingCleaning,
  type BuffetOpeningRecord,
  type CameraSpec,
  type ChecklistGroup,
  type DailyDraft,
  type FryerRecord,
  type JarsRecord,
  type KitchenConfig,
  type PeriodicTasksMap,
  type QualityRecord,
  type SavedShiftRecord,
  type ShowCookingCleaningRecord,
} from "./appcc-data";
import { extractRecordDateKey } from "./audit-history";
import { isValidDateKey } from "./date-keys";
import {
  normalizeKitchenConfig,
  resolveCameras,
  resolveChecklistGroups,
} from "./kitchen-config";

export interface DailyRecordGroupSnapshot {
  id: string;
  shift: ChecklistGroup["shift"];
  title: string;
  items: Array<{
    key: string;
    title: string;
    done: boolean;
  }>;
}

export interface DailyArchiveRecord {
  dateKey: string;
  temps: Record<string, string>;
  checks: Record<string, boolean>;
  accion: string;
  quien: string;
  fotoNombre: string;
  fotoPath?: string | undefined;
  fryers: FryerRecord[];
  fryerLimit: string;
  jars: JarsRecord;
  quality: QualityRecord;
  buffetOpening: BuffetOpeningRecord;
  showCookingCleaning: ShowCookingCleaningRecord;
  ordersDone: Record<string, boolean>;
  periodicTasks: PeriodicTasksMap;
  camerasSnapshot: CameraSpec[];
  groupsSnapshot: DailyRecordGroupSnapshot[];
  progress: { completed: number; total: number; percent: number };
  outOfRange: string[];
  updatedBy?: string | undefined;
  updatedAt?: string | undefined;
}

function sanitizeTempsRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim() !== "") {
      result[k] = v.trim();
    }
  }
  return result;
}

function sanitizeChecksRecord(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === true) result[k] = true;
  }
  return result;
}

function sanitizeCamerasSnapshot(raw: unknown): CameraSpec[] {
  if (!Array.isArray(raw)) return CAMARAS.map((c) => ({ ...c }));
  const parsed: CameraSpec[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item["id"] === "string" ? item["id"].trim() : "";
    const name = typeof item["name"] === "string" ? item["name"].trim() : "";
    const min = Number(item["min"]);
    const max = Number(item["max"]);
    if (!id || !name || !Number.isFinite(min) || !Number.isFinite(max)) continue;
    parsed.push({ id, name, min, max });
  }
  return parsed.length > 0 ? parsed : CAMARAS.map((c) => ({ ...c }));
}

function sanitizeGroupsSnapshot(raw: unknown): DailyRecordGroupSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const list: DailyRecordGroupSnapshot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item["id"] === "string" ? item["id"].trim() : "";
    const title = typeof item["title"] === "string" ? item["title"].trim() : "";
    const rawShift = item["shift"];
    const shift: ChecklistGroup["shift"] =
      rawShift === "manana" ||
      rawShift === "tarde" ||
      rawShift === "cierre" ||
      rawShift === "personal"
        ? rawShift
        : "manana";
    if (!id || !title || !Array.isArray(item["items"])) continue;
    const items: DailyRecordGroupSnapshot["items"] = [];
    for (const sub of item["items"]) {
      if (!sub || typeof sub !== "object" || Array.isArray(sub)) continue;
      const row = sub as Record<string, unknown>;
      const key = typeof row["key"] === "string" ? row["key"].trim() : "";
      const label = typeof row["title"] === "string" ? row["title"].trim() : "";
      if (!key || !label) continue;
      items.push({ key, title: label, done: row["done"] === true });
    }
    list.push({ id, shift, title, items });
  }
  return list;
}

/** Builds a self-contained daily APPCC snapshot suitable for long-term PostgreSQL archiving. */
export function buildDailyArchiveSnapshot(
  draft: DailyDraft,
  options?: {
    updatedBy?: string | undefined;
    updatedAt?: string | undefined;
    cameras?: ReadonlyArray<CameraSpec> | undefined;
    groups?: ChecklistGroup[] | undefined;
  },
): DailyArchiveRecord {
  const effectiveConfig = draft.kitchenConfig
    ? normalizeKitchenConfig(draft.kitchenConfig)
    : undefined;
  const cameras = options?.cameras
    ? options.cameras.map((c) => ({ ...c }))
    : effectiveConfig
      ? resolveCameras(CAMARAS, effectiveConfig)
      : CAMARAS.map((c) => ({ ...c }));
  const groups =
    options?.groups ??
    (effectiveConfig ? resolveChecklistGroups(CHECKLIST_GROUPS, effectiveConfig) : CHECKLIST_GROUPS);

  const temps = sanitizeTempsRecord(draft.temps);
  const checks = sanitizeChecksRecord(draft.checks);
  const periodicTasks = normalizePeriodicTasks(draft.periodicTasks);
  const progress = calculateProgress(
    temps,
    checks,
    periodicTasks,
    draft.dateKey,
    groups,
    cameras,
  );
  const outOfRange = [
    ...getOutOfRangeCameras(temps, cameras),
    ...getQualityOutOfRange(draft.quality, cameras, effectiveConfig),
  ].map((item) => `${item.camera.name} (${item.value}°C)`);

  const groupsSnapshot: DailyRecordGroupSnapshot[] = groups
    .filter((g) => !isPeriodicGroupId(g.id))
    .map((group) => ({
      id: group.id,
      shift: group.shift,
      title: group.title,
      items: group.items.map((title, idx) => {
        const key = getGroupItemKey(group, idx);
        return {
          key,
          title,
          done: Boolean(checks[key]),
        };
      }),
    }));

  const fotoPath =
    typeof draft.fotoDataUrl === "string" && draft.fotoDataUrl.startsWith("/api/uploads/")
      ? draft.fotoDataUrl
      : undefined;

  return {
    dateKey: draft.dateKey,
    temps,
    checks,
    accion: draft.accion.trim(),
    quien: draft.quien.trim(),
    fotoNombre: draft.fotoNombre.trim(),
    ...(fotoPath ? { fotoPath } : {}),
    fryers: draft.fryers.map((f) => ({ ...f })),
    fryerLimit: draft.fryerLimit || "20",
    jars: { ...draft.jars },
    quality: normalizeQuality(draft.quality),
    buffetOpening: normalizeBuffetOpening(draft.buffetOpening),
    showCookingCleaning: { ...draft.showCookingCleaning },
    ordersDone: sanitizeChecksRecord(draft.ordersDone),
    periodicTasks,
    camerasSnapshot: cameras,
    groupsSnapshot,
    progress,
    outOfRange,
    ...(options?.updatedBy ? { updatedBy: options.updatedBy } : {}),
    ...(options?.updatedAt ? { updatedAt: options.updatedAt } : {}),
  };
}

/** Returns true when a daily snapshot contains actual operational entries recorded by staff. */
export function hasDailyArchiveActivity(record: DailyArchiveRecord): boolean {
  if (Object.values(record.temps).some((v) => v.trim() !== "")) return true;
  if (Object.values(record.checks).some(Boolean)) return true;
  if (record.accion.trim() !== "" || record.fotoNombre.trim() !== "" || Boolean(record.fotoPath)) {
    return true;
  }
  if (record.fryers.some((f) => f.filtered || f.polars.trim() !== "")) return true;
  if (Object.values(record.ordersDone).some(Boolean)) return true;

  for (const shift of QUALITY_SHIFTS) {
    const q = record.quality[shift.id];
    if (
      q.customerFood ||
      q.staffFood ||
      q.buffetSetup ||
      q.coldTemp.trim() !== "" ||
      q.hotTemp.trim() !== "" ||
      (q.customChecks && Object.values(q.customChecks).some(Boolean))
    ) {
      return true;
    }
  }

  const b = record.buffetOpening;
  if (
    b.lunchOk ||
    b.dinnerOk ||
    b.poolBarOk ||
    b.staffBreakfastOk ||
    b.staffLunchOk ||
    b.staffDinnerOk
  ) {
    return true;
  }

  return false;
}

/** Validates and normalizes an untrusted JSON payload into a `DailyArchiveRecord`. */
export function normalizeDailyArchiveRecord(raw: unknown): DailyArchiveRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const dateKey = typeof row["dateKey"] === "string" ? row["dateKey"].trim() : "";
  if (!isValidDateKey(dateKey)) return null;

  const camerasSnapshot = sanitizeCamerasSnapshot(row["camerasSnapshot"]);
  const temps = sanitizeTempsRecord(row["temps"]);
  const checks = sanitizeChecksRecord(row["checks"]);
  const rawProgress = row["progress"] as Record<string, unknown> | undefined;
  const completed =
    rawProgress && Number.isFinite(Number(rawProgress["completed"]))
      ? Number(rawProgress["completed"])
      : 0;
  const total =
    rawProgress && Number.isFinite(Number(rawProgress["total"])) ? Number(rawProgress["total"]) : 0;
  const percent =
    rawProgress && Number.isFinite(Number(rawProgress["percent"]))
      ? Number(rawProgress["percent"])
      : total > 0
        ? Math.round((completed / total) * 100)
        : 0;

  const rawFotoPath = typeof row["fotoPath"] === "string" ? row["fotoPath"].trim() : "";
  const fotoPath = rawFotoPath.startsWith("/api/uploads/") ? rawFotoPath : undefined;

  return {
    dateKey,
    temps,
    checks,
    accion: typeof row["accion"] === "string" ? row["accion"].trim() : "",
    quien: typeof row["quien"] === "string" ? row["quien"].trim() : "",
    fotoNombre: typeof row["fotoNombre"] === "string" ? row["fotoNombre"].trim() : "",
    ...(fotoPath ? { fotoPath } : {}),
    fryers: normalizeFryers(row["fryers"]),
    fryerLimit: typeof row["fryerLimit"] === "string" && row["fryerLimit"].trim() ? row["fryerLimit"] : "20",
    jars: row["jars"] ? normalizeJars(row["jars"]) : createEmptyJars(),
    quality: row["quality"] ? normalizeQuality(row["quality"]) : createEmptyQuality(),
    buffetOpening: row["buffetOpening"]
      ? normalizeBuffetOpening(row["buffetOpening"])
      : createEmptyBuffetOpening(),
    showCookingCleaning: row["showCookingCleaning"]
      ? normalizeShowCookingCleaning(row["showCookingCleaning"])
      : createEmptyShowCookingCleaning(),
    ordersDone: sanitizeChecksRecord(row["ordersDone"]),
    periodicTasks: normalizePeriodicTasks(row["periodicTasks"]),
    camerasSnapshot,
    groupsSnapshot: sanitizeGroupsSnapshot(row["groupsSnapshot"]),
    progress: { completed, total, percent },
    outOfRange: Array.isArray(row["outOfRange"]) ? row["outOfRange"].map(String) : [],
    ...(typeof row["updatedBy"] === "string" && row["updatedBy"].trim()
      ? { updatedBy: row["updatedBy"].trim() }
      : {}),
    ...(typeof row["updatedAt"] === "string" && row["updatedAt"].trim()
      ? { updatedAt: row["updatedAt"].trim() }
      : {}),
  };
}

function getEffectiveDayCameras(
  daily: DailyArchiveRecord | undefined,
  dayShifts: ReadonlyArray<SavedShiftRecord>,
  config?: KitchenConfig,
): CameraSpec[] {
  if (daily?.camerasSnapshot && daily.camerasSnapshot.length > 0) {
    return daily.camerasSnapshot;
  }
  return config ? resolveCameras(CAMARAS, config) : CAMARAS;
}

function getEffectiveDayTemps(
  daily: DailyArchiveRecord | undefined,
  dayShifts: ReadonlyArray<SavedShiftRecord>,
): Record<string, string> {
  if (daily && Object.keys(daily.temps).length > 0) return daily.temps;
  for (let i = dayShifts.length - 1; i >= 0; i -= 1) {
    const t = dayShifts[i]?.temps;
    if (t && Object.keys(t).length > 0) return t;
  }
  return daily?.temps ?? {};
}

/**
 * Generates an on-demand chronological APPCC audit report covering both auto-archived
 * daily records and signed shift snapshots for a selected date range, without mixing
 * unrelated live screen data from today.
 */
export function buildOnDemandSanidadReport(params: {
  dailyRecords: ReadonlyArray<DailyArchiveRecord>;
  shiftRecords: ReadonlyArray<SavedShiftRecord>;
  rangeLabel: string;
  teamHeader: string;
  kitchenConfig?: KitchenConfig | undefined;
}): string {
  const dailyByDate = new Map<string, DailyArchiveRecord>();
  for (const d of params.dailyRecords) {
    dailyByDate.set(d.dateKey, d);
  }

  const shiftsByDate = new Map<string, SavedShiftRecord[]>();
  for (const s of params.shiftRecords) {
    const dk = extractRecordDateKey(s);
    if (!dk) continue;
    const list = shiftsByDate.get(dk) ?? [];
    list.push(s);
    shiftsByDate.set(dk, list);
  }

  const allDates = Array.from(new Set([...dailyByDate.keys(), ...shiftsByDate.keys()])).sort();
  const config = params.kitchenConfig;
  const hotelOps = config?.hotelOps;
  const fallbackGroups = config ? resolveChecklistGroups(CHECKLIST_GROUPS, config) : CHECKLIST_GROUPS;

  const lines: string[] = [
    `INFORME APPCC COCINA - ${params.teamHeader}`,
    `PERIODO AUDITADO: ${params.rangeLabel}`,
    `Días con registro: ${allDates.length} | Turnos firmados: ${params.shiftRecords.length}`,
    `Generado: ${new Date().toLocaleString("es-ES")}`,
    "============================================================",
  ];

  if (allDates.length === 0) {
    lines.push("", "No existen registros recopilados en el rango de fechas seleccionado.");
    return lines.join("\n");
  }

  for (const dateKey of allDates) {
    const daily = dailyByDate.get(dateKey);
    const dayShifts = [...(shiftsByDate.get(dateKey) ?? [])].sort((a, b) =>
      (a.fechaIso || a.fecha).localeCompare(b.fechaIso || b.fecha),
    );
    const latestShift = dayShifts[dayShifts.length - 1];
    const dayCameras = getEffectiveDayCameras(daily, dayShifts, config);
    const dayTemps = getEffectiveDayTemps(daily, dayShifts);

    lines.push("", `=== DÍA ${dateKey} ===`);

    if (dayShifts.length === 0) {
      lines.push(
        `Estado diario: Recopilado automáticamente (${daily?.progress.percent ?? 0}% completado · Sin firma manual)`,
      );
    } else {
      lines.push("TURNOS FIRMADOS:");
      for (const r of dayShifts) {
        const incidencias =
          r.fueraDeRango.length > 0 ? ` | FUERA DE RANGO: ${r.fueraDeRango.join(", ")}` : "";
        const foto = r.tieneFoto ? ` | Foto: ${r.fotoNombre || "Adjunta"}` : "";
        const accion = r.accion.trim() ? ` | Acción: ${r.accion.trim()}` : "";
        const cuenta = r.cuenta?.trim() ? ` | Cuenta: ${r.cuenta.trim()}` : "";
        lines.push(
          `- ${r.fecha || r.fechaIso} | Turno ${SHIFT_LABELS[r.turno]} | ${r.quien} | ${r.progreso}${cuenta}${incidencias}${foto}${accion}`,
        );
      }
    }

    lines.push("TEMPERATURAS DE CÁMARAS Y EQUIPOS:");
    for (const cam of dayCameras) {
      const raw = dayTemps[cam.id]?.trim() ?? "";
      const status = evaluateTemperature(raw, cam.min, cam.max);
      const badge = status === "ok" ? "OK" : status === "fuera" ? "FUERA" : "PENDIENTE";
      lines.push(`- ${cam.name} (${cam.min} a ${cam.max}°C): ${raw ? `${raw}°C` : "--"} [${badge}]`);
    }

    const dayQuality = daily?.quality ?? latestShift?.quality;
    if (dayQuality) {
      lines.push(...formatQualityReport(dayQuality, dayCameras, config));
    }

    const dayOpening = daily?.buffetOpening ?? latestShift?.buffetOpening;
    if (dayOpening) {
      lines.push(...formatBuffetOpeningReport(dayOpening, config));
    }

    const dayFryers = daily?.fryers ?? latestShift?.fryers ?? [];
    const dayFryerLimit = daily?.fryerLimit ?? latestShift?.fryerLimit ?? "20";
    if (dayFryers.length > 0 && (!hotelOps || hotelOps.showFryers)) {
      lines.push("FREIDORAS Y ACEITES:", ...formatFryerReport(dayFryers, dayFryerLimit, dateKey, config));
    }

    const dayAccion = daily?.accion || dayShifts.map((s) => s.accion.trim()).filter(Boolean).join(" / ");
    const dayFoto =
      daily?.fotoNombre ||
      dayShifts
        .map((s) => (s.tieneFoto ? s.fotoNombre || "Adjunta" : ""))
        .filter(Boolean)
        .join(", ");
    if (dayAccion || dayFoto) {
      lines.push(
        `INCIDENCIAS Y EVIDENCIA: ${dayAccion || "Sin nota escrita"}${dayFoto ? ` | Foto: ${dayFoto}` : ""}`,
      );
    }

    if (daily && daily.groupsSnapshot.length > 0) {
      lines.push("CONTROLES DIARIOS DE LIMPIEZA Y PERSONAL:");
      for (const group of daily.groupsSnapshot) {
        const doneCount = group.items.filter((i) => i.done).length;
        const pendingItems = group.items.filter((i) => !i.done).map((i) => i.title);
        lines.push(
          `- ${group.title}: ${doneCount}/${group.items.length} OK${
            pendingItems.length > 0 ? ` (Pendiente: ${pendingItems.slice(0, 3).join("; ")}${pendingItems.length > 3 ? "…" : ""})` : ""
          }`,
        );
      }
    }

    const dayJars = daily?.jars ?? latestShift?.jars;
    if (dayJars) {
      lines.push("BOTES DE ESPECIAS Y OTROS:", ...formatJarsReport(dayJars, dateKey));
    }

    const dayShowCooking = daily?.showCookingCleaning ?? latestShift?.showCookingCleaning;
    if (dayShowCooking && (!hotelOps || hotelOps.showShowCooking)) {
      const intervalLabel = hotelOps?.showCookingIntervalDays ?? SHOW_COOKING_CLEANING_DAYS;
      lines.push(
        `SHOW COOKING (CADA ${intervalLabel} DÍAS):`,
        ...formatShowCookingReport(dayShowCooking, dateKey),
      );
    }

    const dayPeriodic = daily?.periodicTasks ?? latestShift?.periodicTasks;
    if (dayPeriodic && Object.keys(dayPeriodic).length > 0) {
      lines.push("TAREAS PERIÓDICAS:", ...formatPeriodicTasksReport(fallbackGroups, dayPeriodic, dateKey));
    }
  }

  return lines.join("\n");
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an Excel-friendly UTF-8 CSV (BOM included) with one row per archived day
 * containing exact temperature readings, buffet quality, fryers, checklists, and sign-offs.
 */
export function buildOnDemandSanidadCsv(params: {
  dailyRecords: ReadonlyArray<DailyArchiveRecord>;
  shiftRecords: ReadonlyArray<SavedShiftRecord>;
  kitchenConfig?: KitchenConfig | undefined;
}): string {
  const dailyByDate = new Map<string, DailyArchiveRecord>();
  for (const d of params.dailyRecords) {
    dailyByDate.set(d.dateKey, d);
  }
  const shiftsByDate = new Map<string, SavedShiftRecord[]>();
  for (const s of params.shiftRecords) {
    const dk = extractRecordDateKey(s);
    if (!dk) continue;
    const list = shiftsByDate.get(dk) ?? [];
    list.push(s);
    shiftsByDate.set(dk, list);
  }

  const allDates = Array.from(new Set([...dailyByDate.keys(), ...shiftsByDate.keys()])).sort();
  const header = [
    "Fecha",
    "Progreso",
    "Turnos Firmados",
    "Firmantes",
    "Cámaras Medidas",
    "Fuera de Rango",
    "Lecturas Cámaras (°C)",
    "Calidad Bufets",
    "Freidoras y Polares",
    "Tareas Diarias (OK/Total)",
    "Acción Correctiva",
    "Foto Evidencia",
  ];

  const rows: string[] = [header.map(escapeCsvCell).join(",")];

  for (const dateKey of allDates) {
    const daily = dailyByDate.get(dateKey);
    const dayShifts = shiftsByDate.get(dateKey) ?? [];
    const latestShift = dayShifts[dayShifts.length - 1];
    const cameras = getEffectiveDayCameras(daily, dayShifts, params.kitchenConfig);
    const temps = getEffectiveDayTemps(daily, dayShifts);

    const measuredCount = cameras.filter((c) => (temps[c.id]?.trim() ?? "") !== "").length;
    const tempListText = cameras
      .map((c) => {
        const val = temps[c.id]?.trim();
        return val ? `${c.name}: ${val}°C` : "";
      })
      .filter(Boolean)
      .join(" | ");

    const outOfRange =
      daily && daily.outOfRange.length > 0
        ? daily.outOfRange
        : Array.from(new Set(dayShifts.flatMap((s) => s.fueraDeRango)));

    const quality = daily?.quality ?? latestShift?.quality;
    const qualitySummary = quality
      ? QUALITY_SHIFTS.map((s) => {
          const row = quality[s.id];
          const checksOk = QUALITY_CHECKS.filter((c) => row[c.id]).length;
          const cold = row.coldTemp ? `F:${row.coldTemp}°C` : "F:--";
          const hot = row.hotTemp ? `C:${row.hotTemp}°C` : "C:--";
          return `${s.label}(${checksOk}/3,${cold},${hot})`;
        }).join(" | ")
      : "";

    const fryers = daily?.fryers ?? latestShift?.fryers ?? [];
    const fryersText = fryers
      .map((f) => `${f.name}:${f.filtered ? "Filtrada" : "Pend."}${f.polars ? `(${f.polars}%)` : ""}`)
      .join(" | ");

    let tasksOk = 0;
    let tasksTotal = 0;
    if (daily) {
      for (const g of daily.groupsSnapshot) {
        tasksTotal += g.items.length;
        tasksOk += g.items.filter((i) => i.done).length;
      }
    }

    const progressLabel =
      daily?.progress.total
        ? `${daily.progress.percent}%`
        : latestShift?.progreso ?? "";

    const signedShiftsText =
      dayShifts.length > 0
        ? dayShifts.map((s) => SHIFT_LABELS[s.turno]).join(" + ")
        : "Solo archivo automático";
    const signersText = Array.from(new Set(dayShifts.map((s) => s.quien).filter(Boolean))).join(" / ");
    const actionText =
      daily?.accion || dayShifts.map((s) => s.accion.trim()).filter(Boolean).join(" / ");
    const fotoText =
      daily?.fotoNombre ||
      dayShifts
        .map((s) => (s.tieneFoto ? s.fotoNombre || "Adjunta" : ""))
        .filter(Boolean)
        .join(", ");

    rows.push(
      [
        dateKey,
        progressLabel,
        signedShiftsText,
        signersText,
        `${measuredCount}/${cameras.length}`,
        outOfRange.join(" | ") || "Ninguna",
        tempListText,
        qualitySummary,
        fryersText,
        tasksTotal > 0 ? `${tasksOk}/${tasksTotal}` : "",
        actionText,
        fotoText,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return `\uFEFF${rows.join("\r\n")}`;
}
