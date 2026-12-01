import { ArrowLeftRight, CalendarDays, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { SHIFT_LABELS, type ShiftId } from "@/lib/appcc-data";
import {
  WEEKDAY_OPTIONS,
  clearDayOverride,
  formatShortDateLabel,
  getNextDaysRange,
  resolveDaySchedule,
  setDayChefStatus,
  setDayNote,
  setDayShiftChef,
  swapDayBetweenChefs,
  toggleWeekdayOff,
  type ChefRole,
  type KitchenSchedule,
} from "@/lib/kitchen-schedule";

interface AppccTeamScheduleProps {
  schedule: KitchenSchedule;
  todayKey: string;
  isMainAdmin?: boolean | undefined;
  onChange: (next: KitchenSchedule) => void;
}

const SHIFTS: ShiftId[] = ["manana", "tarde", "cierre"];

export function AppccTeamSchedule({ schedule, todayKey, isMainAdmin = true, onChange }: AppccTeamScheduleProps) {
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [customDate, setCustomDate] = useState<string>("");
  const [editingNames, setEditingNames] = useState(false);

  const upcomingDays = getNextDaysRange(todayKey, 14);
  const daysToShow = customDate && !upcomingDays.includes(customDate) ? [customDate, ...upcomingDays] : upcomingDays;

  const renderWeekdayRow = (role: ChefRole, label: string, selectedDays: number[]) => (
    <div className="space-y-1.5">
      <span className="block text-xs font-bold text-foreground">{label}</span>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAY_OPTIONS.map((w) => {
          const isOff = selectedDays.includes(w.day);
          return (
            <button
              key={w.day}
              type="button"
              disabled={!isMainAdmin}
              aria-pressed={isOff}
              title={`${w.label}: ${isOff ? "Libre" : "Trabaja"}`}
              onClick={() => isMainAdmin && onChange(toggleWeekdayOff(schedule, role, w.day))}
              className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                isOff
                  ? "bg-warning text-warning-foreground"
                  : isMainAdmin
                    ? "bg-secondary text-secondary-foreground hover:bg-accent"
                    : "bg-secondary text-secondary-foreground"
              } disabled:cursor-default disabled:opacity-90`}
            >
              {w.short}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <section className="appcc-card space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="appcc-section-title m-0 flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0" />
          CUADRANTE DE JEFES — TRABAJO Y DÍAS LIBRES
        </h2>
        {isMainAdmin ? (
          <button
            type="button"
            onClick={() => setEditingNames((v) => !v)}
            className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
          >
            {editingNames ? "Cerrar nombres" : "Editar nombres"}
          </button>
        ) : (
          <span className="rounded-lg bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
            Solo lectura · Gestionado por Jefe de Cocina
          </span>
        )}
      </div>

      {editingNames && isMainAdmin && (
        <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-2.5 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-muted-foreground">
            Jefe de cocina
            <input
              type="text"
              value={schedule.headChefName}
              onChange={(e) => onChange({ ...schedule, headChefName: e.target.value })}
              className="appcc-input"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-muted-foreground">
            Segundo de cocina
            <input
              type="text"
              value={schedule.sousChefName}
              onChange={(e) => onChange({ ...schedule, sousChefName: e.target.value })}
              className="appcc-input"
            />
          </label>
        </div>
      )}

      <div className="space-y-2.5 rounded-xl border border-border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">
          {isMainAdmin
            ? "Pulsa los días libres habituales de cada uno (en amarillo = libre, resto = trabaja)."
            : "Vista de libranzas habituales (solo lectura)."}
        </p>
        {renderWeekdayRow("jefe", `${schedule.headChefName} (Jefe) — días libres`, schedule.jefeDaysOff)}
        {renderWeekdayRow("segundo", `${schedule.sousChefName} (Segundo) — días libres`, schedule.segundoDaysOff)}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {isMainAdmin ? "Próximos 14 días (toca para cambiar o intercambiar)" : "Próximos 14 días"}
        </span>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Otra fecha:</span>
          <input
            type="date"
            value={customDate}
            onChange={(e) => {
              setCustomDate(e.target.value);
              if (e.target.value) setExpandedDate(e.target.value);
            }}
            className="rounded-md border border-input bg-card px-2 py-1 text-xs text-foreground"
          />
        </label>
      </div>

      <div className="divide-y divide-border">
        {daysToShow.map((dateKey) => {
          const day = resolveDaySchedule(schedule, dateKey);
          const isToday = dateKey === todayKey;
          const isExpanded = expandedDate === dateKey;
          return (
            <div key={dateKey} className="space-y-2 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-sm font-bold text-foreground">{formatShortDateLabel(dateKey)}</span>
                  {isToday && (
                    <span className="ml-1.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-extrabold text-primary-foreground">
                      HOY
                    </span>
                  )}
                  {day.isOverridden && (
                    <span className="ml-1.5 rounded bg-warning/25 px-1.5 py-0.5 text-[10px] font-bold text-foreground">
                      Modificado
                    </span>
                  )}
                  {day.note && <p className="truncate text-[11px] text-muted-foreground">{day.note}</p>}
                </div>
                <div className="flex items-center gap-1">
                  {isMainAdmin && (
                    <button
                      type="button"
                      onClick={() => onChange(swapDayBetweenChefs(schedule, dateKey))}
                      title="Intercambiar el día o turnos entre Norman y Juanmi"
                      className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2 py-1 text-[11px] font-bold text-secondary-foreground hover:bg-accent"
                    >
                      <ArrowLeftRight className="size-3" />
                      Cambiar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExpandedDate(isExpanded ? null : dateKey)}
                    aria-expanded={isExpanded}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-bold text-foreground hover:bg-accent"
                  >
                    <SlidersHorizontal className="size-3" />
                    Turnos
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isMainAdmin}
                  onClick={() =>
                    isMainAdmin &&
                    onChange(setDayChefStatus(schedule, dateKey, "jefe", day.jefeStatus === "trabajo" ? "libre" : "trabajo"))
                  }
                  className={`rounded-lg px-2.5 py-1.5 text-left text-xs font-bold transition-colors ${
                    day.jefeStatus === "trabajo"
                      ? "bg-status-ok/15 text-status-ok"
                      : "bg-muted text-muted-foreground"
                  } disabled:cursor-default`}
                >
                  {schedule.headChefName}: {day.jefeStatus === "trabajo" ? "Trabaja ✓" : "Libre"}
                </button>
                <button
                  type="button"
                  disabled={!isMainAdmin}
                  onClick={() =>
                    isMainAdmin &&
                    onChange(
                      setDayChefStatus(schedule, dateKey, "segundo", day.segundoStatus === "trabajo" ? "libre" : "trabajo"),
                    )
                  }
                  className={`rounded-lg px-2.5 py-1.5 text-left text-xs font-bold transition-colors ${
                    day.segundoStatus === "trabajo"
                      ? "bg-status-ok/15 text-status-ok"
                      : "bg-muted text-muted-foreground"
                  } disabled:cursor-default`}
                >
                  {schedule.sousChefName}: {day.segundoStatus === "trabajo" ? "Trabaja ✓" : "Libre"}
                </button>
              </div>

              {isExpanded && (
                <div className="space-y-2 rounded-lg border border-border bg-muted/35 p-2.5">
                  <p className="text-[11px] font-bold text-muted-foreground">Quién cubre cada turno este día:</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SHIFTS.map((shift) => {
                      const assigned = day.shifts[shift];
                      return (
                        <button
                          key={shift}
                          type="button"
                          disabled={!isMainAdmin}
                          onClick={() =>
                            isMainAdmin &&
                            onChange(setDayShiftChef(schedule, dateKey, shift, assigned === "jefe" ? "segundo" : "jefe"))
                          }
                          className={`rounded-lg border border-border bg-card px-2 py-1.5 text-center text-[11px] ${
                            isMainAdmin ? "hover:bg-accent" : "cursor-default"
                          }`}
                        >
                          <span className="block font-extrabold text-muted-foreground">{SHIFT_LABELS[shift]}</span>
                          <span className="block truncate font-bold text-foreground">
                            {assigned === "jefe" ? schedule.headChefName : schedule.sousChefName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {isMainAdmin && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={day.note}
                        onChange={(e) => onChange(setDayNote(schedule, dateKey, e.target.value))}
                        placeholder="Nota del cambio (ej: cambio de libranza)"
                        className="appcc-input py-1.5 text-xs"
                      />
                      {day.isOverridden && (
                        <button
                          type="button"
                          onClick={() => onChange(clearDayOverride(schedule, dateKey))}
                          title="Volver al horario habitual"
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-secondary px-2 py-2 text-xs font-bold text-secondary-foreground"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}