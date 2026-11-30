import {
  ArrowLeft,
  CalendarRange,
  ChevronRight,
  Droplet,
  HardHat,
  LayoutGrid,
  Moon,
  Sun,
  Sunrise,
  Thermometer,
  Truck,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { AppccChecklistAccordion } from "@/components/AppccChecklistAccordion";
import { AppccFryers } from "@/components/AppccFryers";
import { AppccJars } from "@/components/AppccJars";
import { AppccKitchenOrders } from "@/components/AppccKitchenOrders";
import { AppccPeriodicTasksPanel } from "@/components/AppccPeriodicTasksPanel";
import { AppccQuality } from "@/components/AppccQuality";
import { AppccTemperaturesSection } from "@/components/AppccTemperaturesSection";
import { SuppliersWorkspace } from "@/components/SuppliersWorkspace";
import {
  CAMARAS,
  CHECKLIST_GROUPS,
  calculateBuffetOpeningProgress,
  calculateQualityProgress,
  createDefaultSuppliersState,
  evaluatePeriodicTasks,
  isPeriodicGroupId,
  parsePolarPercentage,
  type BuffetOpeningRecord,
  type CameraSpec,
  type ChecklistGroup,
  type DailyDraft,
  type FryerRecord,
  type JarsRecord,
  type KitchenConfig,
  type QualityRecord,
  type ShowCookingCleaningRecord,
} from "@/lib/appcc-data";
import type { KitchenOrderId, KitchenOrderRule } from "@/lib/kitchen-orders";
import type { PurchaseRecord, SuppliersWorkspaceState } from "@/lib/suppliers-data";
import { getGroupProgress, getTemperaturesProgress } from "@/lib/timeline-blocks";

export type ZoneId =
  | "manana"
  | "tarde"
  | "cierre"
  | "calidad"
  | "freidoras"
  | "periodicas"
  | "proveedores"
  | "personal";

interface ZonesExplorerProps {
  selectedZone: ZoneId | null;
  onSelectZone: (zone: ZoneId | null) => void;
  draft: DailyDraft;
  checklistGroups?: ChecklistGroup[] | undefined;
  cameras?: CameraSpec[] | undefined;
  kitchenConfig?: KitchenConfig | undefined;
  suppliersState?: SuppliersWorkspaceState | undefined;
  supplierOrderRules?: ReadonlyArray<KitchenOrderRule> | undefined;
  kitchenName?: string | undefined;
  senderName?: string | undefined;
  isMainAdmin?: boolean | undefined;
  todayKey: string;
  outOfRange: Array<{ camera: CameraSpec; value: string }>;
  ordersSummary: { completed: number; total: number };
  onTempChange: (camId: string, value: string) => void;
  onToggleSign: (camId: string) => void;
  onCheckToggle: (key: string, checked: boolean) => void;
  onOrderToggle: (orderId: KitchenOrderId, done: boolean) => void;
  onSuppliersStateChange?: ((next: SuppliersWorkspaceState) => void) | undefined;
  onRecordPurchase?: ((record: PurchaseRecord, markTodayDone: boolean) => void) | undefined;
  onQualityChange: (quality: QualityRecord) => void;
  onBuffetOpeningChange: (opening: BuffetOpeningRecord) => void;
  onFryersChange: (fryers: FryerRecord[]) => void;
  onFryerLimitChange: (limit: string) => void;
  onJarsChange: (jars: JarsRecord) => void;
  onShowCookingChange: (next: ShowCookingCleaningRecord) => void;
  onMarkShowCookingDoneToday: () => void;
  onMarkPeriodicDone: (key: string, intervalDays: number) => void;
  onSetPeriodicLastDone: (key: string, lastDoneDate: string, intervalDays: number) => void;
  onOpenIncidentModal: () => void;
  onGoControl: () => void;
}

interface ZoneCardMeta {
  id: ZoneId;
  title: string;
  description: string;
  icon: ReactNode;
  iconBgClass: string;
  completed: number;
  total: number;
  alertCount?: number;
  featuredGrid?: boolean;
}

function sumDailyGroups(
  shift: "manana" | "tarde" | "cierre" | "personal",
  checks: Record<string, boolean>,
  groups: ReadonlyArray<ChecklistGroup>,
): { completed: number; total: number } {
  let completed = 0;
  let total = 0;
  for (const g of groups.filter((item) => item.shift === shift && !isPeriodicGroupId(item.id))) {
    const p = getGroupProgress(g, checks);
    completed += p.completed;
    total += p.total;
  }
  return { completed, total };
}

export function ZonesExplorer({
  selectedZone,
  onSelectZone,
  draft,
  checklistGroups,
  cameras,
  kitchenConfig,
  suppliersState,
  supplierOrderRules,
  kitchenName = "Cocina",
  senderName = "",
  isMainAdmin = true,
  todayKey,
  outOfRange,
  ordersSummary,
  onTempChange,
  onToggleSign,
  onCheckToggle,
  onOrderToggle,
  onSuppliersStateChange,
  onRecordPurchase,
  onQualityChange,
  onBuffetOpeningChange,
  onFryersChange,
  onFryerLimitChange,
  onJarsChange,
  onShowCookingChange,
  onMarkShowCookingDoneToday,
  onMarkPeriodicDone,
  onSetPeriodicLastDone,
  onOpenIncidentModal,
  onGoControl,
}: ZonesExplorerProps) {
  const effectiveGroups = checklistGroups ?? CHECKLIST_GROUPS;
  const effectiveCameras = cameras ?? CAMARAS;
  const effectiveSuppliersState = useMemo(
    () => suppliersState ?? draft.suppliersState ?? createDefaultSuppliersState(),
    [draft.suppliersState, suppliersState],
  );
  const zones: ZoneCardMeta[] = useMemo(() => {
    const temps = getTemperaturesProgress(draft.temps, effectiveCameras);
    const mananaChecks = sumDailyGroups("manana", draft.checks, effectiveGroups);
    const tardeChecks = sumDailyGroups("tarde", draft.checks, effectiveGroups);
    const cierreChecks = sumDailyGroups("cierre", draft.checks, effectiveGroups);
    const personalChecks = sumDailyGroups("personal", draft.checks, effectiveGroups);
    const qualityP = calculateQualityProgress(draft.quality, effectiveCameras, kitchenConfig);
    const openingP = calculateBuffetOpeningProgress(draft.buffetOpening, kitchenConfig);
    const fryersDone = draft.fryers.filter(
      (f) => f.filtered && f.polars.trim() !== "" && parsePolarPercentage(f.polars) !== null,
    ).length;
    const periodicAll = evaluatePeriodicTasks(effectiveGroups, draft.periodicTasks, todayKey);
    const periodicOk = periodicAll.filter((e) => e.status === "ok" || e.status === "upcoming").length;
    const periodicAlert = periodicAll.filter((e) => e.status === "overdue" || e.status === "due").length;
    const showFryersZone = kitchenConfig?.hotelOps?.showFryers ?? true;

    const allZones: ZoneCardMeta[] = [
      {
        id: "manana",
        title: "Mañana",
        description: "Cámaras y aperturas",
        icon: <Sun className="size-5" />,
        iconBgClass: "bg-amber-50 text-amber-500",
        completed: mananaChecks.completed + temps.completed + ordersSummary.completed,
        total: mananaChecks.total + temps.total + ordersSummary.total,
        alertCount: temps.outOfRangeCount,
        featuredGrid: true,
      },
      {
        id: "tarde",
        title: "Tarde",
        description: "Servicio y reposición",
        icon: <Sunrise className="size-5" />,
        iconBgClass: "bg-orange-50 text-orange-500",
        completed: tardeChecks.completed,
        total: tardeChecks.total,
        featuredGrid: true,
      },
      {
        id: "cierre",
        title: "Cierre",
        description: "Limpieza y sellado",
        icon: <Moon className="size-5" />,
        iconBgClass: "bg-indigo-50 text-indigo-500",
        completed: cierreChecks.completed,
        total: cierreChecks.total,
        featuredGrid: true,
      },
      {
        id: "calidad",
        title: "Calidad",
        description: "Bufet y Comida",
        icon: <Thermometer className="size-5" />,
        iconBgClass: "bg-rose-50 text-rose-500",
        completed: qualityP.completed + openingP.completed,
        total: qualityP.total + openingP.total,
        featuredGrid: true,
      },
      {
        id: "freidoras",
        title: "Freidoras y Aceites",
        description: "Filtrado y polares semanales",
        icon: <Droplet className="size-5" />,
        iconBgClass: "bg-yellow-50 text-amber-500",
        completed: fryersDone,
        total: draft.fryers.length,
      },
      {
        id: "proveedores",
        title: "Proveedores y Pedidos",
        description: "WhatsApp, listas y gestión económica",
        icon: <Truck className="size-5" />,
        iconBgClass: "bg-emerald-50 text-emerald-600",
        completed:
          ordersSummary.total > 0
            ? ordersSummary.completed
            : effectiveSuppliersState.suppliers.filter((s) => s.active).length,
        total:
          ordersSummary.total > 0
            ? ordersSummary.total
            : effectiveSuppliersState.suppliers.filter((s) => s.active).length,
      },
      {
        id: "periodicas",
        title: "Periódicas (7/15/30d)",
        description: "Semanal, quincenal y mensual",
        icon: <CalendarRange className="size-5" />,
        iconBgClass: "bg-sky-50 text-sky-600",
        completed: periodicOk,
        total: periodicAll.length,
        alertCount: periodicAlert,
      },
      {
        id: "personal",
        title: "Personal y EPIs",
        description: "Uniformidad, horarios y EPIs",
        icon: <HardHat className="size-5" />,
        iconBgClass: "bg-violet-50 text-violet-600",
        completed: personalChecks.completed,
        total: personalChecks.total,
      },
    ];
    return showFryersZone ? allZones : allZones.filter((z) => z.id !== "freidoras");
  }, [draft, effectiveCameras, effectiveGroups, effectiveSuppliersState.suppliers, kitchenConfig, ordersSummary, todayKey]);

  if (!selectedZone) {
    const gridZones = zones.filter((z) => z.featuredGrid);
    const listZones = zones.filter((z) => !z.featuredGrid);

    return (
      <div className="space-y-4">
        <section className="rounded-[26px] border border-border/75 bg-card p-5 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                TODAS LAS ÁREAS
              </p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-foreground">
                Explorador
              </h1>
            </div>
            <span className="appcc-icon-ring">
              <LayoutGrid className="size-5" />
            </span>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3">
          {gridZones.map((zone) => {
            const isComplete = zone.total > 0 && zone.completed === zone.total && !zone.alertCount;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => onSelectZone(zone.id)}
                className={`flex flex-col justify-between gap-4 rounded-[22px] border p-4 text-left transition-all hover:border-primary/40 active:scale-[0.98] ${
                  isComplete
                    ? "border-primary/35 bg-status-ok-bg/45 shadow-[0_4px_18px_-4px_rgba(16,185,129,0.12)]"
                    : "border-border/75 bg-card shadow-[0_4px_18px_-4px_rgba(15,23,42,0.05)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`flex size-12 shrink-0 items-center justify-center rounded-full ${zone.iconBgClass}`}
                  >
                    {zone.icon}
                  </span>
                  {zone.alertCount ? (
                    <span className="appcc-badge appcc-badge-bad">{zone.alertCount}!</span>
                  ) : (
                    <span className={`appcc-badge font-mono ${isComplete ? "appcc-badge-ok" : ""}`}>
                      {zone.completed}/{zone.total}
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-foreground">
                    {zone.title}
                  </h2>
                  <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                    {zone.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {listZones.map((zone) => {
            const isComplete = zone.total > 0 && zone.completed === zone.total && !zone.alertCount;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => onSelectZone(zone.id)}
                className={`flex w-full items-center justify-between gap-3.5 rounded-[22px] border p-4 text-left transition-all hover:border-primary/40 active:scale-[0.99] ${
                  isComplete
                    ? "border-primary/35 bg-status-ok-bg/45 shadow-[0_4px_18px_-4px_rgba(16,185,129,0.12)]"
                    : "border-border/75 bg-card shadow-[0_4px_18px_-4px_rgba(15,23,42,0.05)]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span
                    className={`flex size-12 shrink-0 items-center justify-center rounded-full ${zone.iconBgClass}`}
                  >
                    {zone.icon}
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-bold tracking-tight text-foreground">
                      {zone.title}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {zone.description}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {zone.alertCount ? (
                    <span className="appcc-badge appcc-badge-bad">{zone.alertCount}!</span>
                  ) : (
                    <span className={`appcc-badge font-mono ${isComplete ? "appcc-badge-ok" : ""}`}>
                      {zone.completed}/{zone.total}
                    </span>
                  )}
                  <ChevronRight className="size-4 text-muted-foreground" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const activeMeta = zones.find((z) => z.id === selectedZone);
  const shiftGroups =
    selectedZone === "manana" ||
    selectedZone === "tarde" ||
    selectedZone === "cierre" ||
    selectedZone === "personal"
      ? effectiveGroups.filter(
          (g) => g.shift === selectedZone && !isPeriodicGroupId(g.id) && g.items.length > 0,
        )
      : [];

  return (
    <div className="space-y-3">
      <div className="sticky top-14 z-20 flex items-center justify-between gap-2 rounded-2xl border border-border/80 bg-card/95 px-3.5 py-2.5 shadow-xs backdrop-blur-md">
        <button
          type="button"
          onClick={() => onSelectZone(null)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1.5 text-xs font-bold text-secondary-foreground hover:bg-accent"
        >
          <ArrowLeft className="size-3.5" />
          Zonas
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-sm font-extrabold text-foreground">{activeMeta?.title}</h1>
        </div>
        {activeMeta && (
          <span className="appcc-badge font-mono">
            {activeMeta.completed}/{activeMeta.total}
          </span>
        )}
      </div>

      {selectedZone === "manana" && (
        <>
          <AppccKitchenOrders
            dateKey={todayKey}
            ordersDone={draft.ordersDone ?? {}}
            rules={supplierOrderRules}
            onToggleOrder={onOrderToggle}
            onOpenSuppliers={() => onSelectZone("proveedores")}
          />
          <AppccTemperaturesSection
            temps={draft.temps}
            cameras={effectiveCameras}
            outOfRange={outOfRange}
            onTempChange={onTempChange}
            onToggleSign={onToggleSign}
            onOpenIncidentModal={onOpenIncidentModal}
          />
        </>
      )}

      {selectedZone === "tarde" && (kitchenConfig?.hotelOps?.showFryers ?? true) && (
        <AppccFryers
          fryers={draft.fryers}
          limit={draft.fryerLimit}
          dateKey={draft.dateKey}
          oilChangeDays={kitchenConfig?.hotelOps?.fryerOilChangeDays}
          warningPolars={kitchenConfig?.hotelOps?.fryerWarningPolars}
          onChange={onFryersChange}
          onLimitChange={onFryerLimitChange}
        />
      )}

      {shiftGroups.map((group) => (
        <AppccChecklistAccordion
          key={group.id}
          group={group}
          checks={draft.checks}
          onCheckToggle={onCheckToggle}
          defaultOpen
          autoCollapseOnComplete={false}
        />
      ))}

      {selectedZone === "tarde" && (
        <AppccPeriodicTasksPanel
          mode="timeline"
          groups={effectiveGroups}
          periodicTasks={draft.periodicTasks ?? {}}
          dateKey={todayKey}
          showCookingSchedule={draft.showCookingCleaning}
          onMarkDoneToday={onMarkPeriodicDone}
          onSetLastDone={onSetPeriodicLastDone}
          onShowCookingChange={onShowCookingChange}
          onMarkShowCookingDoneToday={onMarkShowCookingDoneToday}
          onGoToAllPeriodic={() => onSelectZone("periodicas")}
        />
      )}

      {selectedZone === "periodicas" && (
        <AppccPeriodicTasksPanel
          mode="zones"
          groups={effectiveGroups}
          periodicTasks={draft.periodicTasks ?? {}}
          dateKey={todayKey}
          showCookingSchedule={draft.showCookingCleaning}
          onMarkDoneToday={onMarkPeriodicDone}
          onSetLastDone={onSetPeriodicLastDone}
          onShowCookingChange={onShowCookingChange}
          onMarkShowCookingDoneToday={onMarkShowCookingDoneToday}
        />
      )}

      {selectedZone === "manana" && (
        <AppccJars jars={draft.jars} dateKey={draft.dateKey} onChange={onJarsChange} />
      )}

      {selectedZone === "freidoras" && (
        <AppccFryers
          fryers={draft.fryers}
          limit={draft.fryerLimit}
          dateKey={draft.dateKey}
          oilChangeDays={kitchenConfig?.hotelOps?.fryerOilChangeDays}
          warningPolars={kitchenConfig?.hotelOps?.fryerWarningPolars}
          onChange={onFryersChange}
          onLimitChange={onFryerLimitChange}
        />
      )}

      {selectedZone === "calidad" && (
        <AppccQuality
          quality={draft.quality}
          buffetOpening={draft.buffetOpening}
          cameras={effectiveCameras}
          kitchenConfig={kitchenConfig}
          onChange={onQualityChange}
          onBuffetOpeningChange={onBuffetOpeningChange}
          onGoControl={onGoControl}
        />
      )}

      {selectedZone === "proveedores" && (
        <SuppliersWorkspace
          state={effectiveSuppliersState}
          dateKey={todayKey}
          ordersDone={draft.ordersDone ?? {}}
          kitchenName={kitchenName}
          senderName={senderName}
          isMainAdmin={isMainAdmin}
          onStateChange={(next) => onSuppliersStateChange?.(next)}
          onRecordPurchase={(record, markTodayDone) => {
            if (onRecordPurchase) {
              onRecordPurchase(record, markTodayDone);
            } else if (markTodayDone) {
              onOrderToggle(record.supplierId, true);
            }
          }}
          onToggleOrderDone={(id, done) => onOrderToggle(id, done)}
        />
      )}
    </div>
  );
}
