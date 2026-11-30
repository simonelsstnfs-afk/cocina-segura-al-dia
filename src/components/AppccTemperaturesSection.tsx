import { AlertTriangle, Thermometer } from "lucide-react";
import {
  CAMARAS,
  evaluateTemperature,
  sanitizeTemperatureInput,
  type CameraSpec,
} from "@/lib/appcc-data";

interface AppccTemperaturesSectionProps {
  temps: Record<string, string>;
  cameras?: CameraSpec[] | undefined;
  outOfRange: Array<{ camera: CameraSpec; value: string }>;
  onTempChange: (camId: string, value: string) => void;
  onToggleSign: (camId: string) => void;
  onOpenIncidentModal: () => void;
  embedded?: boolean;
}

export function AppccTemperaturesSection({
  temps,
  cameras,
  outOfRange,
  onTempChange,
  onToggleSign,
  onOpenIncidentModal,
  embedded = false,
}: AppccTemperaturesSectionProps) {
  const activeCameras = cameras ?? CAMARAS;
  const content = (
    <>
      {!embedded && (
        <h2 className="appcc-section-title flex items-center gap-2">
          <Thermometer className="size-4 shrink-0" />
          TEMPERATURAS - el rango aparece en cada equipo
        </h2>
      )}
      {outOfRange.length > 0 && (
        <div className="appcc-alert mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="size-4 shrink-0" />
            {outOfRange.length} equipo(s) fuera de rango. Foto y medida obligatorias.
          </span>
          <button
            type="button"
            onClick={onOpenIncidentModal}
            className="rounded-md bg-destructive px-2.5 py-1 text-xs font-bold text-destructive-foreground"
          >
            Registrar foto e incidencia
          </button>
        </div>
      )}
      <div>
        {activeCameras.map((cam) => {
          const rawVal = temps[cam.id] ?? "";
          const isNegative = rawVal.startsWith("-");
          const status = evaluateTemperature(rawVal, cam.min, cam.max);
          const badgeClass =
            status === "ok"
              ? "appcc-badge appcc-badge-ok"
              : status === "fuera"
                ? "appcc-badge appcc-badge-bad"
                : "appcc-badge";
          const badgeLabel = status === "ok" ? "OK ✓" : status === "fuera" ? "FUERA ❌" : "PENDIENTE";
          return (
            <div key={cam.id} className="appcc-row">
              <label htmlFor={cam.id} className="min-w-0 flex-1 text-sm leading-tight">
                <span className="block font-medium text-foreground">{cam.name}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {cam.min} a {cam.max}°C
                </span>
              </label>
              <div className="flex shrink-0 items-stretch overflow-hidden rounded-lg border border-input bg-card focus-within:border-ring">
                <button
                  type="button"
                  aria-label={`Signo menos para ${cam.name}`}
                  aria-pressed={isNegative}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onToggleSign(cam.id)}
                  className={`flex w-8 shrink-0 items-center justify-center border-r border-input font-mono text-base font-bold transition-colors ${
                    isNegative
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground hover:bg-accent"
                  }`}
                >
                  −
                </button>
                <input
                  id={cam.id}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="°C"
                  value={rawVal}
                  onChange={(e) => onTempChange(cam.id, sanitizeTemperatureInput(e.target.value))}
                  className="w-[70px] bg-transparent px-1.5 py-2 text-right font-mono text-base font-medium focus:outline-none sm:text-sm"
                />
              </div>
              <span className={`${badgeClass} min-w-[78px] text-center`}>{badgeLabel}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Si pones una temperatura fuera de rango, se marca en rojo y puedes abrir el botón central de cámara para hacer foto y explicar la acción.
      </p>
    </>
  );

  if (embedded) return <div>{content}</div>;
  return <section className="appcc-card">{content}</section>;
}
