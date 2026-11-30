import { CalendarClock, CalendarRange, Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { AppccShowCookingSchedule } from "@/components/AppccShowCookingSchedule";
import {
  CHECKLIST_GROUPS,
  PERIODIC_GROUP_META,
  evaluatePeriodicTasks,
  getDueOrUpcomingPeriodicTasks,
  type ChecklistGroup,
  type EvaluatedPeriodicTask,
  type PeriodicGroupId,
  type PeriodicTasksMap,
  type ShowCookingCleaningRecord,
} from "@/lib/appcc-data";

interface AppccPeriodicTasksPanelProps {
  mode: "timeline" | "zones";
  groups?: ChecklistGroup[] | undefined;
  periodicTasks: PeriodicTasksMap;
  dateKey: string;
  showCookingSchedule: ShowCookingCleaningRecord;
  onMarkDoneToday: (key: string, intervalDays: number) => void;
  onSetLastDone: (key: string, lastDoneDate: string, intervalDays: number) => void;
  onShowCookingChange: (next: ShowCookingCleaningRecord) => void;
  onMarkShowCookingDoneToday: () => void;
  onGoToAllPeriodic?: () => void;
}

const GROUP_ORDER: PeriodicGroupId[] = ["checkSemanal", "checkQuincenal", "checkMensual"];

function getStatusBadge(item: EvaluatedPeriodicTask): { label: string; className: string } {
  switch (item.status) {
    case "overdue":
      return {
        label: `Vencida ${item.daysOverdue}d`,
        className: "appcc-badge appcc-badge-bad",
      };
    case "due":
      return {
        label: "Toca hoy",
        className: "appcc-badge bg-warning/25 text-warning-foreground",
      };
    case "upcoming":
      return {
        label: `En ${item.daysUntilDue}d`,
        className: "appcc-badge bg-primary/15 text-primary",
      };
    case "ok":
      return {
        label: "Al día ✓",
        className: "appcc-badge appcc-badge-ok",
      };
    default:
      return {
        label: "Sin fecha",
        className: "appcc-badge",
      };
  }
}

export function AppccPeriodicTasksPanel({
  mode,
  groups,
  periodicTasks,
  dateKey,
  showCookingSchedule,
  onMarkDoneToday,
  onSetLastDone,
  onShowCookingChange,
  onMarkShowCookingDoneToday,
  onGoToAllPeriodic,
}: AppccPeriodicTasksPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const effectiveGroups = groups ?? CHECKLIST_GROUPS;

  const allEvaluated = useMemo(
    () => evaluatePeriodicTasks(effectiveGroups, periodicTasks, dateKey),
    [effectiveGroups, periodicTasks, dateKey],
  );
  const urgentTasks = useMemo(
    () => getDueOrUpcomingPeriodicTasks(effectiveGroups, periodicTasks, dateKey, false),
    [effectiveGroups, periodicTasks, dateKey],
  );

  const overdueCount = allEvaluated.filter((e) => e.status === "overdue").length;
  const dueCount = allEvaluated.filter((e) => e.status === "due").length;
  const okCount = allEvaluated.filter((e) => e.status === "ok" || e.status === "upcoming").length;
  const neverCount = allEvaluated.filter((e) => e.status === "never").length;

  if (mode === "timeline") {
    const hasAlert = overdueCount > 0 || dueCount > 0;
    const isAllClear = urgentTasks.length === 0;

    return (
      <section
        className={`rounded-xl border transition-colors ${
          overdueCount > 0
            ? "border-destructive/50 bg-status-bad-bg/40"
            : dueCount > 0
              ? "border-warning/60 bg-warning/10"
              : isAllClear
                ? "border-status-ok/40 bg-status-ok-bg/45"
                : "border-border bg-card shadow-2xs"
        }`}
      >
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((open) => !open)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${
                overdueCount > 0
                  ? "bg-destructive/15 text-destructive"
                  : dueCount > 0
                    ? "bg-warning/25 text-warning-foreground"
                    : "bg-status-ok/15 text-status-ok"
              }`}
            >
              <CalendarRange className="size-4" />
            </span>
            <div className="min-w-0">
              <h3
                className={`truncate text-sm font-extrabold tracking-tight ${
                  overdueCount > 0 ? "text-destructive" : hasAlert ? "text-foreground" : "text-status-ok"
                }`}
              >
                TAREAS PERIÓDICAS (7 / 15 / 30 DÍAS)
              </h3>
              <p className="truncate text-[11px] font-semibold text-muted-foreground">
                {urgentTasks.length > 0
                  ? `${overdueCount + dueCount} toca(n) hoy/vencida(s) · ${urgentTasks.length} en ventana`
                  : `Todas las cadencias al día (${okCount} programadas)`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`appcc-badge font-mono ${
                overdueCount > 0
                  ? "appcc-badge-bad"
                  : dueCount > 0
                    ? "bg-warning/25 text-warning-foreground"
                    : "appcc-badge-ok"
              }`}
            >
              {overdueCount + dueCount > 0 ? `${overdueCount + dueCount} hoy` : "Al día"}
            </span>
            <ChevronDown
              className={`size-4 text-muted-foreground transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </div>
        </button>

        {isOpen && (
          <div className="space-y-2.5 border-t border-border/70 px-4 pb-4 pt-3">
            {urgentTasks.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card/80 px-3 py-2.5 text-xs">
                <span className="font-semibold text-foreground">
                  Sin tareas semanales, quincenales ni mensuales pendientes hoy.
                </span>
                {onGoToAllPeriodic && (
                  <button
                    type="button"
                    onClick={onGoToAllPeriodic}
                    className="font-extrabold text-primary hover:underline"
                  >
                    {neverCount > 0 ? `Configurar ${neverCount} sin fecha →` : "Ver todas (14) →"}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                {urgentTasks.map((item) => {
                  const badge = getStatusBadge(item);
                  const isEditing = editingKey === item.spec.key;
                  return (
                    <div key={item.spec.key} className="space-y-2 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-extrabold text-muted-foreground">
                              {item.spec.cadenceShortLabel}
                            </span>
                            <span className={badge.className}>{badge.label}</span>
                          </div>
                          <p className="text-sm font-semibold text-foreground">{item.spec.title}</p>
                          {item.record && (
                            <p className="text-[11px] text-muted-foreground">
                              Última: <span className="font-mono">{item.record.lastDoneDate}</span>
                              {item.record.lastDoneBy ? ` · ${item.record.lastDoneBy}` : ""}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingKey(isEditing ? null : item.spec.key)}
                            className="rounded-lg border border-border bg-card px-2.5 py-2 text-xs font-bold text-foreground hover:bg-accent"
                          >
                            {isEditing ? "Cerrar" : "Fecha"}
                          </button>
                          <button
                            type="button"
                            disabled={!dateKey}
                            onClick={() => onMarkDoneToday(item.spec.key, item.spec.defaultIntervalDays)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground hover:opacity-95 disabled:opacity-50"
                          >
                            <Check className="size-3.5" />
                            Hecho hoy
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
                          <label className="flex flex-1 items-center gap-2 font-semibold text-muted-foreground">
                            Última realización:
                            <input
                              type="date"
                              max={dateKey || undefined}
                              value={item.record?.lastDoneDate ?? ""}
                              onChange={(e) =>
                                onSetLastDone(item.spec.key, e.target.value, item.spec.defaultIntervalDays)
                              }
                              className="rounded-md border border-input bg-card px-2 py-1 text-xs text-foreground"
                            />
                          </label>
                          {item.record && (
                            <button
                              type="button"
                              onClick={() => onSetLastDone(item.spec.key, "", item.spec.defaultIntervalDays)}
                              className="rounded-md bg-secondary px-2.5 py-1 font-bold text-secondary-foreground hover:bg-accent"
                            >
                              Limpiar
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {urgentTasks.length > 0 && onGoToAllPeriodic && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {neverCount > 0
                    ? `${neverCount} tarea(s) aún sin primera fecha registrada`
                    : `${okCount} tarea(s) programadas al día`}
                </span>
                <button
                  type="button"
                  onClick={onGoToAllPeriodic}
                  className="font-extrabold text-primary hover:underline"
                >
                  Gestionar todas →
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-3">
      <section className="appcc-card flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <CalendarClock className="size-4 shrink-0" />
            CADENCIAS PERIÓDICAS (7 / 15 / 30 DÍAS)
          </h2>
          <p className="text-xs text-muted-foreground">
            Conservan la última fecha al cambiar de día y solo exigen firma cuando toca o vence.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {overdueCount + dueCount > 0 && (
            <span className="appcc-badge appcc-badge-bad">{overdueCount + dueCount} urgente(s)</span>
          )}
          <span className="appcc-badge font-mono">
            {okCount}/{allEvaluated.length} al día
          </span>
        </div>
      </section>

      {GROUP_ORDER.map((groupId) => {
        const meta = PERIODIC_GROUP_META[groupId];
        const groupItems = allEvaluated.filter((item) => item.spec.groupId === groupId);
        return (
          <section key={groupId} className="appcc-card space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="appcc-section-title m-0">{meta.label.toUpperCase()}</h3>
              <span className="appcc-badge font-mono">
                {groupItems.filter((i) => i.status === "ok" || i.status === "upcoming").length}/{groupItems.length}
              </span>
            </div>

            <div className="divide-y divide-border">
              {groupItems.map((item) => {
                const badge = getStatusBadge(item);
                const isEditing = editingKey === item.spec.key;
                const isDoneToday = Boolean(dateKey && item.record?.lastDoneDate === dateKey);
                return (
                  <div key={item.spec.key} className="space-y-2 py-3 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-semibold text-foreground">{item.spec.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className={badge.className}>{badge.label}</span>
                          {item.record ? (
                            <span>
                              Última: <span className="font-mono font-semibold">{item.record.lastDoneDate}</span>
                              {" · "}Próxima: <span className="font-mono font-semibold">{item.record.nextDueDate}</span>
                              {item.record.lastDoneBy ? ` · ${item.record.lastDoneBy}` : ""}
                            </span>
                          ) : (
                            <span>Marca “Hecho hoy” o asigna una fecha inicial.</span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingKey(isEditing ? null : item.spec.key)}
                          className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-accent"
                        >
                          {isEditing ? "Cerrar" : "Fecha"}
                        </button>
                        <button
                          type="button"
                          disabled={!dateKey || isDoneToday}
                          onClick={() => onMarkDoneToday(item.spec.key, item.spec.defaultIntervalDays)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition-colors ${
                            isDoneToday
                              ? "bg-status-ok-bg text-status-ok"
                              : "bg-primary text-primary-foreground hover:opacity-95"
                          } disabled:opacity-70`}
                        >
                          <Check className="size-3.5" />
                          {isDoneToday ? "Hecho hoy" : "Hecho hoy"}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
                        <label className="flex flex-1 items-center gap-2 font-semibold text-muted-foreground">
                          Última realización:
                          <input
                            type="date"
                            max={dateKey || undefined}
                            value={item.record?.lastDoneDate ?? ""}
                            onChange={(e) =>
                              onSetLastDone(item.spec.key, e.target.value, item.spec.defaultIntervalDays)
                            }
                            className="rounded-md border border-input bg-card px-2 py-1 text-xs text-foreground"
                          />
                        </label>
                        {item.record && (
                          <button
                            type="button"
                            onClick={() => onSetLastDone(item.spec.key, "", item.spec.defaultIntervalDays)}
                            className="rounded-md bg-secondary px-2.5 py-1 font-bold text-secondary-foreground hover:bg-accent"
                          >
                            Limpiar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {groupId === "checkQuincenal" && (
              <AppccShowCookingSchedule
                schedule={showCookingSchedule}
                dateKey={dateKey}
                onChange={onShowCookingChange}
                onMarkDoneToday={onMarkShowCookingDoneToday}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
