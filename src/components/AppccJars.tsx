import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getJarsStatus, type JarsRecord } from "@/lib/appcc-data";

interface Props {
  jars: JarsRecord;
  dateKey: string;
  isMainAdmin?: boolean | undefined;
  onChange: (jars: JarsRecord) => void;
}

export function AppccJars({ jars, dateKey, isMainAdmin = true, onChange }: Props) {
  const status = getJarsStatus(jars, dateKey);
  const alert = status.startsWith("CAMBIAR BOTES") || status.includes("no válida");
  const pending = status.startsWith("Pendiente");

  return (
    <section className="appcc-card">
      <h2 className="appcc-section-title flex items-center gap-2">
        <CalendarClock className="size-4 shrink-0" />
        BOTES DE ESPECIAS, SAL, AZÚCAR Y OTROS - CAMBIO PERIÓDICO
      </h2>

      <div className={isMainAdmin ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
        <label className="min-w-0 text-sm font-medium">
          Fecha del último cambio de botes
          <input
            aria-label="Fecha del último cambio de botes"
            type="date"
            max={dateKey || undefined}
            className="appcc-input mt-1 min-w-0"
            value={jars.lastChange}
            onChange={(e) => onChange({ ...jars, lastChange: e.target.value })}
          />
        </label>
        {isMainAdmin ? (
          <label className="min-w-0 text-sm font-medium">
            Cambio periódico cada (días)
            <input
              aria-label="Días entre cambios de botes"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className="appcc-input mt-1 min-w-0"
              value={jars.intervalDays}
              onChange={(e) => onChange({ ...jars, intervalDays: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) })}
            />
          </label>
        ) : (
          <p className="text-xs font-medium text-muted-foreground">
            Cadencia configurada: cada <span className="font-mono font-bold text-foreground">{jars.intervalDays || "7"}</span> días.
          </p>
        )}
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        Al cambiarlos: vaciar, lavar y secar por dentro y por fuera, y etiquetar con el producto y la fecha.
      </p>

      <Button
        type="button"
        variant="secondary"
        className="mt-3"
        disabled={!dateKey}
        onClick={() => onChange({ ...jars, lastChange: dateKey })}
      >
        Cambio de botes realizado hoy
      </Button>

      <p
        role="status"
        className={`mt-3 text-sm font-semibold ${
          alert
            ? "appcc-alert"
            : pending
              ? "rounded-md bg-warning/20 p-3 text-warning-foreground"
              : "text-muted-foreground"
        }`}
      >
        {status}
      </p>
    </section>
  );
}
