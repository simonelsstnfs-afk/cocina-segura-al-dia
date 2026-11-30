import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck2,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  FilterX,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  SHIFT_LABELS,
  addDaysToDateKey,
  type CameraSpec,
  type ChecklistGroup,
  type DailyDraft,
  type KitchenConfig,
  type SavedShiftRecord,
  type ShiftId,
} from "@/lib/appcc-data";
import {
  computeEquipmentReincidence,
  createDefaultAuditFilter,
  extractRecordDateKey,
  filterAuditHistory,
  summarizeAuditHistory,
  type AuditHistoryFilter,
} from "@/lib/audit-history";
import {
  buildDailyArchiveSnapshot,
  hasDailyArchiveActivity,
  type DailyArchiveRecord,
} from "@/lib/daily-archive";
import { fetchKitchenDailyRecords } from "@/lib/kitchen-sync";

interface AppccAuditHistoryViewProps {
  kitchenId: string;
  currentDraft: DailyDraft;
  history: SavedShiftRecord[];
  todayKey: string;
  isMainAdmin: boolean;
  cameras?: ReadonlyArray<CameraSpec> | undefined;
  groups?: ChecklistGroup[] | undefined;
  kitchenConfig?: KitchenConfig | undefined;
  onBack: () => void;
  onExportRange: (
    records: SavedShiftRecord[],
    rangeLabel: string,
    fileSuffix: string,
    dailyRecords?: DailyArchiveRecord[],
    format?: "txt" | "csv",
  ) => void;
}

