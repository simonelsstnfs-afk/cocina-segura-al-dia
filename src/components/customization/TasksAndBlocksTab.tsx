import {
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import {
  CHECKLIST_GROUPS,
  getGroupItemKey,
  isPeriodicGroupId,
  type ChecklistGroup,
} from "@/lib/appcc-data";
import {
  ANCHOR_LABELS,
  TIMELINE_BLOCK_IDS,
  cadenceToPeriodicGroupId,
  deriveGroupShiftFromBlockIds,
  formatMinutesAsHHMM,
  getEffectiveBlockSchedule,
  getTaskScheduledTime,
  resolveAlertRuleTriggerMinutes,
  type ConfigGroupShift,
  type ConfigTimelineBlockId,
  type CustomAlertRule,
  type CustomChecklistGroupDefinition,
  type CustomReminderAnchor,
  type CustomTaskDefinition,
  type KitchenConfig,
  type TaskCadenceKind,
} from "@/lib/kitchen-config";
import {
  getEnabledTimelineBlocks,
  getGroupsForTimelineBlock,
  getUnassignedDailyGroups,
  type TimelineBlock,
} from "@/lib/timeline-blocks";
import {
  buildCompactSlugId,
  groupShiftToAlertTarget,
} from "./shared";

interface TasksAndBlocksTabProps {
  config: KitchenConfig;
  resolvedGroups: ChecklistGroup[];
  resolvedBlocks: TimelineBlock[];
  season: "verano" | "invierno";
  onChange: (next: KitchenConfig) => void;
}

type AreaFilterId = ConfigTimelineBlockId | "personal" | "periodicas" | "solo_zonas";

const QUICK_TASK_OFFSET_PRESETS = [
  { label: "En punto", value: 0 },
  { label: "15m antes", value: -15 },
  { label: "20m antes", value: -20 },
  { label: "30m antes", value: -30 },
];

function findOriginalGroupForBaseKey(key: string): string | null {
  const baseGroupId = key.split(":")[0];
  if (!baseGroupId) return null;
  return CHECKLIST_GROUPS.some((g) => g.id === baseGroupId) ? baseGroupId : null;
}

function periodicCadenceFromGroupId(groupId: string): TaskCadenceKind {
  if (groupId === "checkSemanal") return "semanal";
  if (groupId === "checkQuincenal") return "quincenal";
  if (groupId === "checkMensual") return "mensual";
  return "diaria";
}

export function TasksAndBlocksTab({
  config,
  resolvedGroups,
  resolvedBlocks,
  season,
  onChange,
}: TasksAndBlocksTabProps) {
  const enabledBlocks = useMemo(
    () => getEnabledTimelineBlocks(resolvedBlocks),
    [resolvedBlocks],
  );
  const [areaFilter, setAreaFilter] = useState<AreaFilterId>(
    () => enabledBlocks[0]?.id ?? "apertura",
  );
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [configGroupId, setConfigGroupId] = useState<string | null>(null);
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);
  const [showHiddenDrawer, setShowHiddenDrawer] = useState(false);

  // Create new block form state
  const [showNewBlock, setShowNewBlock] = useState(false);
  const [newBlockTitle, setNewBlockTitle] = useState("");
  const [newBlockIsPersonal, setNewBlockIsPersonal] = useState(false);
  const [newBlockIds, setNewBlockIds] = useState<ConfigTimelineBlockId[]>(() => [
    enabledBlocks[0]?.id ?? "apertura",
  ]);
  const [newBlockTime, setNewBlockTime] = useState("");

  // Block rename draft
  const [editBlockTitle, setEditBlockTitle] = useState("");

  // Inline "+ Añadir tarea" inside expanded block
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskTime, setNewTaskTime] = useState("");
  const [newTaskInterval, setNewTaskInterval] = useState("7");
  const [newTaskCreateAlert, setNewTaskCreateAlert] = useState(false);

  // Inline edit task state
  const [editingTaskKey, setEditingTaskKey] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskTime, setEditTaskTime] = useState("");
  const [editTaskGroupId, setEditTaskGroupId] = useState("");
  const [editTaskInterval, setEditTaskInterval] = useState("7");

  // Inline quick task reminder drawer state
  const [alertTaskKey, setAlertTaskKey] = useState<string | null>(null);
  const [taskAlertMode, setTaskAlertMode] = useState<"fixed" | "relative">("fixed");
  const [taskAlertFixedTime, setTaskAlertFixedTime] = useState("09:00");
  const [taskAlertAnchor, setTaskAlertAnchor] = useState<CustomReminderAnchor>("desayunoOpen");
  const [taskAlertOffset, setTaskAlertOffset] = useState(-15);

  const dailyGroups = useMemo(
    () => resolvedGroups.filter((g) => !isPeriodicGroupId(g.id)),
    [resolvedGroups],
  );
  const periodicGroups = useMemo(
    () => resolvedGroups.filter((g) => isPeriodicGroupId(g.id)),
    [resolvedGroups],
  );
  const unassignedDailyGroups = useMemo(
    () => getUnassignedDailyGroups(resolvedGroups, resolvedBlocks),
    [resolvedGroups, resolvedBlocks],
  );

  const areaFilterOptions = useMemo(() => {
    const items: Array<{ id: AreaFilterId; label: string; hint?: string }> = enabledBlocks.map(
      (block) => ({
        id: block.id,
        label: block.shortLabel,
        hint: block.timeWindow,
      }),
    );
    items.push({ id: "personal", label: "Personal" });
    items.push({ id: "periodicas", label: "Periódicas" });
    if (unassignedDailyGroups.length > 0) {
      items.push({ id: "solo_zonas", label: "Solo en Zonas" });
    }
    return items;
  }, [enabledBlocks, unassignedDailyGroups.length]);

  const activeFilter: AreaFilterId = areaFilterOptions.some((f) => f.id === areaFilter)
    ? areaFilter
    : (enabledBlocks[0]?.id ?? "apertura");

  const visibleGroups = useMemo(() => {
    if (activeFilter === "periodicas") return periodicGroups;
    if (activeFilter === "personal") return dailyGroups.filter((g) => g.shift === "personal");
    if (activeFilter === "solo_zonas") return unassignedDailyGroups;
    return getGroupsForTimelineBlock(activeFilter, resolvedGroups, resolvedBlocks);
  }, [activeFilter, dailyGroups, periodicGroups, resolvedBlocks, resolvedGroups, unassignedDailyGroups]);

  const alertByTaskKey = useMemo(() => {
    const map = new Map<string, CustomAlertRule>();
    for (const rule of config.customAlertRules) {
      if (rule.taskKey && !map.has(rule.taskKey)) {
        map.set(rule.taskKey, rule);
      }
    }
    return map;
  }, [config.customAlertRules]);

  const hiddenBaseTasks = useMemo(() => {
    const hiddenSet = new Set(config.hiddenTaskKeys);
    const items: Array<{ key: string; title: string; groupTitle: string; isPeriodic: boolean }> = [];
    for (const group of CHECKLIST_GROUPS) {
      const periodic = isPeriodicGroupId(group.id);
      group.items.forEach((rawTitle, idx) => {
        const key = `${group.id}:${idx}`;
        if (!hiddenSet.has(key)) return;
        items.push({
          key,
          title: config.taskOverrides[key]?.title ?? rawTitle,
          groupTitle: config.groupOverrides[group.id]?.title ?? group.title,
          isPeriodic: periodic,
        });
      });
    }
    return items.filter((item) =>
      activeFilter === "periodicas" ? item.isPeriodic : !item.isPeriodic,
    );
  }, [activeFilter, config.groupOverrides, config.hiddenTaskKeys, config.taskOverrides]);

  const getGroupEffectiveBlockIds = (group: ChecklistGroup): ConfigTimelineBlockId[] => {
    const ov = config.groupOverrides[group.id];
    if (ov?.blockIds !== undefined) return ov.blockIds;
    const customGrp = config.customGroups.find((cg) => cg.id === group.id);
    if (customGrp) return customGrp.blockIds;
    return resolvedBlocks
      .filter((b) => b.enabled !== false && b.groupIds.includes(group.id))
      .map((b) => b.id);
  };

  const handleOpenNewBlock = () => {
    setNewBlockTitle("");
    if (activeFilter === "personal") {
      setNewBlockIsPersonal(true);
      setNewBlockIds([]);
    } else if (activeFilter === "solo_zonas") {
      setNewBlockIsPersonal(false);
      setNewBlockIds([]);
    } else if (activeFilter !== "periodicas") {
      setNewBlockIsPersonal(false);
      setNewBlockIds([activeFilter]);
    } else {
      setNewBlockIsPersonal(false);
      setNewBlockIds([enabledBlocks[0]?.id ?? "apertura"]);
    }
    setNewBlockTime("");
    setShowNewBlock((v) => !v);
  };

  const handleCreateBlock = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = newBlockTitle.trim();
    if (!cleanTitle) return;
    const targetBlockIds: ConfigTimelineBlockId[] = newBlockIsPersonal ? [] : newBlockIds;
    const derivedShift: ConfigGroupShift = newBlockIsPersonal
      ? "personal"
      : deriveGroupShiftFromBlockIds(targetBlockIds, "manana");
    const id = buildCompactSlugId("custom_grp:", cleanTitle);
    const newGroup: CustomChecklistGroupDefinition = {
      id,
      title: cleanTitle,
      shift: derivedShift,
      blockIds: targetBlockIds,
      ...(newBlockTime.trim() ? { scheduledTime: newBlockTime.trim() } : {}),
    };
    onChange({
      ...config,
      customGroups: [...config.customGroups, newGroup],
    });
    setAreaFilter(
      newBlockIsPersonal ? "personal" : (targetBlockIds[0] ?? "solo_zonas"),
    );
    setExpandedGroupId(id);
    setConfigGroupId(null);
    setNewTaskTitle("");
    setNewTaskTime(newBlockTime.trim());
    setNewTaskCreateAlert(false);
    setShowNewBlock(false);
  };

  const handleToggleExpandGroup = (group: ChecklistGroup) => {
    setExpandedGroupId((prev) => {
      const next = prev === group.id ? null : group.id;
      if (next) {
        setNewTaskTitle("");
        setNewTaskTime("");
        setNewTaskCreateAlert(false);
        if (group.id === "checkSemanal") setNewTaskInterval("7");
        else if (group.id === "checkQuincenal") setNewTaskInterval("15");
        else if (group.id === "checkMensual") setNewTaskInterval("30");
      }
      return next;
    });
    setEditingTaskKey(null);
    setAlertTaskKey(null);
  };

  const handleOpenConfigGroup = (group: ChecklistGroup) => {
    if (configGroupId === group.id) {
      setConfigGroupId(null);
      setConfirmDeleteGroupId(null);
      return;
    }
    setEditBlockTitle(group.title);
    setConfigGroupId(group.id);
    setConfirmDeleteGroupId(null);
  };

  const handleSaveBlockTitle = (groupId: string) => {
    const clean = editBlockTitle.trim();
    if (!clean) return;
    const current = config.groupOverrides[groupId] ?? {};
    onChange({
      ...config,
      groupOverrides: {
        ...config.groupOverrides,
        [groupId]: { ...current, title: clean },
      },
    });
  };

  const handleBlockTimeChange = (groupId: string, value: string) => {
    const clean = value.trim();
    const current = config.groupOverrides[groupId] ?? {};
    if (groupId.startsWith("custom_grp:")) {
      const nextGroups = config.customGroups.map((cg) => {
        if (cg.id !== groupId) return cg;
        const { scheduledTime: _old, ...rest } = cg;
        return clean ? { ...rest, scheduledTime: clean } : rest;
      });
      const { scheduledTime: _ovOld, ...ovRest } = current;
      const nextOverrides = { ...config.groupOverrides };
      if (Object.keys(ovRest).length > 0) {
        nextOverrides[groupId] = ovRest;
      } else {
        delete nextOverrides[groupId];
      }
      onChange({
        ...config,
        customGroups: nextGroups,
        groupOverrides: nextOverrides,
      });
      return;
    }

    const { scheduledTime: _oldTime, ...restOverride } = current;
    const nextOverride = clean ? { ...restOverride, scheduledTime: clean } : restOverride;
    const nextOverrides = { ...config.groupOverrides };
    if (Object.keys(nextOverride).length > 0) {
      nextOverrides[groupId] = nextOverride;
    } else {
      delete nextOverrides[groupId];
    }
    onChange({
      ...config,
      groupOverrides: nextOverrides,
    });
  };

  const updateGroupAssignment = (
    groupId: string,
    nextShift: ConfigGroupShift,
    nextBlockIds: ConfigTimelineBlockId[],
  ) => {
    const current = config.groupOverrides[groupId] ?? {};
    const nextCustomGroups = groupId.startsWith("custom_grp:")
      ? config.customGroups.map((cg) =>
          cg.id === groupId ? { ...cg, shift: nextShift, blockIds: nextBlockIds } : cg,
        )
      : config.customGroups;
    onChange({
      ...config,
      customGroups: nextCustomGroups,
      groupOverrides: {
        ...config.groupOverrides,
        [groupId]: {
          ...current,
          shift: nextShift,
          blockIds: nextBlockIds,
        },
      },
    });
  };

  const handleToggleGroupBlock = (group: ChecklistGroup, blockId: ConfigTimelineBlockId) => {
    const currentIds = getGroupEffectiveBlockIds(group);
    const nextIds = currentIds.includes(blockId)
      ? currentIds.filter((b) => b !== blockId)
      : [...currentIds, blockId];
    const nextShift: ConfigGroupShift =
      group.shift === "personal"
        ? nextIds.length > 0
          ? deriveGroupShiftFromBlockIds(nextIds, "manana")
          : "personal"
        : nextIds.length > 0
          ? deriveGroupShiftFromBlockIds(nextIds, group.shift)
          : group.shift;
    updateGroupAssignment(group.id, nextShift, nextIds);
  };

  const handleToggleGroupPersonal = (group: ChecklistGroup) => {
    if (group.shift === "personal") {
      const currentIds = getGroupEffectiveBlockIds(group);
      const fallbackIds: ConfigTimelineBlockId[] =
        currentIds.length > 0 ? currentIds : [enabledBlocks[0]?.id ?? "apertura"];
      updateGroupAssignment(
        group.id,
        deriveGroupShiftFromBlockIds(fallbackIds, "manana"),
        fallbackIds,
      );
      return;
    }
    updateGroupAssignment(group.id, "personal", []);
  };

  const handleDeleteCustomGroup = (groupId: string) => {
    const deletedTaskIds = new Set(
      config.customTasks.filter((t) => t.groupId === groupId).map((t) => t.id),
    );
    const nextOverrides = { ...config.groupOverrides };
    delete nextOverrides[groupId];

    const nextTaskOverrides = { ...config.taskOverrides };
    for (const [key, ov] of Object.entries(nextTaskOverrides)) {
      if (ov.targetGroupId === groupId) {
        const { targetGroupId: _removed, ...rest } = ov;
        if (Object.keys(rest).length > 0) {
          nextTaskOverrides[key] = rest;
        } else {
          delete nextTaskOverrides[key];
        }
      }
    }

    onChange({
      ...config,
      customGroups: config.customGroups.filter((cg) => cg.id !== groupId),
      customTasks: config.customTasks.filter((t) => t.groupId !== groupId),
      groupOverrides: nextOverrides,
      taskOverrides: nextTaskOverrides,
      customAlertRules: config.customAlertRules.filter(
        (r) => !r.taskKey || !deletedTaskIds.has(r.taskKey),
      ),
    });
    setConfigGroupId(null);
    setConfirmDeleteGroupId(null);
    if (expandedGroupId === groupId) setExpandedGroupId(null);
  };

  const handleAddTaskInGroup = (e: FormEvent, group: ChecklistGroup) => {
    e.preventDefault();
    const cleanTitle = newTaskTitle.trim();
    if (!cleanTitle) return;

    const periodic = isPeriodicGroupId(group.id);
    const cadence = periodic ? periodicCadenceFromGroupId(group.id) : "diaria";
    const parsedDays = Number(newTaskInterval);
    const safeInterval =
      periodic && Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 365
        ? parsedDays
        : undefined;
    const cleanTime = !periodic && newTaskTime.trim() ? newTaskTime.trim() : undefined;
    const id = `custom:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const newTask: CustomTaskDefinition = {
      id,
      title: cleanTitle,
      cadence,
      groupId: group.id,
      shift: periodic ? "tarde" : group.shift,
      ...(safeInterval ? { intervalDays: safeInterval } : {}),
      ...(cleanTime ? { scheduledTime: cleanTime } : {}),
    };

    let nextAlertRules = config.customAlertRules;
    if (newTaskCreateAlert) {
      const ruleTime = cleanTime || group.scheduledTime || "09:00";
      const linkedRule: CustomAlertRule = {
        id: `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        enabled: true,
        title: cleanTitle,
        detail: `Tarea del bloque ${group.title}`,
        anchor: cleanTime ? "taskTime" : "fixed",
        fixedTime: ruleTime,
        offsetMinutes: 0,
        windowDurationMinutes: 45,
        targetArea: groupShiftToAlertTarget(
          group.shift,
          periodic,
          getGroupEffectiveBlockIds(group),
        ),
        priority: "warning",
        weekdays: [],
        taskKey: id,
        taskTitle: cleanTitle,
      };
      nextAlertRules = [linkedRule, ...nextAlertRules];
    }

    onChange({
      ...config,
      customTasks: [...config.customTasks, newTask],
      customAlertRules: nextAlertRules,
    });
    setNewTaskTitle("");
    setNewTaskTime("");
    setNewTaskCreateAlert(false);
  };

  const startEditTask = (group: ChecklistGroup, idx: number) => {
    const key = getGroupItemKey(group, idx);
    setEditingTaskKey(key);
    setAlertTaskKey(null);
    setEditTaskTitle(group.items[idx] ?? "");
    setEditTaskGroupId(group.id);
    setEditTaskTime(group.itemTimes?.[idx] ?? getTaskScheduledTime(key, config) ?? "");
    setEditTaskInterval(String(group.itemIntervals?.[idx] ?? 7));
  };

  const handleSaveTaskEdit = (originalGroup: ChecklistGroup) => {
    if (!editingTaskKey) return;
    const cleanTitle = editTaskTitle.trim();
    if (!cleanTitle) return;
    const cleanTime = editTaskTime.trim() || undefined;

    if (editingTaskKey.startsWith("custom:")) {
      const targetGroup = resolvedGroups.find((g) => g.id === editTaskGroupId) ?? originalGroup;
      const isPeriodicTarget = isPeriodicGroupId(targetGroup.id);
      const nextCadence = periodicCadenceFromGroupId(targetGroup.id);
      const parsedDays = Number(editTaskInterval);
      const safeDays =
        isPeriodicTarget && Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 365
          ? parsedDays
          : undefined;

      onChange({
        ...config,
        customTasks: config.customTasks.map((t) => {
          if (t.id !== editingTaskKey) return t;
          const { scheduledTime: _oldTime, intervalDays: _oldInt, ...rest } = t;
          return {
            ...rest,
            title: cleanTitle,
            cadence: nextCadence,
            groupId: targetGroup.id,
            shift: targetGroup.shift,
            ...(safeDays !== undefined ? { intervalDays: safeDays } : {}),
            ...(cleanTime ? { scheduledTime: cleanTime } : {}),
          };
        }),
      });
      setEditingTaskKey(null);
      return;
    }

    const origGroupId = findOriginalGroupForBaseKey(editingTaskKey);
    const nextOverrides = { ...config.taskOverrides };
    const existing = nextOverrides[editingTaskKey] ?? {};
    const isPeriodicTarget = isPeriodicGroupId(editTaskGroupId);
    const parsedDays = Number(editTaskInterval);
    const nextInterval =
      isPeriodicTarget && Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 365
        ? parsedDays
        : existing.intervalDays;

    const updatedOverride = {
      ...existing,
      title: cleanTitle,
      targetGroupId: editTaskGroupId !== origGroupId ? editTaskGroupId : undefined,
      intervalDays: nextInterval,
      scheduledTime: cleanTime,
    };
    nextOverrides[editingTaskKey] = updatedOverride;
    onChange({
      ...config,
      taskOverrides: nextOverrides,
    });
    setEditingTaskKey(null);
  };

  const handleHideOrDeleteTask = (key: string) => {
    if (key.startsWith("custom:")) {
      onChange({
        ...config,
        customTasks: config.customTasks.filter((t) => t.id !== key),
        customAlertRules: config.customAlertRules.filter((r) => r.taskKey !== key),
      });
    } else if (!config.hiddenTaskKeys.includes(key)) {
      onChange({
        ...config,
        hiddenTaskKeys: [...config.hiddenTaskKeys, key],
      });
    }
    if (editingTaskKey === key) setEditingTaskKey(null);
    if (alertTaskKey === key) setAlertTaskKey(null);
  };

  const handleRestoreBaseTask = (key: string) => {
    onChange({
      ...config,
      hiddenTaskKeys: config.hiddenTaskKeys.filter((k) => k !== key),
    });
  };

  const openTaskAlertEditor = (group: ChecklistGroup, idx: number) => {
    const key = getGroupItemKey(group, idx);
    if (alertTaskKey === key) {
      setAlertTaskKey(null);
      return;
    }
    setEditingTaskKey(null);
    setAlertTaskKey(key);
    const existing = alertByTaskKey.get(key);
    const taskTime = group.itemTimes?.[idx] ?? getTaskScheduledTime(key, config);
    if (existing) {
      setTaskAlertMode(existing.anchor === "fixed" ? "fixed" : "relative");
      setTaskAlertFixedTime(existing.fixedTime);
      setTaskAlertAnchor(existing.anchor === "fixed" ? "desayunoOpen" : existing.anchor);
      setTaskAlertOffset(existing.offsetMinutes);
    } else if (taskTime) {
      setTaskAlertMode("relative");
      setTaskAlertFixedTime(taskTime);
      setTaskAlertAnchor("taskTime");
      setTaskAlertOffset(-15);
    } else {
      setTaskAlertMode("fixed");
      setTaskAlertFixedTime(group.scheduledTime || "09:00");
      setTaskAlertAnchor("desayunoOpen");
      setTaskAlertOffset(-15);
    }
  };

  const handleSaveTaskAlert = (group: ChecklistGroup, idx: number) => {
    const key = getGroupItemKey(group, idx);
    const itemTitle = group.items[idx] ?? "Tarea";
    const periodic = isPeriodicGroupId(group.id);
    const existing = alertByTaskKey.get(key);
    const anchor: CustomReminderAnchor = taskAlertMode === "fixed" ? "fixed" : taskAlertAnchor;

    const rule: CustomAlertRule = {
      id: existing?.id ?? `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      enabled: true,
      title: itemTitle,
      detail: existing?.detail ?? `Bloque: ${group.title}`,
      anchor,
      fixedTime: taskAlertFixedTime || "09:00",
      offsetMinutes: anchor === "fixed" ? 0 : taskAlertOffset,
      windowDurationMinutes: existing?.windowDurationMinutes ?? 45,
      targetArea: groupShiftToAlertTarget(
        group.shift,
        periodic,
        getGroupEffectiveBlockIds(group),
      ),
      priority: existing?.priority ?? "warning",
      weekdays: existing?.weekdays ?? [],
      taskKey: key,
      taskTitle: itemTitle,
    };

    onChange({
      ...config,
      customAlertRules: existing
        ? config.customAlertRules.map((r) => (r.id === existing.id ? rule : r))
        : [rule, ...config.customAlertRules],
    });
    setAlertTaskKey(null);
  };

  const moveTargetGroups =
    activeFilter === "periodicas" ? periodicGroups : dailyGroups;

  const formatMoveGroupOptionLabel = (pg: ChecklistGroup): string => {
    if (isPeriodicGroupId(pg.id)) return pg.title;
    if (pg.shift === "personal") return `${pg.title} (Personal)`;
    const labels = enabledBlocks
      .filter((b) => b.groupIds.includes(pg.id))
      .map((b) => b.shortLabel);
    return labels.length > 0 ? `${pg.title} (${labels.join(", ")})` : `${pg.title} (Solo Zonas)`;
  };

  const activeBlockMeta = enabledBlocks.find((b) => b.id === activeFilter);

  return (
    <div className="space-y-3">
      {/* Filtro de zona + botón + Nuevo bloque */}
      <section className="appcc-card space-y-2.5 rounded-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {areaFilterOptions.map((f) => (
              <button
                key={f.id}
                type="button"
                title={f.hint}
                onClick={() => {
                  setAreaFilter(f.id);
                  setExpandedGroupId(null);
                  setConfigGroupId(null);
                  setShowNewBlock(false);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  activeFilter === f.id
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "bg-secondary text-secondary-foreground hover:bg-accent"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {activeFilter !== "periodicas" && (
            <button
              type="button"
              onClick={handleOpenNewBlock}
              className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground shadow-2xs"
            >
              {showNewBlock ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
              {showNewBlock ? "Cerrar" : "Nuevo bloque"}
            </button>
          )}
        </div>

        {/* Formulario inline "+ Nuevo bloque" */}
        {showNewBlock && activeFilter !== "periodicas" && (
          <form
            onSubmit={handleCreateBlock}
            className="space-y-2.5 rounded-2xl border border-primary/30 bg-primary/5 p-3"
          >
            <p className="text-xs font-extrabold text-primary">
              Crear bloque nuevo para agrupar tareas
            </p>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <input
                type="text"
                value={newBlockTitle}
                onChange={(e) => setNewBlockTitle(e.target.value)}
                placeholder="Ej: Pase Mediodía / Bar Piscina / Pre-servicio"
                className="appcc-input text-xs"
                required
              />
              <label className="flex items-center gap-2 rounded-xl border border-input bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground">
                <Clock className="size-3.5 shrink-0" />
                <span>Hora</span>
                <input
                  type="time"
                  value={newBlockTime}
                  onChange={(e) => setNewBlockTime(e.target.value)}
                  className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold text-muted-foreground">
                Turno(s) donde aparece:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {enabledBlocks.map((block) => {
                  const active = !newBlockIsPersonal && newBlockIds.includes(block.id);
                  return (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => {
                        setNewBlockIsPersonal(false);
                        setNewBlockIds((prev) =>
                          prev.includes(block.id)
                            ? prev.filter((x) => x !== block.id)
                            : [...prev, block.id],
                        );
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                        active
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-card text-muted-foreground"
                      }`}
                    >
                      {active ? "✓ " : ""}
                      {block.shortLabel}
                      <span className="ml-1 font-mono text-[10px] opacity-75">
                        {block.timeWindow}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setNewBlockIsPersonal((prev) => !prev);
                    setNewBlockIds([]);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                    newBlockIsPersonal
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-card text-muted-foreground"
                  }`}
                >
                  {newBlockIsPersonal ? "✓ " : ""}
                  Personal / EPIs
                </button>
              </div>
              {!newBlockIsPersonal && newBlockIds.length === 0 && (
                <p className="text-[11px] font-medium text-muted-foreground">
                  Sin turno marcado: quedará visible en «Solo en Zonas».
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
              >
                <Check className="size-3.5" />
                Crear bloque y añadir tareas
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Lista de bloques (colapsados por defecto para evitar ruido) */}
      <div className="space-y-2.5">
        {visibleGroups.length === 0 && (
          <section className="rounded-[22px] border border-dashed border-border bg-card p-5 text-center">
            <p className="text-xs font-bold text-foreground">
              {activeBlockMeta
                ? `No hay bloques asignados a «${activeBlockMeta.shortLabel}».`
                : "No hay bloques en esta sección."}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pulsa «Nuevo bloque» arriba para crear uno o asigna un bloque existente editándolo con el lápiz.
            </p>
          </section>
        )}
        {visibleGroups.map((group) => {
          const periodic = isPeriodicGroupId(group.id);
          const isCustomGroup = group.id.startsWith("custom_grp:");
          const isExpanded = expandedGroupId === group.id;
          const isConfiguring = configGroupId === group.id;
          const effectiveBlockIds = getGroupEffectiveBlockIds(group);
          const enabledBlockIdsInGroup = enabledBlocks
            .filter((b) => b.groupIds.includes(group.id))
            .map((b) => b.id);
          const otherEnabledLabels = activeBlockMeta
            ? enabledBlocks
                .filter((b) => b.id !== activeBlockMeta.id && b.groupIds.includes(group.id))
                .map((b) => b.shortLabel)
            : [];
          const configBlockCandidates = TIMELINE_BLOCK_IDS.filter(
            (bId) =>
              enabledBlocks.some((eb) => eb.id === bId) || effectiveBlockIds.includes(bId),
          );

          return (
            <section
              key={group.id}
              className="overflow-hidden rounded-[22px] border border-border/80 bg-card shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]"
            >
              {/* Cabecera del bloque */}
              <div className="flex items-center justify-between gap-2 px-4 py-3.5">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => handleToggleExpandGroup(group)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs font-extrabold text-foreground">
                    {group.scheduledTime || group.items.length}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="truncate text-sm font-extrabold text-foreground">
                        {group.title}
                      </h2>
                      {isCustomGroup && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                          Propio
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {group.items.length} {group.items.length === 1 ? "tarea" : "tareas"}
                      {!periodic && activeBlockMeta
                        ? otherEnabledLabels.length > 0
                          ? ` · Compartido con: ${otherEnabledLabels.join(", ")}`
                          : ` · Solo en ${activeBlockMeta.shortLabel}`
                        : !periodic && group.shift === "personal"
                          ? " · Personal y EPIs"
                          : !periodic && enabledBlockIdsInGroup.length > 0
                            ? ` · En Mi Turno: ${enabledBlockIdsInGroup
                                .map((id) => getEffectiveBlockSchedule(id, config).label)
                                .join(", ")}`
                            : !periodic
                              ? " · Solo en Zonas"
                              : ""}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {!periodic && (
                    <button
                      type="button"
                      aria-label={`Configurar bloque: ${group.title}`}
                      onClick={() => handleOpenConfigGroup(group)}
                      className={`rounded-lg p-1.5 transition-colors ${
                        isConfiguring
                          ? "bg-primary/15 text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isExpanded ? `Contraer ${group.title}` : `Abrir ${group.title}`}
                    onClick={() => handleToggleExpandGroup(group)}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <ChevronDown
                      className={`size-4 transition-transform duration-200 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Configuración rápida del bloque */}
              {isConfiguring && !periodic && (
                <div className="space-y-3 border-t border-border/60 bg-muted/25 px-4 py-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editBlockTitle}
                        onChange={(e) => setEditBlockTitle(e.target.value)}
                        className="appcc-input py-1.5 text-xs font-bold"
                        aria-label="Nombre del bloque"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveBlockTitle(group.id)}
                        className="shrink-0 rounded-xl bg-primary px-2.5 py-1.5 text-xs font-extrabold text-primary-foreground"
                      >
                        Guardar
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1.5 rounded-xl border border-input bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground">
                        <Clock className="size-3.5" />
                        <input
                          type="time"
                          aria-label="Hora del bloque"
                          value={group.scheduledTime ?? ""}
                          onChange={(e) => handleBlockTimeChange(group.id, e.target.value)}
                          className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
                        />
                      </label>
                      {group.scheduledTime && (
                        <button
                          type="button"
                          onClick={() => handleBlockTimeChange(group.id, "")}
                          className="rounded-lg bg-secondary px-2 py-1.5 text-[11px] font-bold text-secondary-foreground"
                        >
                          Quitar hora
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold text-muted-foreground">
                      Turnos donde aparece en «Mi Turno»:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {configBlockCandidates.map((bId) => {
                        const checked =
                          group.shift !== "personal" && effectiveBlockIds.includes(bId);
                        const eff = getEffectiveBlockSchedule(bId, config);
                        return (
                          <button
                            key={bId}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => handleToggleGroupBlock(group, bId)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                              checked
                                ? "border-primary bg-primary/15 text-primary"
                                : "border-border bg-card text-muted-foreground"
                            } ${!eff.enabled ? "opacity-60" : ""}`}
                          >
                            {checked ? "✓ " : ""}
                            {eff.label}
                            {!eff.enabled ? " (oculta)" : ""}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        aria-pressed={group.shift === "personal"}
                        onClick={() => handleToggleGroupPersonal(group)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                          group.shift === "personal"
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border bg-card text-muted-foreground"
                        }`}
                      >
                        {group.shift === "personal" ? "✓ " : ""}
                        Personal / EPIs
                      </button>
                    </div>
                  </div>

                  {isCustomGroup && (
                    <div className="flex items-center justify-end border-t border-border/50 pt-2">
                      {confirmDeleteGroupId === group.id ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-destructive">
                            ¿Borrar bloque y sus tareas propias?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomGroup(group.id)}
                            className="rounded-lg bg-destructive px-2.5 py-1 text-[11px] font-extrabold text-destructive-foreground"
                          >
                            Sí, borrar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGroupId(null)}
                            className="rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGroupId(group.id)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="size-3" />
                          Eliminar bloque
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Contenido expandido: añadir tarea + lista de tareas */}
              {isExpanded && (
                <div className="space-y-3 border-t border-border/60 px-4 pb-4 pt-3">
                  {/* Añadir tarea directo en este bloque */}
                  <form
                    onSubmit={(e) => handleAddTaskInGroup(e, group)}
                    className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-2.5"
                  >
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        placeholder={`Añadir tarea en ${group.title}…`}
                        className="appcc-input min-w-[180px] flex-1 py-1.5 text-xs"
                        required
                      />
                      {periodic ? (
                        <label className="flex items-center gap-1 rounded-xl border border-input bg-card px-2 py-1 text-[11px] font-bold text-muted-foreground">
                          <CalendarClock className="size-3.5" />
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={newTaskInterval}
                            onChange={(e) => setNewTaskInterval(e.target.value)}
                            className="w-12 bg-transparent text-right font-mono text-xs text-foreground focus:outline-none"
                          />
                          <span>d</span>
                        </label>
                      ) : (
                        <label className="flex items-center gap-1 rounded-xl border border-input bg-card px-2 py-1 text-[11px] font-bold text-muted-foreground">
                          <Clock className="size-3.5" />
                          <input
                            type="time"
                            aria-label="Hora opcional de la nueva tarea"
                            value={newTaskTime}
                            onChange={(e) => setNewTaskTime(e.target.value)}
                            className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
                          />
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setNewTaskCreateAlert((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          newTaskCreateAlert
                            ? "border-primary/40 bg-status-ok-bg text-primary"
                            : "border-border bg-card text-muted-foreground"
                        }`}
                      >
                        <Bell className="size-3" />
                        {newTaskCreateAlert ? "Con aviso automático ✓" : "+ Añadir aviso"}
                      </button>

                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                      >
                        <Plus className="size-3.5" />
                        Añadir tarea
                      </button>
                    </div>
                  </form>

                  {/* Tareas del bloque */}
                  {group.items.length === 0 ? (
                    <p className="rounded-xl bg-muted/30 p-3 text-center text-xs text-muted-foreground">
                      Bloque vacío. Añade arriba la primera tarea.
                    </p>
                  ) : (
                    <div className="divide-y divide-border rounded-2xl border border-border/80 bg-card px-3">
                      {group.items.map((itemTitle, idx) => {
                        const key = getGroupItemKey(group, idx);
                        const isCustom = key.startsWith("custom:");
                        const itemTime = group.itemTimes?.[idx];
                        const interval = group.itemIntervals?.[idx];
                        const linkedRule = alertByTaskKey.get(key);
                        const linkedTriggerMin = linkedRule
                          ? resolveAlertRuleTriggerMinutes(linkedRule, config, season)
                          : null;
                        const isEditing = editingTaskKey === key;
                        const isEditingAlert = alertTaskKey === key;

                        return (
                          <div key={key} className="space-y-2 py-2.5">
                            {isEditing ? (
                              <div className="space-y-2 rounded-xl border border-primary/30 bg-muted/35 p-2.5">
                                <input
                                  type="text"
                                  value={editTaskTitle}
                                  onChange={(e) => setEditTaskTitle(e.target.value)}
                                  className="appcc-input text-xs"
                                />
                                <div className="grid gap-2 sm:grid-cols-2">
                                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                                    <span>Mover a bloque:</span>
                                    <select
                                      value={editTaskGroupId}
                                      onChange={(e) => {
                                        const nextId = e.target.value;
                                        setEditTaskGroupId(nextId);
                                        if (nextId === "checkSemanal") setEditTaskInterval("7");
                                        if (nextId === "checkQuincenal") setEditTaskInterval("15");
                                        if (nextId === "checkMensual") setEditTaskInterval("30");
                                      }}
                                      className="appcc-input text-xs text-foreground"
                                    >
                                      {moveTargetGroups.map((pg) => (
                                        <option key={pg.id} value={pg.id}>
                                          {formatMoveGroupOptionLabel(pg)}
                                        </option>
                                      ))}
                                    </select>
                                  </label>

                                  {isPeriodicGroupId(editTaskGroupId) ? (
                                    <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                                      <span>Cada cuántos días:</span>
                                      <input
                                        type="number"
                                        min={1}
                                        max={365}
                                        value={editTaskInterval}
                                        onChange={(e) => setEditTaskInterval(e.target.value)}
                                        className="appcc-input font-mono text-xs text-foreground"
                                      />
                                    </label>
                                  ) : (
                                    <div className="space-y-1">
                                      <span className="block text-[11px] font-semibold text-muted-foreground">
                                        Hora asignada (opcional):
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="time"
                                          value={editTaskTime}
                                          onChange={(e) => setEditTaskTime(e.target.value)}
                                          className="appcc-input flex-1 font-mono text-xs text-foreground"
                                        />
                                        {editTaskTime && (
                                          <button
                                            type="button"
                                            onClick={() => setEditTaskTime("")}
                                            className="rounded-lg bg-secondary px-2 py-1.5 text-[11px] font-bold"
                                          >
                                            Quitar
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingTaskKey(null)}
                                    className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveTaskEdit(group)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-extrabold text-primary-foreground"
                                  >
                                    <Check className="size-3" />
                                    Guardar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <p className="text-xs font-semibold leading-snug text-foreground">
                                      {itemTitle}
                                    </p>
                                    {(isCustom || itemTime || interval || linkedRule) && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {itemTime && (
                                          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] font-bold text-foreground">
                                            <Clock className="size-2.5" />
                                            {itemTime}
                                          </span>
                                        )}
                                        {linkedRule && (
                                          <span
                                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                                              linkedRule.enabled
                                                ? "bg-status-ok-bg text-primary"
                                                : "bg-muted text-muted-foreground"
                                            }`}
                                          >
                                            <Bell className="size-2.5" />
                                            {linkedTriggerMin !== null
                                              ? formatMinutesAsHHMM(linkedTriggerMin)
                                              : linkedRule.fixedTime}
                                            {!linkedRule.enabled ? " (pausado)" : ""}
                                          </span>
                                        )}
                                        {interval !== undefined && (
                                          <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
                                            Cada {interval}d
                                          </span>
                                        )}
                                        {isCustom && (
                                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                                            Propia
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex shrink-0 items-center gap-0.5">
                                    <button
                                      type="button"
                                      aria-label={`Aviso para tarea: ${itemTitle}`}
                                      onClick={() => openTaskAlertEditor(group, idx)}
                                      className={`rounded-lg p-1.5 transition-colors ${
                                        isEditingAlert || linkedRule?.enabled
                                          ? "bg-status-ok-bg text-primary"
                                          : "text-muted-foreground hover:bg-muted hover:text-primary"
                                      }`}
                                    >
                                      <Bell className="size-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Editar tarea: ${itemTitle}`}
                                      onClick={() => startEditTask(group, idx)}
                                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                                    >
                                      <Pencil className="size-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={
                                        isCustom
                                          ? `Borrar tarea: ${itemTitle}`
                                          : `Ocultar tarea: ${itemTitle}`
                                      }
                                      onClick={() => handleHideOrDeleteTask(key)}
                                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                                    >
                                      <Trash2 className="size-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {/* Panel rápido de aviso para esta tarea */}
                                {isEditingAlert && (
                                  <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-extrabold text-primary">
                                        Aviso para esta tarea
                                      </span>
                                      {linkedRule && (
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onChange({
                                                ...config,
                                                customAlertRules: config.customAlertRules.map(
                                                  (r) =>
                                                    r.id === linkedRule.id
                                                      ? { ...r, enabled: !r.enabled }
                                                      : r,
                                                ),
                                              })
                                            }
                                            className="rounded-lg bg-card px-2 py-0.5 text-[10px] font-bold text-foreground"
                                          >
                                            {linkedRule.enabled ? "Pausar" : "Activar"}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onChange({
                                                ...config,
                                                customAlertRules: config.customAlertRules.filter(
                                                  (r) => r.id !== linkedRule.id,
                                                ),
                                              });
                                              setAlertTaskKey(null);
                                            }}
                                            className="rounded-lg bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive"
                                          >
                                            Quitar aviso
                                          </button>
                                        </div>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-card p-0.5">
                                      <button
                                        type="button"
                                        onClick={() => setTaskAlertMode("fixed")}
                                        className={`rounded-md py-1 text-[11px] font-extrabold ${
                                          taskAlertMode === "fixed"
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground"
                                        }`}
                                      >
                                        Hora fija
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setTaskAlertMode("relative");
                                          if (itemTime) setTaskAlertAnchor("taskTime");
                                        }}
                                        className={`rounded-md py-1 text-[11px] font-extrabold ${
                                          taskAlertMode === "relative"
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground"
                                        }`}
                                      >
                                        Antes de servicio / hora
                                      </button>
                                    </div>

                                    {taskAlertMode === "fixed" ? (
                                      <input
                                        type="time"
                                        value={taskAlertFixedTime}
                                        onChange={(e) => setTaskAlertFixedTime(e.target.value)}
                                        className="appcc-input py-1.5 font-mono text-xs"
                                      />
                                    ) : (
                                      <div className="space-y-1.5">
                                        <select
                                          value={taskAlertAnchor}
                                          onChange={(e) =>
                                            setTaskAlertAnchor(
                                              e.target.value as CustomReminderAnchor,
                                            )
                                          }
                                          className="appcc-input py-1.5 text-xs"
                                        >
                                          {itemTime && (
                                            <option value="taskTime">
                                              Hora de esta tarea ({itemTime})
                                            </option>
                                          )}
                                          <option value="desayunoOpen">
                                            {ANCHOR_LABELS.desayunoOpen}
                                          </option>
                                          <option value="lunchOpen">
                                            {ANCHOR_LABELS.lunchOpen}
                                          </option>
                                          <option value="dinnerOpen">
                                            {ANCHOR_LABELS.dinnerOpen}
                                          </option>
                                          <option value="poolBarOpen">
                                            {ANCHOR_LABELS.poolBarOpen}
                                          </option>
                                        </select>
                                        <div className="flex flex-wrap gap-1">
                                          {QUICK_TASK_OFFSET_PRESETS.map((p) => (
                                            <button
                                              key={p.value}
                                              type="button"
                                              onClick={() => setTaskAlertOffset(p.value)}
                                              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                                taskAlertOffset === p.value
                                                  ? "bg-primary text-primary-foreground"
                                                  : "bg-card text-muted-foreground"
                                              }`}
                                            >
                                              {p.label}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    <div className="flex justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setAlertTaskKey(null)}
                                        className="rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold"
                                      >
                                        Cerrar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveTaskAlert(group, idx)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-extrabold text-primary-foreground"
                                      >
                                        <Check className="size-3" />
                                        Guardar aviso
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Tareas ocultas colapsadas */}
      {hiddenBaseTasks.length > 0 && (
        <section className="overflow-hidden rounded-[22px] border border-dashed border-border bg-card">
          <button
            type="button"
            onClick={() => setShowHiddenDrawer((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-extrabold text-muted-foreground"
          >
            <span>Tareas iniciales ocultas ({hiddenBaseTasks.length})</span>
            <ChevronDown
              className={`size-4 transition-transform ${showHiddenDrawer ? "rotate-180" : ""}`}
            />
          </button>
          {showHiddenDrawer && (
            <div className="divide-y divide-border border-t border-border/60 px-4 pb-3">
              {hiddenBaseTasks.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{item.title}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {item.groupTitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreBaseTask(item.key)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-extrabold text-secondary-foreground hover:bg-accent"
                  >
                    <RotateCcw className="size-3" />
                    Restaurar
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
