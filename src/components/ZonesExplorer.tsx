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
  UtensilsCrossed,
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
import {
  getBlockIdForZoneId,
  getEnabledTimelineBlocks,
  getGroupProgress,
  getGroupsForTimelineBlock,
  getTemperaturesProgress,
  getUnassignedDailyGroups,
  getZoneIdForBlockId,
  resolveTimelineBlocks,
  type ShiftZoneId,
  type TimelineBlock,
  type TimelineBlockId,
} from "@/lib/timeline-blocks";

export type ZoneId =
  | "manana"
  | "mediodia"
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
  blocks?: TimelineBlock[] | undefined;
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

function sumGroupsProgress(
  groups: ReadonlyArray<ChecklistGroup>,
  checks: Record<string, boolean>,
): { completed: number; total: number } {
  let completed = 0;
  let total = 0;
  for (const g of groups) {
    const p = getGroupProgress(g, checks);
    completed += p.completed;
    total += p.total;
  }
  return { completed, total };
}

const SHIFT_ZONE_STYLE: Record<
  TimelineBlockId,
  {
    icon: ReactNode;
    iconBgClass: string;
    summaryHint: string;
  }
> = {
  apertura: {
    icon: <Sun className="size-5" />,
    iconBgClass: "bg-amber-50 text-amber-500",
    summaryHint: "Cámaras y aperturas",
  },
  servicio_mediodia: {
    icon: <UtensilsCrossed className="size-5" />,
    iconBgClass: "bg-sky-50 text-sky-600",
    summaryHint: "Servicio de almuerzo",
  },
  tarde_revision: {
    icon: <Sunrise className="size-5" />,
    iconBgClass: "bg-orange-50 text-orange-500",
    summaryHint: "Servicio y mantenimiento",
  },
  cierre_noche: {
    icon: <Moon className="size-5" />,
    iconBgClass: "bg-indigo-50 text-indigo-500",
    summaryHint: "Limpieza y sellado",
  },
};