export function AppccAuditHistoryView({
  kitchenId,
  currentDraft,
  history,
  todayKey,
  isMainAdmin,
  cameras,
  groups,
  kitchenConfig: _kitchenConfig,
  onBack,
  onExportRange,
}: AppccAuditHistoryViewProps) {
  const [filter, setFilter] = useState<AuditHistoryFilter>(() =>
    createDefaultAuditFilter(todayKey, 30),
  );
  const [reincidenceWindow, setReincidenceWindow] = useState<7 | 30>(30);
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; title: string } | null>(null);
  const [remoteDailyRecords, setRemoteDailyRecords] = useState<DailyArchiveRecord[]>([]);
  const [remoteShiftRecords, setRemoteShiftRecords] = useState<SavedShiftRecord[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);

  useEffect(() => {
    if (!previewPhoto || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPreviewPhoto(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewPhoto]);

  useEffect(() => {
    if (!kitchenId || import.meta.env.MODE === "test") return;
    let cancelled = false;
    setLoadingRemote(true);
    void fetchKitchenDailyRecords(kitchenId, {
      from: filter.fromDate || undefined,
      to: filter.toDate || undefined,
    })
      .then((res) => {
        if (cancelled) return;
        setRemoteDailyRecords(res.dailyRecords);
        setRemoteShiftRecords(res.shiftRecords);
      })
      .catch(() => {
        // Keep local history + live snapshot on offline fallback
      })
      .finally(() => {
        if (!cancelled) setLoadingRemote(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filter.fromDate, filter.toDate, kitchenId]);

  const mergedHistory = useMemo(() => {
    const map = new Map<string, SavedShiftRecord>();
    for (const r of remoteShiftRecords) map.set(r.id, r);
    for (const r of history) map.set(r.id, r);
    return Array.from(map.values());
  }, [history, remoteShiftRecords]);

  const todaySnapshot = useMemo(
    () => buildDailyArchiveSnapshot(currentDraft, { cameras, groups }),
    [cameras, currentDraft, groups],
  );

  const mergedDailyRecords = useMemo(() => {
    const byDate = new Map<string, DailyArchiveRecord>();
    for (const item of remoteDailyRecords) {
      byDate.set(item.dateKey, item);
    }
    if (todaySnapshot.dateKey && hasDailyArchiveActivity(todaySnapshot)) {
      byDate.set(todaySnapshot.dateKey, todaySnapshot);
    }
    return Array.from(byDate.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [remoteDailyRecords, todaySnapshot]);

  const reincidenceList = useMemo(
    () => computeEquipmentReincidence(mergedHistory, todayKey, reincidenceWindow),
    [mergedHistory, todayKey, reincidenceWindow],
  );

  const filteredRecords = useMemo(
    () => filterAuditHistory(mergedHistory, filter),
    [mergedHistory, filter],
  );

  const filteredDailyRecords = useMemo(() => {
    const query = filter.cameraQuery.trim().toLowerCase();
    return mergedDailyRecords.filter((day) => {
      if (filter.fromDate && day.dateKey < filter.fromDate) return false;
      if (filter.toDate && day.dateKey > filter.toDate) return false;
      const hasIncident =
        day.outOfRange.length > 0 ||
        day.accion.trim().length > 0 ||
        Boolean(day.fotoNombre || day.fotoPath);
      if (filter.onlyIncidents && !hasIncident) return false;
      if (query) {
        const haystack = `${day.dateKey} ${day.outOfRange.join(" ")} ${day.accion} ${day.quien} ${day.camerasSnapshot.map((c) => c.name).join(" ")}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [filter.cameraQuery, filter.fromDate, filter.onlyIncidents, filter.toDate, mergedDailyRecords]);

  const signedDatesInFilter = useMemo(
    () => new Set(filteredRecords.map((r) => extractRecordDateKey(r)).filter(Boolean)),
    [filteredRecords],
  );

  const summary = useMemo(() => summarizeAuditHistory(filteredRecords), [filteredRecords]);

  const applyPreset = (preset: "hoy" | "7d" | "30d" | "mes" | "todo") => {
    if (preset === "todo") {
      setFilter((prev) => ({ ...prev, fromDate: "", toDate: "" }));
      return;
    }
    if (!todayKey) return;
    if (preset === "hoy") {
      setFilter((prev) => ({ ...prev, fromDate: todayKey, toDate: todayKey }));
      return;
    }
    if (preset === "mes") {
      setFilter((prev) => ({ ...prev, fromDate: `${todayKey.slice(0, 7)}-01`, toDate: todayKey }));
      return;
    }
    const days = preset === "7d" ? 6 : 29;
    setFilter((prev) => ({
      ...prev,
      fromDate: addDaysToDateKey(todayKey, -days),
      toDate: todayKey,
    }));
  };

  const resetFilters = () => {
    setFilter({
      fromDate: "",
      toDate: "",
      shift: "todos",
      onlyIncidents: false,
      cameraQuery: "",
    });
  };

  const buildRangeLabel = () => {
    const parts: string[] = [];
    if (filter.fromDate || filter.toDate) {
      parts.push(`${filter.fromDate || "Inicio"} a ${filter.toDate || "Hoy"}`);
    } else {
      parts.push("Todo el histórico");
    }
    if (filter.shift !== "todos") parts.push(`Turno ${SHIFT_LABELS[filter.shift]}`);
    if (filter.onlyIncidents) parts.push("Solo incidencias");
    if (filter.cameraQuery.trim()) parts.push(`Filtro "${filter.cameraQuery.trim()}"`);
    return parts.join(" · ");
  };

  const buildFileSuffix = () => {
    if (filter.fromDate && filter.toDate) return `${filter.fromDate}_a_${filter.toDate}`;
    if (filter.fromDate) return `desde_${filter.fromDate}`;
    if (filter.toDate) return `hasta_${filter.toDate}`;
    return `historico-${todayKey || "cocina"}`;
  };

  const shifts: Array<{ id: ShiftId | "todos"; label: string }> = [
    { id: "todos", label: "Todos" },
    { id: "manana", label: "Mañana" },
    { id: "tarde", label: "Tarde" },
    { id: "cierre", label: "Cierre" },
  ];

  return (
    <div className="space-y-3">
      <section className="appcc-card flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
          >
            <ArrowLeft className="size-3.5" />
            Control
          </button>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-primary">
              HISTÓRICO Y AUDITORÍA SANIDAD
            </h1>
            <p className="text-xs text-muted-foreground">
              Registros firmados, incidencias, fotos y equipos reincidentes
            </p>
          </div>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-foreground">
          {history.length} firma{history.length === 1 ? "" : "s"}
        </span>
      </section>

      <section className="appcc-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-1.5">
            <AlertTriangle className="size-4 shrink-0 text-amber-600" />
            REINCIDENCIA DE EQUIPOS
          </h2>
          <div className="inline-flex rounded-lg bg-secondary p-0.5">
            {([7, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setReincidenceWindow(days)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                  reincidenceWindow === days
                    ? "bg-primary text-primary-foreground"
                    : "text-secondary-foreground hover:text-foreground"
                }`}
              >
                {days} días
              </button>
            ))}
          </div>
        </div>

        {reincidenceList.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-status-ok/30 bg-status-ok-bg px-3 py-2.5 text-xs font-semibold text-status-ok">
            <CheckCircle2 className="size-4 shrink-0" />
            Sin equipos reincidentes (2+ salidas de rango) en los últimos {reincidenceWindow} días.
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[11px] text-muted-foreground">
              Toca un equipo reincidente para filtrar todos sus registros e incidencias:
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {reincidenceList.map((item) => (
                <button
                  key={item.equipmentName}
                  type="button"
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      cameraQuery: item.equipmentName,
                      onlyIncidents: true,
                    }))
                  }
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                    item.severity === "alta"
                      ? "border-destructive/40 bg-destructive/10 hover:bg-destructive/15"
                      : "border-warning/40 bg-warning/15 hover:bg-warning/25"
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block truncate text-xs font-extrabold text-foreground">
                      {item.equipmentName}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      Última: {item.lastDate || "Sin fecha"}
                      {item.lastReading ? ` (${item.lastReading})` : ""}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                      item.severity === "alta"
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-warning text-warning-foreground"
                    }`}
                  >
                    {item.count} veces
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="appcc-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0">FILTROS DE INSPECCIÓN</h2>
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: "hoy", label: "Hoy" },
                { id: "7d", label: "7 días" },
                { id: "mes", label: "Este mes" },
                { id: "30d", label: "30 días" },
                { id: "todo", label: "Todo" },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground hover:bg-accent"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-muted-foreground">Desde</span>
            <input
              type="date"
              value={filter.fromDate}
              onChange={(e) => setFilter((prev) => ({ ...prev, fromDate: e.target.value }))}
              className="appcc-input py-1.5 text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-muted-foreground">Hasta</span>
            <input
              type="date"
              value={filter.toDate}
              onChange={(e) => setFilter((prev) => ({ ...prev, toDate: e.target.value }))}
              className="appcc-input py-1.5 text-xs"
            />
          </label>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {shifts.map((shift) => (
            <button
              key={shift.id}
              type="button"
              onClick={() => setFilter((prev) => ({ ...prev, shift: shift.id }))}
              className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                filter.shift === shift.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground hover:bg-accent"
              }`}
            >
              {shift.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={filter.cameraQuery}
              onChange={(e) => setFilter((prev) => ({ ...prev, cameraQuery: e.target.value }))}
              placeholder="Buscar cámara, incidencia o firmante…"
              className="appcc-input py-1.5 pl-8 text-xs"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-bold text-foreground">
            <input
              type="checkbox"
              checked={filter.onlyIncidents}
              onChange={(e) => setFilter((prev) => ({ ...prev, onlyIncidents: e.target.checked }))}
              className="size-3.5 accent-primary"
            />
            Solo incidencias
          </label>
        </div>

        <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-muted/40 p-2 text-center text-xs">
          <div>
            <span className="block font-mono text-sm font-extrabold text-foreground">
              {filteredDailyRecords.length}
            </span>
            <span className="text-[10px] text-muted-foreground">Días</span>
          </div>
          <div>
            <span className="block font-mono text-sm font-extrabold text-foreground">
              {summary.totalShifts}
            </span>
            <span className="text-[10px] text-muted-foreground">Firmas</span>
          </div>
          <div>
            <span className="block font-mono text-sm font-extrabold text-destructive">
              {summary.shiftsWithIncidents}
            </span>
            <span className="text-[10px] text-muted-foreground">Incidencias</span>
          </div>
          <div>
            <span className="block font-mono text-sm font-extrabold text-primary">
              {summary.shiftsWithPhoto}
            </span>
            <span className="text-[10px] text-muted-foreground">Con foto</span>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={filteredRecords.length === 0 && filteredDailyRecords.length === 0}
            onClick={() =>
              onExportRange(
                filteredRecords,
                buildRangeLabel(),
                buildFileSuffix(),
                filteredDailyRecords,
                "txt",
              )
            }
            className="appcc-btn-report flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <FileText className="size-4 shrink-0" />
            INFORME SANIDAD (.TXT)
          </button>

          <button
            type="button"
            disabled={filteredRecords.length === 0 && filteredDailyRecords.length === 0}
            onClick={() =>
              onExportRange(
                filteredRecords,
                buildRangeLabel(),
                buildFileSuffix(),
                filteredDailyRecords,
                "csv",
              )
            }
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-xs font-extrabold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
          >
            <Download className="size-4 shrink-0" />
            DATOS EXCEL / TABLA (.CSV)
          </button>
        </div>

        {loadingRemote && (
          <p className="text-center text-[11px] font-medium text-muted-foreground">
            Sincronizando archivo diario desde PostgreSQL…
          </p>
        )}
      </section>

      {filteredDailyRecords.length > 0 && (
        <section className="appcc-card space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="appcc-section-title m-0 flex items-center gap-1.5">
              <CalendarCheck2 className="size-4 shrink-0 text-primary" />
              ARCHIVO DIARIO AUTOMÁTICO ({filteredDailyRecords.length})
            </h2>
            <span className="text-[11px] text-muted-foreground">Lecturas °C + tareas</span>
          </div>
          <div className="divide-y divide-border rounded-xl border border-border/80 bg-card px-3">
            {filteredDailyRecords.slice(0, 31).map((day) => {
              const measuredTemps = day.camerasSnapshot.filter(
                (cam) => (day.temps[cam.id]?.trim() ?? "") !== "",
              ).length;
              const isSigned = signedDatesInFilter.has(day.dateKey);
              return (
                <div
                  key={day.dateKey}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-extrabold text-foreground">{day.dateKey}</span>
                    <span className="ml-2 text-[11px] text-muted-foreground">
                      {measuredTemps}/{day.camerasSnapshot.length} cámaras · {day.progress.percent}%
                    </span>
                    {day.outOfRange.length > 0 && (
                      <span className="ml-2 text-[11px] font-bold text-destructive">
                        ({day.outOfRange.length} fuera rango)
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      isSigned
                        ? "bg-status-ok-bg text-status-ok"
                        : "bg-secondary text-secondary-foreground"
                    }`}
                  >
                    {isSigned ? "Firmado ✓" : "Archivo automático"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-2.5">
        {filteredRecords.length === 0 ? (
          <div className="appcc-card space-y-2 text-center">
            <p className="text-xs font-semibold text-muted-foreground">
              {history.length === 0
                ? "Todavía no hay turnos firmados en el histórico."
                : "No hay turnos que coincidan con los filtros actuales."}
            </p>
            {history.length > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
              >
                <FilterX className="size-3.5" />
                Mostrar todo el histórico
              </button>
            )}
          </div>
        ) : (
          filteredRecords.map((record) => {
            const hasOutOfRange = record.fueraDeRango.length > 0;
            return (
              <article key={record.id} className="appcc-card space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-primary px-2 py-0.5 text-[10px] font-extrabold uppercase text-primary-foreground">
                        {SHIFT_LABELS[record.turno]}
                      </span>
                      <span className="text-xs font-extrabold text-foreground">{record.quien}</span>
                      <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
                        {record.progreso}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {record.fecha || record.fechaIso}
                      {isMainAdmin && record.cuenta ? ` · Cuenta: ${record.cuenta}` : ""}
                    </p>
                  </div>
                  {record.tieneFoto && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-secondary-foreground">
                      <Camera className="size-3" />
                      Foto
                    </span>
                  )}
                </div>

                {hasOutOfRange && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs">
                    <p className="flex items-center gap-1 font-extrabold text-destructive">
                      <ShieldAlert className="size-3.5 shrink-0" />
                      Temperaturas fuera de rango:
                    </p>
                    <p className="mt-0.5 text-[11px] text-foreground">
                      {record.fueraDeRango.join(" · ")}
                    </p>
                  </div>
                )}

                {record.accion.trim() && (
                  <div className="rounded-lg border border-border bg-muted/35 px-2.5 py-2 text-xs">
                    <span className="font-bold text-foreground">Medida correctiva: </span>
                    <span className="text-muted-foreground">{record.accion}</span>
                  </div>
                )}

                {record.fotoDataUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPhoto({
                        src: record.fotoDataUrl ?? "",
                        title: `${SHIFT_LABELS[record.turno]} · ${record.fecha} — ${record.fotoNombre || "Evidencia"}`,
                      })
                    }
                    className="block w-full overflow-hidden rounded-xl border border-border bg-muted/40 p-1.5 text-left hover:border-primary/50"
                  >
                    <img
                      src={record.fotoDataUrl}
                      alt={record.fotoNombre || "Foto de incidencia"}
                      className="max-h-36 w-full rounded-lg object-cover"
                    />
                    <span className="mt-1 block truncate text-[11px] font-semibold text-primary">
                      Toca para ampliar · {record.fotoNombre || "Evidencia adjunta"}
                    </span>
                  </button>
                ) : record.tieneFoto ? (
                  <p className="text-[11px] text-muted-foreground">
                    Foto registrada: {record.fotoNombre || "Adjunta"} (registro previo sin vista previa embebida)
                  </p>
                ) : null}
              </article>
            );
          })
        )}
      </section>

      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada de evidencia fotográfica"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-lg space-y-2 rounded-2xl bg-card p-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-extrabold text-foreground">{previewPhoto.title}</p>
              <button
                type="button"
                aria-label="Cerrar imagen"
                onClick={() => setPreviewPhoto(null)}
                className="rounded-lg bg-secondary p-1.5 text-secondary-foreground hover:bg-accent"
              >
                <X className="size-4" />
              </button>
            </div>
            <img
              src={previewPhoto.src}
              alt={previewPhoto.title}
              className="max-h-[75vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
