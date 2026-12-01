import { ClipboardCheck, AlertTriangle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BUFFET_SEASON_LABELS, QUALITY_SHIFTS,
  calculateBuffetOpeningProgress, calculateQualityProgress, createDefaultKitchenConfig,
  evaluateTemperature, getActiveQualityChecks, getActiveServiceSchedule, getQualityOutOfRange, getQualityTemperatureSpecs,
  isQualityCheckDone, resolveBuffetOpeningItems, resolveStaffDiningItems, sanitizeTemperatureInput, toggleTemperatureSign,
  type BuffetOpeningRecord, type BuffetSeason, type CameraSpec, type KitchenConfig,
  type QualityRecord, type QualityShift, type QualityShiftRecord, type ServiceScheduleId,
} from "@/lib/appcc-data";

const QUALITY_SHIFT_TO_SERVICE_ID: Record<QualityShift, Extract<ServiceScheduleId, "desayuno" | "almuerzo" | "cena">> = {
  manana: "desayuno",
  tarde: "almuerzo",
  noche: "cena",
};

interface Props {
  quality: QualityRecord;
  buffetOpening: BuffetOpeningRecord;
  cameras?: CameraSpec[] | undefined;
  kitchenConfig?: KitchenConfig | undefined;
  isMainAdmin?: boolean | undefined;
  onChange: (quality: QualityRecord) => void;
  onBuffetOpeningChange: (opening: BuffetOpeningRecord) => void;
  onGoControl: () => void;
}

function toggleQualityCheckOnRow(
  row: QualityShiftRecord,
  checkId: string,
  checked: boolean,
): QualityShiftRecord {
  if (checkId === "customerFood") return { ...row, customerFood: checked };
  if (checkId === "staffFood") return { ...row, staffFood: checked };
  if (checkId === "buffetSetup") return { ...row, buffetSetup: checked };
  return {
    ...row,
    customChecks: {
      ...(row.customChecks ?? {}),
      [checkId]: checked,
    },
  };
}

