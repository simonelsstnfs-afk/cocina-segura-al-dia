import { ChefHat, HardHat, ShoppingBasket, SunMedium, Users } from "lucide-react";
import { AppccChecklistAccordion } from "@/components/AppccChecklistAccordion";
import { AppccTeamSchedule } from "@/components/AppccTeamSchedule";
import { CHECKLIST_GROUPS, SHIFT_LABELS, type ChecklistGroup, type ShiftId } from "@/lib/appcc-data";
import {
  formatOnDutySummary,
  getChefDisplayName,
  type KitchenSchedule,
  type ResolvedDaySchedule,
} from "@/lib/kitchen-schedule";

interface TeamHubTabProps {
  schedule: KitchenSchedule;
  checklistGroups?: ChecklistGroup[] | undefined;
  todayKey: string;
  todaySchedule: ResolvedDaySchedule;
  ordersSummary: { completed: number; total: number };
  checks: Record<string, boolean>;
  isMainAdmin?: boolean | undefined;
  onScheduleChange: (next: KitchenSchedule) => void;
  onCheckToggle: (key: string, checked: boolean) => void;
  onGoToMorningOrders: () => void;
}

const SHIFTS: ShiftId[] = ["manana", "tarde", "cierre"];

export function TeamHubTab({
  schedule,
  checklistGroups,
  todayKey,
  todaySchedule,
  ordersSummary,
  checks,
  isMainAdmin = true,
  onScheduleChange,
  onCheckToggle,
  onGoToMorningOrders,
}: TeamHubTabProps) {
  const personalGroups = (checklistGroups ?? CHECKLIST_GROUPS).filter((g) => g.shift === "personal");

  return (
    <div className="space-y-4">
      <section className="rounded-[26px] border border-border/75 bg-card p-5 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              EQUIPO Y TURNOS
            </p>
            <h1 className="mt-1 flex flex-wrap items-baseline gap-2 text-2xl font-extrabold tracking-tight text-foreground">
              <span>Equipo</span>
              {todayKey && (
                <span className="font-mono text-sm font-medium text-muted-foreground">
                  · {todayKey}
                </span>
              )}
            </h1>
          </div>
          <span className="appcc-icon-ring">
            <Users className="size-5" />
          </span>
        </div>

        <div className="rounded-2xl border border-border/80 bg-secondary/45 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
            <SunMedium className="size-4 text-primary" />
            {formatOnDutySummary(schedule, todayKey)}
          </p>
          {todaySchedule.note && (
            <p className="mt-1 text-xs text-muted-foreground">Nota del día: {todaySchedule.note}</p>
          )}

          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {SHIFTS.map((shift) => {
              const chefRole = todaySchedule.shifts[shift];
              const chefName = getChefDisplayName(schedule, chefRole);
              return (
                <div key={shift} className="rounded-lg border border-border bg-card px-2.5 py-2 text-center">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground">
                    {SHIFT_LABELS[shift]}
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-extrabold text-foreground">
                    {chefName}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <ShoppingBasket className="size-4 shrink-0 text-primary" />
            <span className="font-bold text-foreground">
              {ordersSummary.total > 0
                ? `Pedidos de hoy: ${ordersSummary.completed}/${ordersSummary.total} confirmados`
                : "Sin pedidos programados para hoy"}
            </span>
          </div>
          {ordersSummary.total > 0 && (
            <button
              type="button"
              onClick={onGoToMorningOrders}
              className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
            >
              Ver pedidos
            </button>
          )}
        </div>
      </section>

      <AppccTeamSchedule
        schedule={schedule}
        todayKey={todayKey}
        isMainAdmin={isMainAdmin}
        onChange={onScheduleChange}
      />

      <section className="space-y-2.5">
        <div className="flex items-center gap-2 px-1">
          <HardHat className="size-4 text-primary" />
          <h2 className="text-sm font-extrabold tracking-tight text-foreground">
            Uniformidad, Horarios y EPIs
          </h2>
        </div>
        {personalGroups.map((group) => (
          <AppccChecklistAccordion
            key={group.id}
            group={group}
            checks={checks}
            onCheckToggle={onCheckToggle}
            autoCollapseOnComplete
          />
        ))}
      </section>
    </div>
  );
}
