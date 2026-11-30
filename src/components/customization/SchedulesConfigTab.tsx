import { Clock, UtensilsCrossed } from "lucide-react";
import {
  DEFAULT_BLOCK_SCHEDULES,
  DEFAULT_SERVICE_TIMES,
  TIMELINE_BLOCK_IDS,
  TIMELINE_BLOCK_LABELS,
  formatBlockTimeWindow,
  getEffectiveBlockSchedule,
  type ConfigTimelineBlockId,
  type KitchenConfig,
  type ServiceTimeConfig,
} from "@/lib/kitchen-config";

interface SchedulesConfigTabProps {
  config: KitchenConfig;
  onChange: (next: KitchenConfig) => void;
}

const SERVICE_TIME_FIELDS: ReadonlyArray<{ field: keyof ServiceTimeConfig; label: string }> = [
  { field: "desayunoOpen", label: "Apertura Desayuno" },
  { field: "breakfastMachinesDeadline", label: "Límite café y zumo" },
  { field: "poolBarOpen", label: "Apertura Bar Piscina" },
  { field: "lunchOpen", label: "Apertura Bufet Almuerzo" },
  { field: "dinnerVeranoOpen", label: "Apertura Cena (Verano)" },
  { field: "dinnerInviernoOpen", label: "Apertura Cena (Invierno)" },
];

export function SchedulesConfigTab({ config, onChange }: SchedulesConfigTabProps) {
  const handleBlockScheduleChange = (
    blockId: ConfigTimelineBlockId,
    field: "startTime" | "endTime",
    value: string,
  ) => {
    const current = getEffectiveBlockSchedule(blockId, config);
    onChange({
      ...config,
      blockSchedules: {
        ...config.blockSchedules,
        [blockId]: { ...current, [field]: value },
      },
    });
  };

  const handleServiceTimeChange = (field: keyof ServiceTimeConfig, value: string) => {
    onChange({
      ...config,
      serviceTimes: {
        ...config.serviceTimes,
        [field]: value || DEFAULT_SERVICE_TIMES[field],
      },
    });
  };

  return (
    <div className="space-y-3">
      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Clock className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Franjas de «Mi Turno»</h2>
            <p className="text-xs text-muted-foreground">
              Hora a la que cambia automáticamente la pantalla principal durante el día.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {TIMELINE_BLOCK_IDS.map((blockId) => {
            const eff = getEffectiveBlockSchedule(blockId, config);
            const def = DEFAULT_BLOCK_SCHEDULES[blockId];
            const isCustom = eff.startTime !== def.startTime || eff.endTime !== def.endTime;
            return (
              <div
                key={blockId}
                className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-foreground">
                    {TIMELINE_BLOCK_LABELS[blockId]}
                  </span>
                  <span className="appcc-badge font-mono">
                    {formatBlockTimeWindow(eff.startTime, eff.endTime)}
                    {isCustom ? " · Editado" : ""}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                    <span>Desde</span>
                    <input
                      type="time"
                      value={eff.startTime}
                      onChange={(e) =>
                        handleBlockScheduleChange(blockId, "startTime", e.target.value)
                      }
                      className="appcc-input font-mono text-xs text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                    <span>Hasta</span>
                    <input
                      type="time"
                      value={eff.endTime}
                      onChange={(e) =>
                        handleBlockScheduleChange(blockId, "endTime", e.target.value)
                      }
                      className="appcc-input font-mono text-xs text-foreground"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
            <UtensilsCrossed className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Apertura de servicios</h2>
            <p className="text-xs text-muted-foreground">
              Los avisos automáticos “X min antes” toman estas horas como referencia.
            </p>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {SERVICE_TIME_FIELDS.map((item) => (
            <label
              key={item.field}
              className="space-y-1 rounded-2xl border border-border/80 bg-muted/20 p-2.5 text-xs font-semibold text-foreground"
            >
              <span className="block text-[11px] text-muted-foreground">{item.label}</span>
              <input
                type="time"
                value={config.serviceTimes[item.field]}
                onChange={(e) => handleServiceTimeChange(item.field, e.target.value)}
                className="appcc-input font-mono text-xs"
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
