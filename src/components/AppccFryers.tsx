import { Droplets, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  createFryer,
  formatOilChangeDaysLabel,
  getFryerStatus,
  getNextOilChangeDay,
  parsePolarPercentage,
  sanitizeTemperatureInput,
  type FryerRecord,
} from "@/lib/appcc-data";

interface Props {
  fryers: FryerRecord[];
  limit: string;
  dateKey: string;
  oilChangeDays?: number[] | undefined;
  warningPolars?: number | undefined;
  isMainAdmin?: boolean | undefined;
  onChange: (fryers: FryerRecord[]) => void;
  onLimitChange: (limit: string) => void;
}

export function AppccFryers({
  fryers,
  limit,
  dateKey,
  oilChangeDays,
  warningPolars = 14,
  isMainAdmin = true,
  onChange,
  onLimitChange,
}: Props) {
  const update = (id: string, patch: Partial<FryerRecord>) =>
    onChange(fryers.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const parsedLimit = limit.trim() ? parsePolarPercentage(limit) : 20;
  const limitInvalid = limit.trim() !== "" && (parsedLimit === null || parsedLimit === 0);
  const displayLimit = limit.trim() || "20";
  const effectiveOilDays = oilChangeDays ?? [4, 0];
  const oilDaysLabel = formatOilChangeDaysLabel(effectiveOilDays);

  return (
    <section className="appcc-card">
      <h2 className="appcc-section-title flex items-center gap-2">
        <Droplets className="size-4 shrink-0" />
        FREIDORAS - CONTROL DIARIO DEL ACEITE
      </h2>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 p-3">
        <p className="min-w-0 flex-1 text-xs font-medium text-muted-foreground">
          Filtrado todos los días · cambio {oilDaysLabel} · polares: aviso desde{" "}
          <span className="font-mono font-bold text-foreground">{warningPolars}%</span>, cambio al{" "}
          <span className="font-mono font-bold text-foreground">{displayLimit}%</span>
        </p>
        {isMainAdmin && (
          <label className="flex shrink-0 items-center gap-2 text-xs font-bold text-foreground">
            Límite (%)
            <input
              aria-label="Límite de componentes polares (%)"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="20"
              value={limit}
              onChange={(e) => onLimitChange(sanitizeTemperatureInput(e.target.value))}
              className="appcc-input w-20 py-1.5 text-right font-mono text-sm font-bold"
            />
          </label>
        )}
        {limitInvalid && (
          <p role="alert" className="w-full text-xs font-bold text-status-bad">
            Introduce un límite válido mayor que 0% y hasta 100%.
          </p>
        )}
      </div>

      <div className="divide-y divide-border">
        {fryers.map((f, index) => {
          const status = getFryerStatus(f, limit, dateKey, {
            oilChangeDays: effectiveOilDays,
            warningPolars,
          });
          const nextScheduledOilDay = dateKey ? getNextOilChangeDay(dateKey, effectiveOilDays) : "";
          return (
            <fieldset key={f.id} className="min-w-0 py-4 first:pt-0">
              <legend className="sr-only">Freidora {index + 1}</legend>
              {isMainAdmin ? (
                <label className="block text-sm font-semibold">
                  Nombre o zona de la freidora
                  <input
                    aria-label={`Nombre freidora ${index + 1}`}
                    className="appcc-input mt-1"
                    value={f.name}
                    onChange={(e) => update(f.id, { name: e.target.value })}
                  />
                </label>
              ) : (
                <p className="text-sm font-bold text-foreground">{f.name}</p>
              )}
              <label className="appcc-row cursor-pointer text-sm">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary"
                  checked={f.filtered}
                  onChange={(e) => update(f.id, { filtered: e.target.checked })}
                />
                Filtrado diario del aceite realizado · {f.name}
              </label>
              <label className="mt-3 block text-sm font-medium">
                Medición diaria de componentes polares (%)
                <input
                  aria-label={`Componentes polares ${f.name}`}
                  className="appcc-input mt-1"
                  type="text"
                  inputMode="decimal"
                  placeholder="%"
                  value={f.polars}
                  onChange={(e) => update(f.id, { polars: sanitizeTemperatureInput(e.target.value) })}
                />
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="min-w-0 text-sm font-medium">
                  Fecha del último cambio
                  <input
                    aria-label={`Último cambio ${f.name}`}
                    type="date"
                    max={dateKey || undefined}
                    className="appcc-input mt-1 min-w-0"
                    value={f.lastChange}
                    onChange={(e) => update(f.id, { lastChange: e.target.value })}
                  />
                </label>
                <label className="min-w-0 text-sm font-medium">
                  Próximo cambio fijo{nextScheduledOilDay ? `: ${nextScheduledOilDay}` : ""} · extra opcional
                  <input
                    aria-label={`Próximo cambio ${f.name}`}
                    type="date"
                    className="appcc-input mt-1 min-w-0"
                    value={f.nextChange}
                    onChange={(e) => update(f.id, { nextChange: e.target.value })}
                  />
                </label>
              </div>
              <p
                role="status"
                className={`mt-3 text-sm font-semibold ${
                  status.startsWith("CAMBIAR ACEITE") || status.startsWith("Medición no válida")
                    ? "appcc-alert"
                    : status.startsWith("PREPARAR")
                      ? "rounded-md bg-warning/20 p-3 text-warning-foreground"
                      : "text-muted-foreground"
                }`}
              >
                {status}
              </p>
            </fieldset>
          );
        })}
      </div>
      {isMainAdmin && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => onChange([...fryers, createFryer(crypto.randomUUID(), `Freidora ${fryers.length + 1}`)])}
        >
          <Plus />
          Añadir freidora
        </Button>
      )}
    </section>
  );
}
