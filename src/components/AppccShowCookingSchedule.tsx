import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  SHOW_COOKING_CLEANING_DAYS,
  addDaysToDateKey,
  getShowCookingCleaningStatus,
  type ShowCookingCleaningRecord,
} from "@/lib/appcc-data";

interface Props {
  schedule: ShowCookingCleaningRecord;
  dateKey: string;
  onChange: (schedule: ShowCookingCleaningRecord) => void;
  onMarkDoneToday: () => void;
}

export function AppccShowCookingSchedule({ schedule, dateKey, onChange, onMarkDoneToday }: Props) {
  const status = getShowCookingCleaningStatus(schedule, dateKey);
  const alert = status.startsWith("TOCA LIMPIEZA") || status.includes("no válida");
  const pending = status.startsWith("Pendiente");

  const handleLastChange = (lastCleaning: string) => {
    const nextCleaning = lastCleaning ? addDaysToDateKey(lastCleaning, SHOW_COOKING_CLEANING_DAYS) : "";
    onChange({ lastCleaning, nextCleaning });
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <h3 className="flex items-center gap-2 text-xs font-extrabold tracking-wide text-primary uppercase">
        <CalendarClock className="size-4 shrink-0" />
        Programación cada 15 días · debajo de los fuegos y plancha del bufet del show cooking
      </h3>

      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">
          Última limpieza realizada
          <input
            aria-label="Última limpieza debajo de fuegos y plancha show cooking"
            type="date"
            max={dateKey || undefined}
            className="appcc-input mt-1 min-w-0"
            value={schedule.lastCleaning}
            onChange={(e) => handleLastChange(e.target.value)}
          />
        </label>
        <label className="min-w-0 text-sm font-medium">
          Próxima limpieza programada
          <input
            aria-label="Próxima limpieza debajo de fuegos y plancha show cooking"
            type="date"
            className="appcc-input mt-1 min-w-0"
            value={schedule.nextCleaning}
            onChange={(e) => onChange({ ...schedule, nextCleaning: e.target.value })}
          />
        </label>
      </div>

      <Button type="button" variant="secondary" className="mt-3" disabled={!dateKey} onClick={onMarkDoneToday}>
        Limpieza realizada hoy (+15 días)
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
    </div>
  );
}