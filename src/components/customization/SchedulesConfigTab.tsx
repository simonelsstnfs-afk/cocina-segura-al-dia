import { AlertTriangle, Clock, Coffee, Sparkles, Sun, Users, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { BUFFET_SEASON_LABELS, type BuffetSeason } from "@/lib/appcc-data";
import {
  DEFAULT_BLOCK_SCHEDULES,
  DEFAULT_SERVICE_TIMES,
  HOTEL_3_SHIFTS_PRESET_SCHEDULES,
  TIMELINE_BLOCK_IDS,
  TIMELINE_BLOCK_SHORT_LABELS,
  formatBlockTimeWindow,
  getActiveServiceSchedule,
  getEffectiveBlockSchedule,
  getEnabledBlockIds,
  parseHHMMToMinutes,
  updateServiceSchedule,
  validateServiceWithinBlock,
  type ConfigTimelineBlockId,
  type KitchenConfig,
  type ServiceScheduleEntry,
  type ServiceScheduleId,
} from "@/lib/kitchen-config";
import {
  getBlockOverlapPairs,
  getEnabledTimelineBlocks,
  resolveTimelineBlocks,
} from "@/lib/timeline-blocks";

interface SchedulesConfigTabProps {
  config: KitchenConfig;
  season: BuffetSeason;
  onChange: (next: KitchenConfig) => void;
  onSeasonChange: (season: BuffetSeason) => void;
}

const BLOCK_COLORS: Record<ConfigTimelineBlockId, string> = {
  apertura: "bg-emerald-500/80",
  servicio_mediodia: "bg-sky-500/80",
  tarde_revision: "bg-amber-500/80",
  cierre_noche: "bg-indigo-500/80",
};

function formatDurationBadge(startTime: string, endTime: string): string {
  const start = parseHHMMToMinutes(startTime);
  const end = parseHHMMToMinutes(endTime);
  if (start === null || end === null) return "";
  const diff = (((end - start) % 1440) + 1440) % 1440 || 1440;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} m`;
}

function getSegmentsPercent(startTime: string, endTime: string): Array<{ left: number; width: number }> {
  const start = parseHHMMToMinutes(startTime);
  const end = parseHHMMToMinutes(endTime);
  if (start === null || end === null) return [];
  if (start < end) {
    return [{ left: (start / 1440) * 100, width: ((end - start) / 1440) * 100 }];
  }
  return [
    { left: (start / 1440) * 100, width: ((1440 - start) / 1440) * 100 },
    { left: 0, width: (end / 1440) * 100 },
  ];
}

export function SchedulesConfigTab({
  config,
  season,
  onChange,
  onSeasonChange,
}: SchedulesConfigTabProps) {
  const [showStaffDiningHours, setShowStaffDiningHours] = useState(false);

  const hotelOps = config.hotelOps;
  const enabledIds = getEnabledBlockIds(config);
  const resolvedBlocks = resolveTimelineBlocks(config);
  const enabledBlocks = getEnabledTimelineBlocks(resolvedBlocks);
  const overlapPairs = getBlockOverlapPairs(enabledBlocks);

  const showBreakfastMachines =
    !config.hiddenTaskKeys.includes("checkDesayunoMaquinas:0") ||
    !config.hiddenTaskKeys.includes("checkDesayunoMaquinas:1");

  const activeServiceChecks: Array<{
    serviceId: ServiceScheduleId;
    label: string;
    blockId: ConfigTimelineBlockId | "none";
  }> = [];
  if (hotelOps.qualityServices.manana.enabled) {
    activeServiceChecks.push({
      serviceId: "desayuno",
      label: hotelOps.qualityServices.manana.label,
      blockId: hotelOps.qualityServices.manana.blockId,
    });
  }
  if (hotelOps.showPoolBar) {
    activeServiceChecks.push({
      serviceId: "poolBar",
      label: "Bar Piscina",
      blockId: hotelOps.qualityServices.manana.blockId,
    });
  }
  if (hotelOps.qualityServices.tarde.enabled) {
    activeServiceChecks.push({
      serviceId: "almuerzo",
      label: hotelOps.qualityServices.tarde.label,
      blockId: hotelOps.qualityServices.tarde.blockId,
    });
  }
  if (hotelOps.qualityServices.noche.enabled) {
    activeServiceChecks.push({
      serviceId: "cena",
      label: hotelOps.qualityServices.noche.label,
      blockId: hotelOps.qualityServices.noche.blockId,
    });
  }

  const blockWarnings = activeServiceChecks
    .map((item) => ({
      item,
      check: validateServiceWithinBlock(item.serviceId, item.blockId, config, season),
    }))
    .filter(({ check }) => !check.isInside);

  const updateBlock = (
    blockId: ConfigTimelineBlockId,
    patch: Partial<{ startTime: string; endTime: string; enabled: boolean; label: string }>,
  ) => {
    const current = getEffectiveBlockSchedule(blockId, config);
    const nextEnabled = patch.enabled !== undefined ? patch.enabled : current.enabled;
    if (!nextEnabled && enabledIds.length <= 1 && enabledIds.includes(blockId)) {
      return;
    }
    const nextStart = patch.startTime || current.startTime;
    const nextEnd = patch.endTime || current.endTime;
    if (nextStart === nextEnd) return;
    const nextLabel =
      patch.label !== undefined ? patch.label : (config.blockSchedules[blockId]?.label ?? "");
    const cleanLabel = nextLabel.trim();
    onChange({
      ...config,
      blockSchedules: {
        ...config.blockSchedules,
        [blockId]: {
          startTime: nextStart,
          endTime: nextEnd,
          enabled: nextEnabled,
          ...(cleanLabel && cleanLabel !== TIMELINE_BLOCK_SHORT_LABELS[blockId]
            ? { label: cleanLabel }
            : {}),
        },
      },
    });
  };

  const applyHotelPreset = () => {
    onChange({
      ...config,
      blockSchedules: {
        apertura: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.apertura },
        servicio_mediodia: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.servicio_mediodia },
        tarde_revision: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.tarde_revision },
        cierre_noche: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.cierre_noche },
      },
    });
  };

  const resetStandardBlocks = () => {
    onChange({
      ...config,
      blockSchedules: {
        apertura: { ...DEFAULT_BLOCK_SCHEDULES.apertura },
        servicio_mediodia: { ...DEFAULT_BLOCK_SCHEDULES.servicio_mediodia },
        tarde_revision: { ...DEFAULT_BLOCK_SCHEDULES.tarde_revision },
        cierre_noche: { ...DEFAULT_BLOCK_SCHEDULES.cierre_noche },
      },
    });
  };

  const handleServicePatch = (
    serviceId: ServiceScheduleId,
    patch: Partial<ServiceScheduleEntry>,
  ) => {
    onChange(updateServiceSchedule(config, serviceId, patch));
  };

  return (
    <div className="space-y-3">
      {/* 1. Franjas horarias de turnos */}
      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Clock className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-extrabold text-foreground">Turnos y franjas de «Mi Turno»</h2>
            <p className="text-xs text-muted-foreground">
              Activa las franjas que uses y pon su apertura y cierre real (pueden solaparse).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={applyHotelPreset}
            className="inline-flex items-center gap-1 rounded-xl border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-[11px] font-extrabold text-primary hover:bg-primary/10"
          >
            <Sparkles className="size-3" />
            Hotel 3 turnos (03–11 / 08–16 / 14–22)
          </button>
          <button
            type="button"
            onClick={resetStandardBlocks}
            className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground"
          >
            Estándar 4 franjas
          </button>
        </div>

        {/* Vista rápida 24h apilada */}
        <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3">
          <div className="flex items-center justify-between text-[10px] font-bold text-muted-foreground">
            <span>Vista 24 h de turnos activos</span>
            <span className="font-mono">00h · 06h · 12h · 18h · 24h</span>
          </div>

          <div className="space-y-1.5">
            {enabledBlocks.map((block) => {
              const eff = getEffectiveBlockSchedule(block.id, config);
              const segments = getSegmentsPercent(eff.startTime, eff.endTime);
              const assignedServices = activeServiceChecks.filter((s) => s.blockId === block.id);
              return (
                <div key={block.id} className="flex items-center gap-2">
                  <span className="w-16 shrink-0 truncate text-[11px] font-bold text-foreground">
                    {eff.label}
                  </span>
                  <div className="relative h-4 flex-1 overflow-hidden rounded-full bg-secondary">
                    {segments.map((seg, idx) => (
                      <div
                        key={idx}
                        className={`absolute top-0 h-full rounded-full ${BLOCK_COLORS[block.id]}`}
                        style={{ left: `${seg.left}%`, width: `${Math.max(seg.width, 2)}%` }}
                        title={`${eff.label}: ${eff.startTime} – ${eff.endTime}`}
                      />
                    ))}
                    {assignedServices.map((svc) => {
                      const openTime = getActiveServiceSchedule(svc.serviceId, config, season).openTime;
                      const openMin = parseHHMMToMinutes(openTime);
                      if (openMin === null) return null;
                      const leftPct = (openMin / 1440) * 100;
                      return (
                        <span
                          key={svc.serviceId}
                          title={`${svc.label} (${openTime})`}
                          className="absolute top-1/2 z-10 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-foreground/80"
                          style={{ left: `${leftPct}%` }}
                        />
                      );
                    })}
                  </div>
                  <span className="w-20 shrink-0 text-right font-mono text-[10px] font-semibold text-muted-foreground">
                    {eff.startTime}–{eff.endTime}
                  </span>
                </div>
              );
            })}
          </div>

          {activeServiceChecks.length > 0 && (
            <p className="text-[10px] font-medium text-muted-foreground">
              Apertura servicios:{" "}
              <span className="font-mono text-foreground">
                {activeServiceChecks
                  .map(
                    (s) =>
                      `${s.label} ${getActiveServiceSchedule(s.serviceId, config, season).openTime}`,
                  )
                  .join(" · ")}
              </span>
            </p>
          )}

          {overlapPairs.length > 0 && (
            <div className="rounded-xl bg-sky-500/10 px-2.5 py-2 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
              Relevo solapado:{" "}
              {overlapPairs
                .map((p) => `${p.a.shortLabel} y ${p.b.shortLabel} (${p.overlapRange})`)
                .join(" · ")}{" "}
              — ambos turnos aparecerán «En curso».
            </div>
          )}

          {blockWarnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
              {blockWarnings.map(({ item, check }) => (
                <p key={item.serviceId} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    {item.label} abre a las <span className="font-mono">{check.serviceOpenTime}</span>,{" "}
                    {check.blockEnabled
                      ? `fuera de su turno «${check.blockLabel}» (${check.blockWindow}).`
                      : `pero su turno asignado («${check.blockLabel}») está desactivado.`}
                  </span>
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Lista de franjas editables */}
        <div className="space-y-2.5">
          {TIMELINE_BLOCK_IDS.map((blockId) => {
            const eff = getEffectiveBlockSchedule(blockId, config);
            const isOnlyEnabled = eff.enabled && enabledIds.length <= 1;
            const durationText = formatDurationBadge(eff.startTime, eff.endTime);

            return (
              <div
                key={blockId}
                className={`space-y-2 rounded-2xl border p-3 transition-opacity ${
                  eff.enabled
                    ? "border-border/80 bg-muted/20"
                    : "border-border/50 bg-muted/10 opacity-70"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <button
                      type="button"
                      disabled={isOnlyEnabled}
                      title={isOnlyEnabled ? "Debe quedar al menos 1 franja activa" : undefined}
                      onClick={() => updateBlock(blockId, { enabled: !eff.enabled })}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                        eff.enabled
                          ? "bg-status-ok-bg text-status-ok"
                          : "bg-secondary text-muted-foreground"
                      } ${isOnlyEnabled ? "cursor-not-allowed opacity-70" : ""}`}
                    >
                      {eff.enabled ? "Activa" : "Oculta"}
                    </button>
                    <input
                      type="text"
                      aria-label={`Nombre de franja ${TIMELINE_BLOCK_SHORT_LABELS[blockId]}`}
                      value={config.blockSchedules[blockId]?.label ?? ""}
                      placeholder={TIMELINE_BLOCK_SHORT_LABELS[blockId]}
                      maxLength={32}
                      onChange={(e) => updateBlock(blockId, { label: e.target.value })}
                      className="appcc-input max-w-[170px] py-1 text-xs font-extrabold"
                    />
                  </div>

                  {eff.enabled ? (
                    <span className="appcc-badge font-mono">
                      {formatBlockTimeWindow(eff.startTime, eff.endTime)} · {durationText}
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Oculta en Mi Turno
                    </span>
                  )}
                </div>

                {eff.enabled ? (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                      <span>Apertura turno</span>
                      <input
                        type="time"
                        value={eff.startTime}
                        onChange={(e) => updateBlock(blockId, { startTime: e.target.value })}
                        className="appcc-input font-mono text-xs text-foreground"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                      <span>Cierre turno</span>
                      <input
                        type="time"
                        value={eff.endTime}
                        onChange={(e) => updateBlock(blockId, { endTime: e.target.value })}
                        className="appcc-input font-mono text-xs text-foreground"
                      />
                    </label>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Sus tareas diarias y controles APPCC pasan automáticamente al último turno activo.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Horarios de servicios (fuente única) */}
      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
            <UtensilsCrossed className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-extrabold text-foreground">Horarios de servicios y bufets</h2>
            <p className="text-xs text-muted-foreground">
              Fuente única para «Mi Turno», «Zonas → Calidad», avisos e informe de Sanidad.
            </p>
          </div>
        </div>

        {/* Modo temporada Verano / Invierno */}
        <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sun className="size-4 shrink-0 text-amber-500" />
              <span className="text-xs font-bold text-foreground">
                ¿Cambian horarios en Verano / Invierno?
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onChange({ ...config, seasonalEnabled: !config.seasonalEnabled })
              }
              className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                config.seasonalEnabled
                  ? "bg-status-ok-bg text-status-ok"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {config.seasonalEnabled ? "Sí · Por temporada" : "No · Fijo todo el año"}
            </button>
          </div>

          {config.seasonalEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
              <span className="text-[11px] font-semibold text-muted-foreground">
                Temporada activa hoy:
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(["verano", "invierno"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={season === s}
                    onClick={() => onSeasonChange(s)}
                    className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                      season === s
                        ? "bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {BUFFET_SEASON_LABELS[s]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Servicios de cliente activos */}
        <div className="space-y-2.5">
          {hotelOps.qualityServices.manana.enabled && (
            <ServiceTimeCard
              title={hotelOps.qualityServices.manana.label}
              entry={config.serviceSchedules.desayuno}
              activeRange={getActiveServiceSchedule("desayuno", config, season).activeRange}
              showWinter={false}
              onPatch={(patch) => handleServicePatch("desayuno", patch)}
            />
          )}

          {hotelOps.showPoolBar && (
            <ServiceTimeCard
              title="Bar Piscina"
              entry={config.serviceSchedules.poolBar}
              activeRange={getActiveServiceSchedule("poolBar", config, season).activeRange}
              showWinter={false}
              onPatch={(patch) => handleServicePatch("poolBar", patch)}
            />
          )}

          {hotelOps.qualityServices.tarde.enabled && (
            <ServiceTimeCard
              title={hotelOps.qualityServices.tarde.label}
              entry={config.serviceSchedules.almuerzo}
              activeRange={getActiveServiceSchedule("almuerzo", config, season).activeRange}
              showWinter={config.seasonalEnabled}
              onPatch={(patch) => handleServicePatch("almuerzo", patch)}
            />
          )}

          {hotelOps.qualityServices.noche.enabled && (
            <ServiceTimeCard
              title={hotelOps.qualityServices.noche.label}
              entry={config.serviceSchedules.cena}
              activeRange={getActiveServiceSchedule("cena", config, season).activeRange}
              showWinter={config.seasonalEnabled}
              onPatch={(patch) => handleServicePatch("cena", patch)}
            />
          )}
        </div>

        {/* Límite máquinas de desayuno */}
        {showBreakfastMachines && (
          <label className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/80 bg-muted/20 p-3 text-xs font-bold text-foreground">
            <span className="flex items-center gap-2">
              <Coffee className="size-4 shrink-0 text-primary" />
              Límite limpieza máquina café y zumo
            </span>
            <input
              type="time"
              value={config.serviceTimes.breakfastMachinesDeadline}
              onChange={(e) =>
                onChange({
                  ...config,
                  serviceTimes: {
                    ...config.serviceTimes,
                    breakfastMachinesDeadline:
                      e.target.value || DEFAULT_SERVICE_TIMES.breakfastMachinesDeadline,
                  },
                })
              }
              className="appcc-input w-28 font-mono text-xs"
            />
          </label>
        )}

        {/* Comedor de personal (solo si está activo) */}
        {hotelOps.showStaffDining && (
          <div className="rounded-2xl border border-border/80 bg-muted/15 p-3">
            <button
              type="button"
              onClick={() => setShowStaffDiningHours((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-extrabold text-foreground"
            >
              <span className="flex items-center gap-2">
                <Users className="size-4 text-muted-foreground" />
                Horarios comedor de personal
              </span>
              <span className="text-[11px] font-bold text-primary">
                {showStaffDiningHours ? "Ocultar" : "Editar"}
              </span>
            </button>

            {showStaffDiningHours && (
              <div className="mt-3 space-y-2.5">
                <ServiceTimeCard
                  title="Desayuno personal"
                  entry={config.serviceSchedules.staffBreakfast}
                  activeRange={
                    getActiveServiceSchedule("staffBreakfast", config, season).activeRange
                  }
                  showWinter={false}
                  onPatch={(patch) => handleServicePatch("staffBreakfast", patch)}
                />
                <ServiceTimeCard
                  title="Almuerzo personal"
                  entry={config.serviceSchedules.staffLunch}
                  activeRange={getActiveServiceSchedule("staffLunch", config, season).activeRange}
                  showWinter={false}
                  onPatch={(patch) => handleServicePatch("staffLunch", patch)}
                />
                <ServiceTimeCard
                  title="Cena personal"
                  entry={config.serviceSchedules.staffDinner}
                  activeRange={getActiveServiceSchedule("staffDinner", config, season).activeRange}
                  showWinter={false}
                  onPatch={(patch) => handleServicePatch("staffDinner", patch)}
                />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function ServiceTimeCard({
  title,
  entry,
  activeRange,
  showWinter,
  onPatch,
}: {
  title: string;
  entry: ServiceScheduleEntry;
  activeRange: string;
  showWinter: boolean;
  onPatch: (patch: Partial<ServiceScheduleEntry>) => void;
}) {
  return (
    <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-foreground">{title}</span>
        <span className="appcc-badge font-mono">{activeRange}</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
          <span>{showWinter ? "Apertura Verano" : "Apertura"}</span>
          <input
            type="time"
            value={entry.openTime}
            onChange={(e) => {
              if (e.target.value) onPatch({ openTime: e.target.value });
            }}
            className="appcc-input font-mono text-xs text-foreground"
          />
        </label>
        <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
          <span>{showWinter ? "Cierre Verano" : "Cierre"}</span>
          <input
            type="time"
            value={entry.closeTime}
            onChange={(e) => {
              if (e.target.value) onPatch({ closeTime: e.target.value });
            }}
            className="appcc-input font-mono text-xs text-foreground"
          />
        </label>
      </div>

      {showWinter && (
        <div className="grid grid-cols-2 gap-2 border-t border-border/50 pt-2">
          <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
            <span>Apertura Invierno</span>
            <input
              type="time"
              value={entry.winterOpenTime ?? entry.openTime}
              onChange={(e) => {
                if (e.target.value) onPatch({ winterOpenTime: e.target.value });
              }}
              className="appcc-input font-mono text-xs text-foreground"
            />
          </label>
          <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
            <span>Cierre Invierno</span>
            <input
              type="time"
              value={entry.winterCloseTime ?? entry.closeTime}
              onChange={(e) => {
                if (e.target.value) onPatch({ winterCloseTime: e.target.value });
              }}
              className="appcc-input font-mono text-xs text-foreground"
            />
          </label>
        </div>
      )}
    </div>
  );
}