export function ZonesExplorer({
  selectedZone,
  onSelectZone,
  draft,
  blocks,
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
  const effectiveBlocks = useMemo(
    () => blocks ?? resolveTimelineBlocks(kitchenConfig, effectiveGroups),
    [blocks, effectiveGroups, kitchenConfig],
  );
  const enabledBlocks = useMemo(
    () => getEnabledTimelineBlocks(effectiveBlocks),
    [effectiveBlocks],
  );
  const effectiveSuppliersState = useMemo(
    () => suppliersState ?? draft.suppliersState ?? createDefaultSuppliersState(),
    [draft.suppliersState, suppliersState],
  );

  const zoneGroupsByBlock = useMemo(() => {
    const unassigned = getUnassignedDailyGroups(effectiveGroups, effectiveBlocks).filter(
      (g) => g.items.length > 0,
    );
    const fallbackBlock = enabledBlocks[enabledBlocks.length - 1] ?? effectiveBlocks[effectiveBlocks.length - 1];
    const map = new Map<TimelineBlockId, ChecklistGroup[]>();
    for (const block of effectiveBlocks) {
      const baseList = getGroupsForTimelineBlock(block.id, effectiveGroups, effectiveBlocks).filter(
        (g) => g.items.length > 0,
      );
      const seen = new Set(baseList.map((g) => g.id));
      for (const extra of unassigned) {
        const legacyBlockId: TimelineBlockId =
          extra.shift === "manana"
            ? "apertura"
            : extra.shift === "tarde"
              ? "tarde_revision"
              : "cierre_noche";
        const legacyEnabled = enabledBlocks.some((b) => b.id === legacyBlockId);
        const targetId = legacyEnabled ? legacyBlockId : (fallbackBlock?.id ?? legacyBlockId);
        if (targetId === block.id && !seen.has(extra.id)) {
          seen.add(extra.id);
          baseList.push(extra);
        }
      }
      map.set(block.id, baseList);
    }
    return map;
  }, [effectiveBlocks, effectiveGroups, enabledBlocks]);

  const zones: ZoneCardMeta[] = useMemo(() => {
    const temps = getTemperaturesProgress(draft.temps, effectiveCameras);
    const personalGroups = effectiveGroups.filter(
      (g) => g.shift === "personal" && !isPeriodicGroupId(g.id) && g.items.length > 0,
    );
    const personalChecks = sumGroupsProgress(personalGroups, draft.checks);
    const qualityP = calculateQualityProgress(draft.quality, effectiveCameras, kitchenConfig);
    const openingP = calculateBuffetOpeningProgress(draft.buffetOpening, kitchenConfig);
    const fryersDone = draft.fryers.filter(
      (f) => f.filtered && f.polars.trim() !== "" && parsePolarPercentage(f.polars) !== null,
    ).length;
    const periodicAll = evaluatePeriodicTasks(effectiveGroups, draft.periodicTasks, todayKey);
    const periodicOk = periodicAll.filter((e) => e.status === "ok" || e.status === "upcoming").length;
    const periodicAlert = periodicAll.filter((e) => e.status === "overdue" || e.status === "due").length;
    const showFryersZone = kitchenConfig?.hotelOps?.showFryers ?? true;

    const shiftCards: ZoneCardMeta[] = enabledBlocks.map((block) => {
      const zoneId = getZoneIdForBlockId(block.id);
      const blockGroups = zoneGroupsByBlock.get(block.id) ?? [];
      const groupP = sumGroupsProgress(blockGroups, draft.checks);
      const style = SHIFT_ZONE_STYLE[block.id];
      const includeTemps = block.includeTemperatures === true;
      const includeOrders = block.includeOrders === true;
      return {
        id: zoneId,
        title: block.shortLabel,
        description: `${block.timeWindow} · ${style.summaryHint}`,
        icon: style.icon,
        iconBgClass: style.iconBgClass,
        completed:
          groupP.completed +
          (includeTemps ? temps.completed : 0) +
          (includeOrders ? ordersSummary.completed : 0),
        total:
          groupP.total +
          (includeTemps ? temps.total : 0) +
          (includeOrders ? ordersSummary.total : 0),
        ...(includeTemps ? { alertCount: temps.outOfRangeCount } : {}),
        featuredGrid: true,
      };
    });

    const allZones: ZoneCardMeta[] = [
      ...shiftCards,
      {
        id: "calidad",
        title: "Calidad",
        description: "Bufet y Comida",
        icon: <Thermometer className="size-5" />,
        iconBgClass: "bg-rose-50 text-rose-500",
        completed: qualityP.completed + openingP.completed,
        total: qualityP.total + openingP.total,
        featuredGrid: enabledBlocks.length <= 3,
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
  }, [
    draft,
    effectiveCameras,
    effectiveGroups,
    effectiveSuppliersState.suppliers,
    enabledBlocks,
    kitchenConfig,
    ordersSummary,
    todayKey,
    zoneGroupsByBlock,
  ]);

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
  const isShiftZone =
    selectedZone === "manana" ||
    selectedZone === "mediodia" ||
    selectedZone === "tarde" ||
    selectedZone === "cierre";
  const selectedBlockId = isShiftZone
    ? getBlockIdForZoneId(selectedZone as ShiftZoneId)
    : null;
  const selectedBlock = selectedBlockId
    ? effectiveBlocks.find((b) => b.id === selectedBlockId)
    : undefined;

  const shiftGroups = isShiftZone && selectedBlockId
    ? selectedBlock?.enabled !== false
      ? (zoneGroupsByBlock.get(selectedBlockId) ?? [])
      : effectiveGroups.filter(
          (g) =>
            (selectedZone === "mediodia" ? g.shift === "tarde" : g.shift === selectedZone) &&
            !isPeriodicGroupId(g.id) &&
            g.items.length > 0,
        )
    : selectedZone === "personal"
      ? effectiveGroups.filter(
          (g) => g.shift === "personal" && !isPeriodicGroupId(g.id) && g.items.length > 0,
        )
      : [];

  const headerTitle = activeMeta?.title ?? selectedBlock?.shortLabel ?? "Zona";
  const showOrdersAndTemps = isShiftZone
    ? Boolean(selectedBlock ? selectedBlock.includeOrders || selectedBlock.includeTemperatures : selectedZone === "manana")
    : false;
  const showJarsSection = isShiftZone
    ? Boolean(selectedBlock ? selectedBlock.includeJars : selectedZone === "manana")
    : false;
  const showFryersInline =
    isShiftZone &&
    (kitchenConfig?.hotelOps?.showFryers ?? true) &&
    Boolean(selectedBlock ? selectedBlock.includeFryers : selectedZone === "tarde");
  const showPeriodicInline =
    isShiftZone &&
    Boolean(
      selectedBlock
        ? selectedBlock.groupIds.some((gid) => isPeriodicGroupId(gid))
        : selectedZone === "tarde",
    );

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
          <h1 className="truncate text-sm font-extrabold text-foreground">{headerTitle}</h1>
        </div>
        {activeMeta && (
          <span className="appcc-badge font-mono">
            {activeMeta.completed}/{activeMeta.total}
          </span>
        )}
      </div>

      {showOrdersAndTemps && (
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

      {showFryersInline && (
        <AppccFryers
          fryers={draft.fryers}
          limit={draft.fryerLimit}
          dateKey={draft.dateKey}
          oilChangeDays={kitchenConfig?.hotelOps?.fryerOilChangeDays}
          warningPolars={kitchenConfig?.hotelOps?.fryerWarningPolars}
          isMainAdmin={isMainAdmin}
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

      {showPeriodicInline && (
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

      {showJarsSection && (
        <AppccJars
          jars={draft.jars}
          dateKey={draft.dateKey}
          isMainAdmin={isMainAdmin}
          onChange={onJarsChange}
        />
      )}

      {selectedZone === "freidoras" && (
        <AppccFryers
          fryers={draft.fryers}
          limit={draft.fryerLimit}
          dateKey={draft.dateKey}
          oilChangeDays={kitchenConfig?.hotelOps?.fryerOilChangeDays}
          warningPolars={kitchenConfig?.hotelOps?.fryerWarningPolars}
          isMainAdmin={isMainAdmin}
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
          isMainAdmin={isMainAdmin}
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
