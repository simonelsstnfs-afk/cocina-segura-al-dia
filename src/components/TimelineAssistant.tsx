import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  Droplets,
  Lock,
  Plus,
  ShoppingBasket,
  Thermometer,
  User,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppccChecklistAccordion } from "@/components/AppccChecklistAccordion";
import { AppccFryers } from "@/components/AppccFryers";
import { AppccJars } from "@/components/AppccJars";
import { AppccKitchenOrders } from "@/components/AppccKitchenOrders";
import { AppccPeriodicTasksPanel } from "@/components/AppccPeriodicTasksPanel";
import { AppccTemperaturesSection } from "@/components/AppccTemperaturesSection";
import type { ZoneId } from "@/components/ZonesExplorer";
import {
  BUFFET_SEASON_LABELS,
  CAMARAS,
  CHECKLIST_GROUPS,
  SHIFT_LABELS,
  calculateBuffetOpeningProgress,
  calculateQualityProgress,
  createDefaultKitchenConfig,
  evaluateTemperature,
  getActiveQualityChecks,
  getActiveServiceSchedule,
  getQualityTemperatureSpecs,
  isPeriodicGroupId,
  isQualityCheckDone,
  parsePolarPercentage,
  resolveBuffetOpeningItems,
  resolveStaffDiningItems,
  sanitizeTemperatureInput,
  toggleTemperatureSign,
  type BuffetOpeningRecord,
  type CameraSpec,
  type ChecklistGroup,
  type DailyDraft,
  type FryerRecord,
  type JarsRecord,
  type KitchenConfig,
  type QualityRecord,
  type QualityShift,
  type SavedShiftRecord,
  type ServiceScheduleId,
  type ShiftId,
  type ShowCookingCleaningRecord,
} from "@/lib/appcc-data";
import type { KitchenOrderId, KitchenOrderRule } from "@/lib/kitchen-orders";
import { formatOnDutySummary, type KitchenSchedule } from "@/lib/kitchen-schedule";
import type { NotificationsSummary, NotificationsTabId } from "@/lib/reminders-engine";
import {
  TIMELINE_BLOCKS,
  advanceOpenStepsOnCompletion,
  getEnabledTimelineBlocks,
  getFirstIncompleteStepId,
  getGreetingForHour,
  getGroupProgress,
  getMatchingTimelineBlocks,
  getTemperaturesProgress,
  getTimelineBlockForMinutes,
  sortGroupsChronologicallyForBlock,
  type TimelineBlock,
  type TimelineBlockId,
  type TimelineStepState,
} from "@/lib/timeline-blocks";

interface TimelineAssistantProps {
  draft: DailyDraft;
  blocks?: TimelineBlock[] | undefined;
  checklistGroups?: ChecklistGroup[] | undefined;
  cameras?: CameraSpec[] | undefined;
  kitchenConfig?: KitchenConfig | undefined;
  supplierOrderRules?: ReadonlyArray<KitchenOrderRule> | undefined;
  todayKey: string;
  nowMinutes?: number | undefined;
  fechaTexto: string;
  userIdentity: string;
  isMainAdmin?: boolean | undefined;
  schedule: KitchenSchedule;
  progress: { completed: number; total: number; percent: number };
  outOfRange: Array<{ camera: CameraSpec; value: string }>;
  ordersSummary: { completed: number; total: number };
  todayShiftRecords: Partial<Record<ShiftId, SavedShiftRecord>>;
  onTempChange: (camId: string, value: string) => void;
  onToggleSign: (camId: string) => void;
  onCheckToggle: (key: string, checked: boolean) => void;
  onOrderToggle: (orderId: KitchenOrderId, done: boolean) => void;
  onQualityChange: (quality: QualityRecord) => void;
  onBuffetOpeningChange: (opening: BuffetOpeningRecord) => void;
  onFryersChange: (fryers: FryerRecord[]) => void;
  onFryerLimitChange: (limit: string) => void;
  onJarsChange: (jars: JarsRecord) => void;
  onShowCookingChange: (next: ShowCookingCleaningRecord) => void;
  onMarkShowCookingDoneToday: () => void;
  onMarkPeriodicDone: (key: string, intervalDays: number) => void;
  onSetPeriodicLastDone: (key: string, lastDoneDate: string, intervalDays: number) => void;
  notificationsSummary: NotificationsSummary;
  onOpenNotifications: (options?: { tab?: NotificationsTabId; openAddForm?: boolean }) => void;
  onOpenIncidentModal: () => void;
  onGoToZone: (zone?: ZoneId) => void;
  onGoToControl: (shift?: ShiftId) => void;
}

interface OperationalAccordionProps {
  title: string;
  subtitle: string;
  badgeText: string;
  icon: ReactNode;
  isComplete: boolean;
  hasAlert?: boolean;
  defaultOpen?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  children: ReactNode;
}