export function AppccQuality({
  quality,
  buffetOpening,
  cameras,
  kitchenConfig,
  isMainAdmin = true,
  onChange,
  onBuffetOpeningChange,
  onGoControl,
}: Props) {
  const effectiveConfig = kitchenConfig ?? createDefaultKitchenConfig();
  const hotelOps = effectiveConfig.hotelOps;
  const seasonalEnabled = effectiveConfig.seasonalEnabled !== false;
  const activeChecks = getActiveQualityChecks(effectiveConfig);
  const resolvedBuffetItems = resolveBuffetOpeningItems(effectiveConfig, buffetOpening.season);
  const resolvedStaffItems = resolveStaffDiningItems(effectiveConfig, buffetOpening.season);

  const visibleBuffetItems = resolvedBuffetItems.filter((item) => {
    if (item.id === "poolBarOk") {
      return hotelOps.showPoolBar && hotelOps.qualityServices.manana.enabled && hotelOps.qualityServices.manana.includeBuffetOpening;
    }
    if (item.id === "lunchOk") {
      return hotelOps.qualityServices.tarde.enabled && hotelOps.qualityServices.tarde.includeBuffetOpening;
    }
    return hotelOps.qualityServices.noche.enabled && hotelOps.qualityServices.noche.includeBuffetOpening;
  });
  const visibleStaffItems = hotelOps.showStaffDining
    ? resolvedStaffItems.filter((item) => {
        if (item.id === "staffBreakfastOk") {
          return hotelOps.qualityServices.manana.enabled && hotelOps.qualityServices.manana.includeStaffDiningOpening;
        }
        if (item.id === "staffLunchOk") {
          return hotelOps.qualityServices.tarde.enabled && hotelOps.qualityServices.tarde.includeStaffDiningOpening;
        }
        return hotelOps.qualityServices.noche.enabled && hotelOps.qualityServices.noche.includeStaffDiningOpening;
      })
    : [];

  const progress = calculateQualityProgress(quality, cameras, effectiveConfig);
  const openingProgress = calculateBuffetOpeningProgress(buffetOpening, effectiveConfig);
  const buffetDone = visibleBuffetItems.filter((item) => buffetOpening[item.id]).length;
  const staffDiningDone = visibleStaffItems.filter((item) => buffetOpening[item.id]).length;
  const totalCompleted = progress.completed + openingProgress.completed;
  const totalItems = progress.total + openingProgress.total;
  const alerts = getQualityOutOfRange(quality, cameras, effectiveConfig);
  const update = (shift: QualityShift, patch: Partial<QualityShiftRecord>) =>
    onChange({ ...quality, [shift]: { ...quality[shift], ...patch } });
  const otherSeason: BuffetSeason = buffetOpening.season === "verano" ? "invierno" : "verano";
  const enabledShifts = QUALITY_SHIFTS.filter((s) => hotelOps.qualityServices[s.id].enabled);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 py-2">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-primary"><ClipboardCheck className="size-5 shrink-0" />CONTROL DE CALIDAD</h2>
        <span className="shrink-0 text-xs font-semibold text-muted-foreground">{totalCompleted}/{totalItems} revisados</span>
      </div>
      {visibleBuffetItems.length > 0 && (
        <section aria-label="Apertura de bufets y bar piscina" className="appcc-card space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="appcc-section-title m-0 flex items-center gap-2">
              <Clock className="size-4 shrink-0" />
              {hotelOps.showPoolBar ? "APERTURA DE BUFETS Y BAR PISCINA" : "APERTURA DE BUFETS"}
            </h3>
            <span className="text-xs font-semibold text-muted-foreground">{buffetDone}/{visibleBuffetItems.length} OK</span>
          </div>
          {seasonalEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2">
              <span className="text-xs font-bold text-foreground">
                Temporada activa{isMainAdmin ? ":" : " (Admin):"}
              </span>
              {isMainAdmin ? (
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Temporada de horarios de bufet">
                  {(["verano", "invierno"] as const).map((season) => {
                    const active = buffetOpening.season === season;
                    return (
                      <button
                        key={season}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onBuffetOpeningChange({ ...buffetOpening, season })}
                        className={`rounded-lg px-3 py-1 text-xs font-extrabold transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-secondary-foreground hover:bg-accent"
                        }`}
                      >
                        {BUFFET_SEASON_LABELS[season]}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-extrabold text-secondary-foreground">
                  {BUFFET_SEASON_LABELS[buffetOpening.season]}
                </span>
              )}
            </div>
          )}
          <div>
            {visibleBuffetItems.map((item) => {
              const checked = buffetOpening[item.id];
              const activeHours = item.hours[buffetOpening.season];
              const secondaryHours = item.hours[otherSeason];
              return (
                <label key={item.id} className="appcc-row cursor-pointer select-none">
                  <input
                    type="checkbox"
                    aria-label={`${item.title} — ${item.checkLabel}`}
                    className="size-5 shrink-0 accent-primary"
                    checked={checked}
                    onChange={(e) => onBuffetOpeningChange({ ...buffetOpening, [item.id]: e.target.checked })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-semibold ${checked ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {item.title} · {item.checkLabel}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {!item.hasSeasonalDiff ? (
                        <span className="font-mono font-semibold text-foreground">{item.activeHours}</span>
                      ) : (
                        <>
                          <span className="font-mono font-semibold text-foreground">
                            {BUFFET_SEASON_LABELS[buffetOpening.season]}: {activeHours}
                          </span>
                          {" · "}
                          <span>
                            {BUFFET_SEASON_LABELS[otherSeason]}: {secondaryHours}
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}
      {visibleStaffItems.length > 0 && (
        <section aria-label="Apertura y chequeo comedor de personal" className="appcc-card space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="appcc-section-title m-0 flex items-center gap-2">
              <Clock className="size-4 shrink-0" />
              APERTURA Y CHEQUEO — COMEDOR DE PERSONAL
            </h3>
            <span className="text-xs font-semibold text-muted-foreground">{staffDiningDone}/{visibleStaffItems.length} OK</span>
          </div>
          <div>
            {visibleStaffItems.map((item) => {
              const checked = buffetOpening[item.id];
              return (
                <label key={item.id} className="appcc-row cursor-pointer select-none">
                  <input
                    type="checkbox"
                    aria-label={`${item.title} (${item.hours})`}
                    className="size-5 shrink-0 accent-primary"
                    checked={checked}
                    onChange={(e) => onBuffetOpeningChange({ ...buffetOpening, [item.id]: e.target.checked })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-semibold ${checked ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {item.title}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs font-semibold text-muted-foreground">
                      {item.hours}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}
      {alerts.length > 0 && (
        <div role="alert" className="appcc-alert flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" />{alerts.length} temperatura(s) fuera de rango</span>
          <Button size="sm" variant="destructive" onClick={onGoControl}>Ir a Control</Button>
        </div>
      )}
      {enabledShifts.map((shift) => {
        const svc = hotelOps.qualityServices[shift.id];
        const svcSchedule = getActiveServiceSchedule(
          QUALITY_SHIFT_TO_SERVICE_ID[shift.id],
          effectiveConfig,
          buffetOpening.season,
        );
        const tempSpecs = getQualityTemperatureSpecs(cameras).filter(({ field }) =>
          field === "coldTemp" ? svc.includeColdTemp : svc.includeHotTemp,
        );
        return (
          <section key={shift.id} aria-label={`Calidad ${svc.label}`} className="appcc-card">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="appcc-section-title m-0">
                {svc.label.toUpperCase()} · ({shift.label.toUpperCase()})
              </h3>
              <span className="appcc-badge font-mono">{svcSchedule.activeRange}</span>
            </div>
            <div>
              {activeChecks.map((check) => {
                const isDone = isQualityCheckDone(quality[shift.id], check.id);
                return (
                  <label key={check.id} className="appcc-row cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label={`${check.label} · ${svc.label}`}
                      className="size-5 shrink-0 accent-primary"
                      checked={isDone}
                      onChange={(e) =>
                        onChange({
                          ...quality,
                          [shift.id]: toggleQualityCheckOnRow(quality[shift.id], check.id, e.target.checked),
                        })
                      }
                    />
                    <span className={`text-sm ${isDone ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {check.label}
                    </span>
                  </label>
                );
              })}
              {tempSpecs.map(({ field, camera }) => {
                const value = quality[shift.id][field];
                const status = evaluateTemperature(value, camera.min, camera.max);
                const label = `${camera.name} · ${svc.label}`;
                const id = `quality-${shift.id}-${field}`;
                return (
                  <div key={field} className="appcc-row">
                    <label htmlFor={id} className="min-w-0 flex-1 text-sm font-medium">
                      {camera.name}<span className="block text-xs font-normal text-muted-foreground">{camera.min} a {camera.max}°C</span>
                    </label>
                    <div className="flex shrink-0 items-stretch overflow-hidden rounded-md border border-input">
                      <Button size="icon" variant="secondary" className="h-10 w-8 rounded-none border-r border-input" aria-label={`Signo menos ${label}`}
                        aria-pressed={value.startsWith("-")} onClick={() => update(shift.id, { [field]: toggleTemperatureSign(value) })}>−</Button>
                      <input id={id} aria-label={label} type="text" inputMode="decimal" autoComplete="off" placeholder="°C"
                        value={value} onChange={(e) => update(shift.id, { [field]: sanitizeTemperatureInput(e.target.value) })}
                        className="h-10 w-16 bg-card px-2 text-right font-mono text-base focus:outline-none focus:ring-1 focus:ring-ring" />
                    </div>
                    <span className={`appcc-badge min-w-20 text-center ${status === "ok" ? "appcc-badge-ok" : status === "fuera" ? "appcc-badge-bad" : ""}`}>
                      {status === "ok" ? "OK" : status === "fuera" ? "FUERA" : "PENDIENTE"}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}