function OperationalAccordion({
  title,
  subtitle,
  badgeText,
  icon,
  isComplete,
  hasAlert = false,
  defaultOpen,
  isOpen,
  onToggleOpen,
  children,
}: OperationalAccordionProps) {
  const isControlled = isOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState<boolean>(() => defaultOpen ?? !isComplete);
  const resolvedOpen = isControlled ? isOpen : internalOpen;
  const prevCompleteRef = useRef(isComplete);

  useEffect(() => {
    if (!isControlled && !prevCompleteRef.current && isComplete) {
      setInternalOpen(false);
    }
    prevCompleteRef.current = isComplete;
  }, [isComplete, isControlled]);

  const cardClass = hasAlert
    ? "border border-destructive/40 bg-status-bad-bg/60 text-foreground shadow-[0_4px_20px_-4px_rgba(220,38,38,0.12)]"
    : isComplete
      ? "bg-primary text-primary-foreground shadow-[0_12px_28px_-10px_rgba(16,185,129,0.5)]"
      : "border border-border/80 bg-card text-foreground shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]";

  return (
    <section className={`overflow-hidden rounded-[22px] transition-all duration-200 ${cardClass}`}>
      <button
        type="button"
        aria-expanded={resolvedOpen}
        onClick={() => {
          if (isControlled) {
            onToggleOpen?.();
          } else {
            setInternalOpen((open) => !open);
          }
        }}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          {isComplete && !hasAlert ? (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-2xs">
              <Check className="size-5 stroke-[2.75]" />
            </span>
          ) : (
            <span
              className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
                hasAlert
                  ? "bg-destructive/15 text-destructive"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h3
              className={`truncate text-[15px] font-bold tracking-tight ${
                hasAlert
                  ? "text-destructive"
                  : isComplete
                    ? "text-white"
                    : "text-foreground"
              }`}
            >
              {title}
            </h3>
            <p
              className={`mt-0.5 truncate text-xs font-medium ${
                isComplete && !hasAlert ? "text-white/85" : "text-muted-foreground"
              }`}
            >
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
              hasAlert
                ? "bg-destructive/15 text-destructive"
                : isComplete
                  ? "bg-white/20 text-white"
                  : "bg-secondary text-muted-foreground"
            }`}
          >
            {badgeText}
          </span>
          <ChevronDown
            className={`size-5 transition-transform duration-200 ${
              isComplete && !hasAlert ? "text-white/90" : "text-muted-foreground"
            } ${resolvedOpen ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {resolvedOpen && (
        <div
          className={
            isComplete && !hasAlert
              ? "mx-2.5 mb-2.5 rounded-2xl bg-card p-3.5 text-foreground"
              : "border-t border-border/60 px-4 pb-4 pt-3"
          }
        >
          {children}
        </div>
      )}
    </section>
  );
}

const NUMERIC_STEP_IDS = new Set(["temperatures", "fryers", "quality"]);

export function TimelineAssistant({
  draft,
  blocks,
  checklistGroups,
  cameras,
  kitchenConfig,
  supplierOrderRules,
  todayKey,
  nowMinutes,
  fechaTexto,
  userIdentity,
  isMainAdmin = true,
  schedule,
  progress,
  outOfRange,
  ordersSummary,
  todayShiftRecords,
  onTempChange,
  onToggleSign,
  onCheckToggle,
  onOrderToggle,
  onQualityChange,
  onBuffetOpeningChange,
  onFryersChange,
  onFryerLimitChange,
  onJarsChange,
  onShowCookingChange,
  onMarkShowCookingDoneToday,
  onMarkPeriodicDone,
  onSetPeriodicLastDone,
  notificationsSummary,
  onOpenNotifications,
  onOpenIncidentModal,
  onGoToZone,
  onGoToControl,
}: TimelineAssistantProps) {
  const effectiveBlocks = blocks ?? TIMELINE_BLOCKS;
  const visibleBlocks = useMemo(() => getEnabledTimelineBlocks(effectiveBlocks), [effectiveBlocks]);
  const effectiveGroups = checklistGroups ?? CHECKLIST_GROUPS;
  const effectiveCameras = cameras ?? CAMARAS;
  const effectiveConfig = useMemo(
    () => kitchenConfig ?? draft.kitchenConfig ?? createDefaultKitchenConfig(),
    [draft.kitchenConfig, kitchenConfig],
  );
  const hotelOps = effectiveConfig.hotelOps;
  const seasonalEnabled = effectiveConfig.seasonalEnabled !== false;
  const currentMinutes = useMemo(() => {
    if (nowMinutes !== undefined) return nowMinutes;
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }, [nowMinutes]);
  const currentHour = Math.floor((((Math.round(currentMinutes) % 1440) + 1440) % 1440) / 60);
  const matchingBlocks = useMemo(
    () => getMatchingTimelineBlocks(currentMinutes, visibleBlocks),
    [currentMinutes, visibleBlocks],
  );
  const matchingBlockIds = useMemo(
    () => new Set(matchingBlocks.map((b) => b.id)),
    [matchingBlocks],
  );
  const realTimeBlock = useMemo(
    () => getTimelineBlockForMinutes(currentMinutes, visibleBlocks),
    [currentMinutes, visibleBlocks],
  );
  const [selectedBlockId, setSelectedBlockId] = useState<TimelineBlockId>(() => realTimeBlock.id);
  const [isHeaderCompact, setIsHeaderCompact] = useState(false);
  const tasksScrollRef = useRef<HTMLDivElement | null>(null);
  const compactLockUntilRef = useRef(0);
  const lastScrollTopRef = useRef(0);

  const activeBlock = useMemo(
    () => visibleBlocks.find((b) => b.id === selectedBlockId) ?? realTimeBlock,
    [visibleBlocks, realTimeBlock, selectedBlockId],
  );

  useEffect(() => {
    compactLockUntilRef.current = Date.now() + 260;
    lastScrollTopRef.current = 0;
    setIsHeaderCompact(false);
    tasksScrollRef.current?.scrollTo?.({ top: 0 });
  }, [activeBlock.id]);

  const handleTasksScroll = () => {
    const el = tasksScrollRef.current;
    if (!el) return;
    const nextTop = el.scrollTop;
    const prevTop = lastScrollTopRef.current;
    lastScrollTopRef.current = nextTop;

    if (Date.now() < compactLockUntilRef.current) return;

    if (!isHeaderCompact && nextTop > 28 && nextTop >= prevTop) {
      compactLockUntilRef.current = Date.now() + 320;
      setIsHeaderCompact(true);
    } else if (isHeaderCompact && nextTop <= 4 && nextTop < prevTop) {
      compactLockUntilRef.current = Date.now() + 320;
      setIsHeaderCompact(false);
    }
  };

  const dailyBlockGroups = useMemo(() => {
    const groups = activeBlock.groupIds
      .map((id) => effectiveGroups.find((g) => g.id === id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g))
      .filter((g) => !isPeriodicGroupId(g.id) && g.items.length > 0);
    return sortGroupsChronologicallyForBlock(groups, activeBlock.startMinutes);
  }, [activeBlock.groupIds, activeBlock.startMinutes, effectiveGroups]);

  const tempsProgress = useMemo(
    () => getTemperaturesProgress(draft.temps, effectiveCameras),
    [draft.temps, effectiveCameras],
  );
  const fryersDoneCount = useMemo(
    () =>
      draft.fryers.filter(
        (f) => f.filtered && f.polars.trim() !== "" && parsePolarPercentage(f.polars) !== null,
      ).length,
    [draft.fryers],
  );
  const fryersComplete = draft.fryers.length > 0 && fryersDoneCount === draft.fryers.length;
  const jarsComplete = Boolean(draft.jars.lastChange.trim());

  const qualityContext = useMemo(() => {
    const qualityShift = activeBlock.qualityHintShift;
    if (!qualityShift) return null;
    const svc = hotelOps.qualityServices[qualityShift];
    if (!svc || !svc.enabled) return null;

    const serviceScheduleMap: Record<QualityShift, Extract<ServiceScheduleId, "desayuno" | "almuerzo" | "cena">> = {
      manana: "desayuno",
      tarde: "almuerzo",
      noche: "cena",
    };
    const serviceHours = getActiveServiceSchedule(
      serviceScheduleMap[qualityShift],
      effectiveConfig,
      draft.buffetOpening.season,
    ).activeRange;

    const buffetItemId =
      qualityShift === "manana"
        ? "poolBarOk"
        : qualityShift === "tarde"
          ? "lunchOk"
          : "dinnerOk";
    const staffItemId =
      qualityShift === "manana"
        ? "staffBreakfastOk"
        : qualityShift === "tarde"
          ? "staffLunchOk"
          : "staffDinnerOk";

    const showBuffetItem =
      svc.includeBuffetOpening && (qualityShift !== "manana" || hotelOps.showPoolBar);
    const resolvedBuffetItems = resolveBuffetOpeningItems(
      effectiveConfig,
      draft.buffetOpening.season,
    );
    const buffetItem = showBuffetItem
      ? resolvedBuffetItems.find((b) => b.id === buffetItemId)
      : undefined;

    const showStaffItem = hotelOps.showStaffDining && svc.includeStaffDiningOpening;
    const resolvedStaffItems = resolveStaffDiningItems(
      effectiveConfig,
      draft.buffetOpening.season,
    );
    const staffItem = showStaffItem
      ? resolvedStaffItems.find((s) => s.id === staffItemId)
      : undefined;

    const activeChecks = getActiveQualityChecks(effectiveConfig);
    const shiftQualityRow = draft.quality[qualityShift];
    const tempSpecs = getQualityTemperatureSpecs(effectiveCameras).filter(({ field }) =>
      field === "coldTemp" ? svc.includeColdTemp : svc.includeHotTemp,
    );

    const completed =
      (buffetItem && draft.buffetOpening[buffetItem.id] ? 1 : 0) +
      (staffItem && draft.buffetOpening[staffItem.id] ? 1 : 0) +
      activeChecks.filter((c) => isQualityCheckDone(shiftQualityRow, c.id)).length +
      tempSpecs.filter(
        ({ field, camera }) =>
          evaluateTemperature(shiftQualityRow[field], camera.min, camera.max) !== "pendiente",
      ).length;

    const total =
      (buffetItem ? 1 : 0) +
      (staffItem ? 1 : 0) +
      activeChecks.length +
      tempSpecs.length;

    const outOfRangeCount = tempSpecs.filter(
      ({ field, camera }) =>
        evaluateTemperature(shiftQualityRow[field], camera.min, camera.max) === "fuera",
    ).length;

    return {
      qualityShift,
      serviceLabel: svc.label,
      serviceHours,
      buffetItem,
      staffItem,
      activeChecks,
      shiftQualityRow,
      tempSpecs,
      completed,
      total,
      outOfRangeCount,
      isComplete: completed === total && outOfRangeCount === 0,
    };
  }, [
    activeBlock.qualityHintShift,
    draft.buffetOpening,
    draft.quality,
    effectiveCameras,
    effectiveConfig,
    hotelOps.qualityServices,
    hotelOps.showPoolBar,
    hotelOps.showStaffDining,
  ]);

  const blockStats = useMemo(() => {
    let completed = 0;
    let total = 0;
    for (const group of dailyBlockGroups) {
      const gp = getGroupProgress(group, draft.checks);
      completed += gp.completed;
      total += gp.total;
    }
    if (activeBlock.includeTemperatures) {
      completed += tempsProgress.completed;
      total += tempsProgress.total;
    }
    if (activeBlock.includeOrders && ordersSummary.total > 0) {
      completed += ordersSummary.completed;
      total += ordersSummary.total;
    }
    if (qualityContext && qualityContext.total > 0) {
      completed += qualityContext.completed;
      total += qualityContext.total;
    }
    const percent = total > 0 ? Math.round((completed / total) * 100) : 100;
    const isBlockComplete =
      completed === total &&
      (!activeBlock.includeTemperatures || tempsProgress.outOfRangeCount === 0) &&
      (!qualityContext || qualityContext.outOfRangeCount === 0);
    return { completed, total, percent, isBlockComplete };
  }, [activeBlock, dailyBlockGroups, draft.checks, ordersSummary, qualityContext, tempsProgress]);

  const qualityProgress = useMemo(
    () => calculateQualityProgress(draft.quality, effectiveCameras, effectiveConfig),
    [draft.quality, effectiveCameras, effectiveConfig],
  );
  const openingProgress = useMemo(
    () => calculateBuffetOpeningProgress(draft.buffetOpening, effectiveConfig),
    [draft.buffetOpening, effectiveConfig],
  );

  const firstName = userIdentity.split(" (")[0]?.split(" ")[0] || "Chef";
  const greeting = getGreetingForHour(currentHour);
  const shiftRecord = todayShiftRecords[activeBlock.shift];

  const dailySteps = useMemo<TimelineStepState[]>(() => {
    const steps: TimelineStepState[] = [];
    if (activeBlock.includeOrders && ordersSummary.total > 0) {
      steps.push({ id: "orders", isComplete: ordersSummary.completed === ordersSummary.total });
    }
    if (activeBlock.includeTemperatures) {
      steps.push({ id: "temperatures", isComplete: tempsProgress.isComplete });
    }
    if (activeBlock.includeFryers) {
      steps.push({ id: "fryers", isComplete: fryersComplete });
    }
    if (qualityContext && qualityContext.total > 0) {
      steps.push({ id: "quality", isComplete: qualityContext.isComplete });
    }
    for (const group of dailyBlockGroups) {
      steps.push({
        id: group.id,
        isComplete: getGroupProgress(group, draft.checks).isComplete,
      });
    }
    return steps;
  }, [
    activeBlock.includeFryers,
    activeBlock.includeOrders,
    activeBlock.includeTemperatures,
    dailyBlockGroups,
    draft.checks,
    fryersComplete,
    ordersSummary.completed,
    ordersSummary.total,
    qualityContext,
    tempsProgress.isComplete,
  ]);

  const contextKey = `${activeBlock.id}:${todayKey}`;
  const [openStepIds, setOpenStepIds] = useState<string[]>(() => {
    const first = getFirstIncompleteStepId(dailySteps);
    return first ? [first] : [];
  });
  const prevCompleteMapRef = useRef<Record<string, boolean>>({});
  const numericTimersRef = useRef<Record<string, number>>({});
  const lastContextKeyRef = useRef<string>(contextKey);
  const dailyStepsRef = useRef(dailySteps);
  dailyStepsRef.current = dailySteps;

  useEffect(() => {
    const initialMap: Record<string, boolean> = {};
    for (const step of dailySteps) {
      initialMap[step.id] = step.isComplete;
    }
    prevCompleteMapRef.current = initialMap;
    // Initialize completion baseline once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      for (const timerId of Object.values(numericTimersRef.current)) {
        window.clearTimeout(timerId);
      }
      numericTimersRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (lastContextKeyRef.current !== contextKey) {
      for (const timerId of Object.values(numericTimersRef.current)) {
        window.clearTimeout(timerId);
      }
      numericTimersRef.current = {};
      lastContextKeyRef.current = contextKey;

      const resetMap: Record<string, boolean> = {};
      for (const step of dailySteps) {
        resetMap[step.id] = step.isComplete;
      }
      prevCompleteMapRef.current = resetMap;
      const first = getFirstIncompleteStepId(dailySteps);
      setOpenStepIds(first ? [first] : []);
      return;
    }

    const newlyCompletedCheckboxIds: string[] = [];

    for (const step of dailySteps) {
      const wasComplete = Boolean(prevCompleteMapRef.current[step.id]);
      if (!step.isComplete) {
        const pendingTimer = numericTimersRef.current[step.id];
        if (pendingTimer !== undefined) {
          window.clearTimeout(pendingTimer);
          delete numericTimersRef.current[step.id];
        }
        prevCompleteMapRef.current[step.id] = false;
        continue;
      }

      if (wasComplete) continue;

      if (NUMERIC_STEP_IDS.has(step.id)) {
        const existingTimer = numericTimersRef.current[step.id];
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
        }
        const targetStepId = step.id;
        numericTimersRef.current[targetStepId] = window.setTimeout(() => {
          delete numericTimersRef.current[targetStepId];
          prevCompleteMapRef.current[targetStepId] = true;
          setOpenStepIds((prev) =>
            advanceOpenStepsOnCompletion(prev, dailyStepsRef.current, [targetStepId]),
          );
        }, 1000);
      } else {
        prevCompleteMapRef.current[step.id] = true;
        newlyCompletedCheckboxIds.push(step.id);
      }
    }

    if (newlyCompletedCheckboxIds.length > 0) {
      setOpenStepIds((prev) =>
        advanceOpenStepsOnCompletion(prev, dailySteps, newlyCompletedCheckboxIds),
      );
    }
  }, [contextKey, dailySteps, draft.fryers, draft.quality, draft.temps]);

  const handleToggleStep = (stepId: string) => {
    setOpenStepIds((prev) =>
      prev.includes(stepId) ? prev.filter((id) => id !== stepId) : [...prev, stepId],
    );
  };

  const compactSummaryParts: string[] = [];
  if (notificationsSummary.undoneManualCount > 0) {
    compactSummaryParts.push(
      `${notificationsSummary.undoneManualCount} ${
        notificationsSummary.undoneManualCount === 1 ? "relevo" : "relevos"
      }`,
    );
  }
  if (notificationsSummary.suggestions.length > 0) {
    compactSummaryParts.push(
      `${notificationsSummary.suggestions.length} ${
        notificationsSummary.suggestions.length === 1 ? "sugerencia" : "sugerencias"
      }`,
    );
  }
  const alertsAndCadencesCount =
    notificationsSummary.urgentAlerts.length + notificationsSummary.periodicSummary.actionableCount;
  if (alertsAndCadencesCount > 0) {
    compactSummaryParts.push(
      `${alertsAndCadencesCount} ${alertsAndCadencesCount === 1 ? "aviso" : "avisos"}`,
    );
  }

  const startHourLabel = activeBlock.timeWindow.split(/[–-]/)[0]?.trim() || "";
  const activeBlockIdx = visibleBlocks.findIndex((b) => b.id === activeBlock.id);
  const nextBlock =
    activeBlockIdx >= 0 && activeBlockIdx + 1 < visibleBlocks.length
      ? visibleBlocks[activeBlockIdx + 1]
      : undefined;
  const nextBlockStartHour = nextBlock?.timeWindow.split(/[–-]/)[0]?.trim() || "";
  const isKitchenBetweenShifts = matchingBlocks.length === 0;
  const tabGridClass =
    visibleBlocks.length === 1
      ? "grid-cols-1"
      : visibleBlocks.length === 2
        ? "grid-cols-2"
        : visibleBlocks.length === 3
          ? "grid-cols-3"
          : "grid-cols-4";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="relative z-10 shrink-0 space-y-2">
        <section
          aria-label="Progreso y control de turno"
          data-compact={isHeaderCompact ? "true" : "false"}
          className={
            isHeaderCompact
              ? "relative overflow-hidden rounded-2xl border border-border/80 bg-card px-2 py-1.5 shadow-2xs transition-all duration-200"
              : "rounded-[24px] border border-border/75 bg-card p-3.5 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)] transition-all duration-200 sm:p-4"
          }
        >
          {isHeaderCompact ? (
            <>
              <div className="flex items-center gap-1.5 pb-0.5">
                <div
                  className={`grid ${tabGridClass} min-w-0 flex-1 gap-0.5 rounded-xl bg-secondary/90 p-0.5`}
                  role="tablist"
                  aria-label="Bloques horarios del turno"
                >
                  {visibleBlocks.map((block) => {
                    const isSelected = block.id === activeBlock.id;
                    const isLive = matchingBlockIds.has(block.id);
                    return (
                      <button
                        key={block.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSelectedBlockId(block.id)}
                        className={`flex min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-1 text-[11px] font-bold transition-all ${
                          isSelected
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {isLive && (
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-primary"
                          />
                        )}
                        <span className="truncate">{block.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  aria-label="Expandir resumen del turno"
                  title="Ver detalle de progreso del turno"
                  onClick={() => {
                    compactLockUntilRef.current = Date.now() + 260;
                    lastScrollTopRef.current = 0;
                    setIsHeaderCompact(false);
                    tasksScrollRef.current?.scrollTo?.({ top: 0, behavior: "smooth" });
                  }}
                  className="shrink-0 rounded-xl bg-primary/10 px-2 py-1 font-mono text-[11px] font-extrabold text-primary transition-colors hover:bg-primary/15"
                >
                  {blockStats.completed}/{blockStats.total}
                </button>
              </div>
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[3px] bg-secondary"
              >
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${blockStats.percent}%` }}
                />
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                    {isKitchenBetweenShifts
                      ? `FUERA DE TURNO · PRÓXIMO: ${realTimeBlock.shortLabel}`
                      : matchingBlockIds.has(activeBlock.id)
                        ? `TURNO EN CURSO · ${activeBlock.timeWindow}`
                        : `TURNO PROGRAMADO · ${activeBlock.timeWindow}`}
                  </p>
                  <h1 className="mt-1 flex flex-wrap items-baseline gap-2 text-2xl font-extrabold tracking-tight text-foreground">
                    <span>{activeBlock.shortLabel}</span>
                    {startHourLabel && (
                      <span className="font-mono text-lg font-medium text-muted-foreground">
                        · {startHourLabel}
                      </span>
                    )}
                  </h1>
                  <p className="mt-1 truncate text-xs font-medium text-muted-foreground">
                    {greeting}, {firstName} · {formatOnDutySummary(schedule, todayKey)}
                  </p>
                </div>
                <span className="appcc-icon-ring" title={fechaTexto || "Hoy"}>
                  <User className="size-5" />
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${blockStats.percent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Día global: {progress.percent}%</span>
                  <span>
                    {blockStats.completed} de {blockStats.total} controles superados
                  </span>
                </div>
              </div>

              <div
                className={`mt-3 grid ${tabGridClass} gap-1 rounded-2xl bg-secondary/90 p-1`}
                role="tablist"
                aria-label="Bloques horarios del turno"
              >
                {visibleBlocks.map((block) => {
                  const isSelected = block.id === activeBlock.id;
                  const isLive = matchingBlockIds.has(block.id);
                  return (
                    <button
                      key={block.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedBlockId(block.id)}
                      className={`rounded-xl px-1.5 py-2 text-center text-[11px] font-bold transition-all ${
                        isSelected
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span className="block truncate">{block.shortLabel}</span>
                      {isLive && (
                        <span className="mt-0.5 block text-[9px] font-extrabold uppercase text-primary">
                          ● En curso
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {outOfRange.length > 0 ? (
          <div
            role="alert"
            data-testid="timeline-alerts-bar"
            className="appcc-alert flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                {outOfRange.length} temperatura(s) fuera de rango. Registra foto y acción correctiva.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenIncidentModal}
              className="rounded-xl bg-destructive px-3 py-1.5 text-xs font-extrabold text-destructive-foreground"
            >
              Abrir cámara
            </button>
          </div>
        ) : (
          compactSummaryParts.length > 0 && (
            <div
              data-testid="timeline-alerts-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/80 bg-card px-3.5 py-2 shadow-2xs"
            >
              <button
                type="button"
                onClick={() => onOpenNotifications()}
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold text-foreground hover:text-primary"
              >
                <Bell
                  className={`size-4 shrink-0 ${
                    notificationsSummary.badgeTone === "critical"
                      ? "text-destructive"
                      : "text-primary"
                  }`}
                />
                <span className="truncate">{compactSummaryParts.join(" · ")}</span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenNotifications({ tab: "relevo", openAddForm: true })}
                  className="inline-flex items-center gap-1 rounded-xl bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground hover:bg-accent"
                >
                  <Plus className="size-3" />
                  Relevo
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNotifications()}
                  className="rounded-xl bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-95"
                >
                  Ver
                </button>
              </div>
            </div>
          )
        )}
      </div>

      <div
        ref={tasksScrollRef}
        onScroll={handleTasksScroll}
        data-testid="timeline-tasks-scroll"
        className="-mx-1 min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-1 pt-0.5 pb-[calc(8rem+env(safe-area-inset-bottom))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >

      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold text-foreground">{activeBlock.title}</h2>
          <p className="text-xs text-muted-foreground">{activeBlock.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {outOfRange.length === 0 && compactSummaryParts.length === 0 && (
            <button
              type="button"
              onClick={() => onOpenNotifications({ tab: "relevo", openAddForm: true })}
              className="inline-flex items-center gap-1 rounded-xl bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground hover:bg-accent"
            >
              <Plus className="size-3" />
              Relevo
            </button>
          )}
          <button
            type="button"
            onClick={() => onGoToZone()}
            className="shrink-0 text-xs font-bold text-primary hover:underline"
          >
            Ver todo →
          </button>
        </div>
      </div>

      {blockStats.isBlockComplete && (
        <section className="flex flex-col items-center justify-center gap-2.5 py-4 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <Lock className="size-5" />
          </span>
          <div className="max-w-xs space-y-1">
            <p className="text-xs font-semibold text-muted-foreground">
              {shiftRecord
                ? `Turno ${SHIFT_LABELS[activeBlock.shift]} completado y firmado por ${shiftRecord.quien}.`
                : nextBlock
                  ? `Controles de ${nextBlock.shortLabel.toLowerCase()} previstos a partir de las ${nextBlockStartHour || "próxima franja"}h`
                  : "Todos los controles de este turno están completados ✓"}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onGoToControl(activeBlock.shift)}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm"
            >
              {shiftRecord ? "Ver en Control" : `Firmar turno ${SHIFT_LABELS[activeBlock.shift]}`}
              <ArrowRight className="size-3.5" />
            </button>
            {nextBlock && (
              <button
                type="button"
                onClick={() => setSelectedBlockId(nextBlock.id)}
                className="rounded-full border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-secondary"
              >
                Ver {nextBlock.shortLabel}
              </button>
            )}
          </div>
        </section>
      )}

      {activeBlock.includeOrders && ordersSummary.total > 0 && (
        <OperationalAccordion
          title="PEDIDOS DE COCINA — HOY"
          subtitle={
            ordersSummary.completed === ordersSummary.total
              ? "Completado ✓"
              : `${ordersSummary.completed} de ${ordersSummary.total} pedidos confirmados`
          }
          badgeText={`${ordersSummary.completed}/${ordersSummary.total}`}
          icon={<ShoppingBasket className="size-4" />}
          isComplete={ordersSummary.completed === ordersSummary.total}
          isOpen={openStepIds.includes("orders")}
          onToggleOpen={() => handleToggleStep("orders")}
        >
          <AppccKitchenOrders
            dateKey={todayKey}
            ordersDone={draft.ordersDone ?? {}}
            rules={supplierOrderRules}
            onToggleOrder={onOrderToggle}
            onOpenSuppliers={() => onGoToZone("proveedores")}
          />
        </OperationalAccordion>
      )}

      {activeBlock.includeTemperatures && (
        <OperationalAccordion
          title="TEMPERATURAS DE CÁMARAS Y EQUIPOS"
          subtitle={
            tempsProgress.outOfRangeCount > 0
              ? `${tempsProgress.outOfRangeCount} equipo(s) fuera de rango`
              : tempsProgress.isComplete
                ? `Las ${tempsProgress.total} mediciones en rango ✓`
                : `${tempsProgress.completed} de ${tempsProgress.total} equipos registrados`
          }
          badgeText={`${tempsProgress.completed}/${tempsProgress.total}`}
          icon={<Thermometer className="size-4" />}
          isComplete={tempsProgress.isComplete}
          hasAlert={tempsProgress.outOfRangeCount > 0}
          isOpen={openStepIds.includes("temperatures")}
          onToggleOpen={() => handleToggleStep("temperatures")}
        >
          <AppccTemperaturesSection
            embedded
            temps={draft.temps}
            cameras={effectiveCameras}
            outOfRange={outOfRange}
            onTempChange={onTempChange}
            onToggleSign={onToggleSign}
            onOpenIncidentModal={onOpenIncidentModal}
          />
        </OperationalAccordion>
      )}

      {activeBlock.includeFryers && (
        <OperationalAccordion
          title="FREIDORAS Y COMPONENTES POLARES"
          subtitle={
            fryersComplete
              ? "Filtrado y polares registrados ✓"
              : `${fryersDoneCount} de ${draft.fryers.length} freidora(s) revisadas`
          }
          badgeText={`${fryersDoneCount}/${draft.fryers.length}`}
          icon={<Droplets className="size-4" />}
          isComplete={fryersComplete}
          isOpen={openStepIds.includes("fryers")}
          onToggleOpen={() => handleToggleStep("fryers")}
        >
          <AppccFryers
            fryers={draft.fryers}
            limit={draft.fryerLimit}
            dateKey={draft.dateKey}
            oilChangeDays={hotelOps.fryerOilChangeDays}
            warningPolars={hotelOps.fryerWarningPolars}
            isMainAdmin={isMainAdmin}
            onChange={onFryersChange}
            onLimitChange={onFryerLimitChange}
          />
        </OperationalAccordion>
      )}

      {qualityContext && qualityContext.total > 0 && (
        <OperationalAccordion
          key={`quality-${qualityContext.qualityShift}`}
          title={`CALIDAD PRE-SERVICIO · ${qualityContext.serviceLabel.toUpperCase()}`}
          subtitle={
            qualityContext.outOfRangeCount > 0
              ? `${qualityContext.outOfRangeCount} temperatura(s) de bufet fuera de rango`
              : qualityContext.isComplete
                ? `${qualityContext.serviceLabel} (${qualityContext.serviceHours}) revisado ✓`
                : `${qualityContext.serviceHours} · ${qualityContext.completed} de ${qualityContext.total} controles pre-apertura`
          }
          badgeText={`${qualityContext.completed}/${qualityContext.total}`}
          icon={<ClipboardCheck className="size-4" />}
          isComplete={qualityContext.isComplete}
          hasAlert={qualityContext.outOfRangeCount > 0}
          isOpen={openStepIds.includes("quality")}
          onToggleOpen={() => handleToggleStep("quality")}
        >
          <div className="space-y-3">
            {(qualityContext.buffetItem || qualityContext.staffItem) && (
              <div className="space-y-2">
                {qualityContext.buffetItem && (
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 select-none transition-colors ${
                      draft.buffetOpening[qualityContext.buffetItem.id]
                        ? "border-primary/25 bg-status-ok-bg/75"
                        : "border-border/90 bg-card hover:border-primary/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={draft.buffetOpening[qualityContext.buffetItem.id]}
                      onChange={(e) =>
                        onBuffetOpeningChange({
                          ...draft.buffetOpening,
                          [qualityContext.buffetItem!.id]: e.target.checked,
                        })
                      }
                    />
                    <span
                      aria-hidden="true"
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                        draft.buffetOpening[qualityContext.buffetItem.id]
                          ? "bg-primary text-white"
                          : "border-2 border-muted-foreground/35 bg-card"
                      }`}
                    >
                      {draft.buffetOpening[qualityContext.buffetItem.id] && (
                        <Check className="size-3.5 stroke-[3]" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm font-medium ${
                          draft.buffetOpening[qualityContext.buffetItem.id]
                            ? "text-foreground/65 line-through"
                            : "text-foreground"
                        }`}
                      >
                        {qualityContext.buffetItem.title}
                      </span>
                      <span className="block font-mono text-[11px] text-muted-foreground">
                        {qualityContext.buffetItem.hasSeasonalDiff && seasonalEnabled
                          ? `${BUFFET_SEASON_LABELS[draft.buffetOpening.season]}: ${qualityContext.buffetItem.hours[draft.buffetOpening.season]}`
                          : qualityContext.buffetItem.activeHours}
                      </span>
                    </span>
                  </label>
                )}
                {qualityContext.staffItem && (
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 select-none transition-colors ${
                      draft.buffetOpening[qualityContext.staffItem.id]
                        ? "border-primary/25 bg-status-ok-bg/75"
                        : "border-border/90 bg-card hover:border-primary/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={draft.buffetOpening[qualityContext.staffItem.id]}
                      onChange={(e) =>
                        onBuffetOpeningChange({
                          ...draft.buffetOpening,
                          [qualityContext.staffItem!.id]: e.target.checked,
                        })
                      }
                    />
                    <span
                      aria-hidden="true"
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                        draft.buffetOpening[qualityContext.staffItem.id]
                          ? "bg-primary text-white"
                          : "border-2 border-muted-foreground/35 bg-card"
                      }`}
                    >
                      {draft.buffetOpening[qualityContext.staffItem.id] && (
                        <Check className="size-3.5 stroke-[3]" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm font-medium ${
                          draft.buffetOpening[qualityContext.staffItem.id]
                            ? "text-foreground/65 line-through"
                            : "text-foreground"
                        }`}
                      >
                        {qualityContext.staffItem.title}
                      </span>
                      <span className="block font-mono text-[11px] text-muted-foreground">
                        {qualityContext.staffItem.hours}
                      </span>
                    </span>
                  </label>
                )}
              </div>
            )}

            <div className="space-y-2">
              {qualityContext.activeChecks.map((check) => {
                const checked = isQualityCheckDone(qualityContext.shiftQualityRow, check.id);
                return (
                  <label
                    key={check.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 select-none transition-colors ${
                      checked
                        ? "border-primary/25 bg-status-ok-bg/75"
                        : "border-border/90 bg-card hover:border-primary/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={(e) => {
                        const row = qualityContext.shiftQualityRow;
                        const nextRow =
                          check.id === "customerFood"
                            ? { ...row, customerFood: e.target.checked }
                            : check.id === "staffFood"
                              ? { ...row, staffFood: e.target.checked }
                              : check.id === "buffetSetup"
                                ? { ...row, buffetSetup: e.target.checked }
                                : {
                                    ...row,
                                    customChecks: {
                                      ...(row.customChecks ?? {}),
                                      [check.id]: e.target.checked,
                                    },
                                  };
                        onQualityChange({
                          ...draft.quality,
                          [qualityContext.qualityShift]: nextRow,
                        });
                      }}
                    />
                    <span
                      aria-hidden="true"
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                        checked
                          ? "bg-primary text-white"
                          : "border-2 border-muted-foreground/35 bg-card"
                      }`}
                    >
                      {checked && <Check className="size-3.5 stroke-[3]" />}
                    </span>
                    <span
                      className={`flex-1 text-sm font-medium ${
                        checked ? "text-foreground/65 line-through" : "text-foreground"
                      }`}
                    >
                      {check.label}
                    </span>
                  </label>
                );
              })}

              {qualityContext.tempSpecs.map(({ field, camera }) => {
                const value = qualityContext.shiftQualityRow[field];
                const status = evaluateTemperature(value, camera.min, camera.max);
                const id = `timeline-quality-${qualityContext.qualityShift}-${field}`;
                return (
                  <div key={field} className="appcc-row">
                    <label htmlFor={id} className="min-w-0 flex-1 text-sm font-medium">
                      {camera.name}
                      <span className="block font-mono text-[11px] text-muted-foreground">
                        {camera.min} a {camera.max}°C
                      </span>
                    </label>
                    <div className="flex shrink-0 items-stretch overflow-hidden rounded-xl border border-input bg-card">
                      <button
                        type="button"
                        aria-label={`Signo menos ${camera.name} ${qualityContext.serviceLabel}`}
                        aria-pressed={value.startsWith("-")}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          onQualityChange({
                            ...draft.quality,
                            [qualityContext.qualityShift]: {
                              ...qualityContext.shiftQualityRow,
                              [field]: toggleTemperatureSign(value),
                            },
                          })
                        }
                        className="flex w-8 shrink-0 items-center justify-center border-r border-input bg-secondary font-mono text-base font-bold text-secondary-foreground"
                      >
                        −
                      </button>
                      <input
                        id={id}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="°C"
                        value={value}
                        onChange={(e) =>
                          onQualityChange({
                            ...draft.quality,
                            [qualityContext.qualityShift]: {
                              ...qualityContext.shiftQualityRow,
                              [field]: sanitizeTemperatureInput(e.target.value),
                            },
                          })
                        }
                        className="w-[68px] bg-transparent px-1.5 py-2 text-right font-mono text-sm font-medium focus:outline-none"
                      />
                    </div>
                    <span
                      className={`appcc-badge min-w-[74px] text-center ${
                        status === "ok"
                          ? "appcc-badge-ok"
                          : status === "fuera"
                            ? "appcc-badge-bad"
                            : ""
                      }`}
                    >
                      {status === "ok" ? "OK ✓" : status === "fuera" ? "FUERA ❌" : "PENDIENTE"}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
              <span>
                Global Calidad: {qualityProgress.completed + openingProgress.completed}/
                {qualityProgress.total + openingProgress.total}
              </span>
              <button
                type="button"
                onClick={() => onGoToZone("calidad")}
                className="font-extrabold text-primary hover:underline"
              >
                {seasonalEnabled
                  ? `Ver servicios y temporada (${BUFFET_SEASON_LABELS[draft.buffetOpening.season]}) →`
                  : "Ver servicios y calidad →"}
              </button>
            </div>
          </div>
        </OperationalAccordion>
      )}

      <div className="space-y-3">
        {dailyBlockGroups.map((group) => (
          <AppccChecklistAccordion
            key={`${activeBlock.id}-${group.id}`}
            group={group}
            checks={draft.checks}
            onCheckToggle={onCheckToggle}
            isOpen={openStepIds.includes(group.id)}
            onToggleOpen={() => handleToggleStep(group.id)}
            timeBadge={group.scheduledTime}
          />
        ))}
      </div>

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
        onGoToAllPeriodic={() => onGoToZone("periodicas")}
      />

      {activeBlock.includeJars && (
        <OperationalAccordion
          title="BOTES DE ESPECIAS, SAL Y AZÚCAR"
          subtitle={jarsComplete ? `Último cambio: ${draft.jars.lastChange}` : "Revisión de cambio periódico"}
          badgeText={jarsComplete ? "OK" : "Revisar"}
          icon={<CalendarClock className="size-4" />}
          isComplete={jarsComplete}
          defaultOpen={false}
        >
          <AppccJars
            jars={draft.jars}
            dateKey={draft.dateKey}
            isMainAdmin={isMainAdmin}
            onChange={onJarsChange}
          />
        </OperationalAccordion>
      )}
      </div>
    </div>
  );
}
