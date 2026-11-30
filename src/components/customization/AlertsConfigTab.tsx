import {
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { getGroupItemKey, isPeriodicGroupId, type ChecklistGroup } from "@/lib/appcc-data";
import {
  ALERT_TARGET_LABELS,
  ANCHOR_LABELS,
  DEFAULT_ALERT_SETTINGS,
  TIMELINE_BLOCK_IDS,
  formatMinutesAsHHMM,
  getEffectiveBlockSchedule,
  getEnabledBlockIds,
  getGroupScheduledTime,
  getTaskScheduledTime,
  resolveAlertRuleTriggerMinutes,
  type AlertSettingsConfig,
  type ConfigAlertPriority,
  type ConfigAlertTarget,
  type ConfigTimelineBlockId,
  type CustomAlertRule,
  type CustomAlertServiceId,
  type CustomReminderAnchor,
  type KitchenConfig,
} from "@/lib/kitchen-config";
import { resolveTimelineBlocks } from "@/lib/timeline-blocks";
import {
  OFFSET_PRESETS,
  PRIORITY_OPTIONS,
  WEEKDAY_CHIPS,
  groupShiftToAlertTarget,
} from "./shared";

interface AlertsConfigTabProps {
  config: KitchenConfig;
  resolvedGroups: ChecklistGroup[];
  season: "verano" | "invierno";
  onChange: (next: KitchenConfig) => void;
}

type SubjectMode = "task" | "group" | "service" | "general";

interface TaskChoice {
  key: string;
  title: string;
  groupTitle: string;
  targetArea: ConfigAlertTarget;
  scheduledTime?: string | undefined;
}

interface GroupChoice {
  id: string;
  title: string;
  targetArea: ConfigAlertTarget;
  scheduledTime?: string | undefined;
}

interface ServiceChoice {
  id: CustomAlertServiceId;
  label: string;
  anchor: CustomReminderAnchor;
  targetArea: ConfigAlertTarget;
}

const PRE_OPENING_LEAD_PRESETS = [15, 20, 30, 45, 60];
const MACHINES_LEAD_PRESETS = [30, 60, 90, 120];

const BLOCK_ANCHOR_TO_ID: Partial<Record<CustomReminderAnchor, ConfigTimelineBlockId>> = {
  block_apertura: "apertura",
  block_servicio_mediodia: "servicio_mediodia",
  block_tarde_revision: "tarde_revision",
  block_cierre_noche: "cierre_noche",
};

export function AlertsConfigTab({
  config,
  resolvedGroups,
  season,
  onChange,
}: AlertsConfigTabProps) {
  const alertSettings = config.alertSettings ?? DEFAULT_ALERT_SETTINGS;
  const hotelOps = config.hotelOps;
  const enabledBlockIds = useMemo(() => getEnabledBlockIds(config), [config]);

  const showBreakfastMachines =
    !config.hiddenTaskKeys.includes("checkDesayunoMaquinas:0") ||
    !config.hiddenTaskKeys.includes("checkDesayunoMaquinas:1");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectMode, setSubjectMode] = useState<SubjectMode>("task");
  const [selectedTaskKey, setSelectedTaskKey] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState<CustomAlertServiceId>("manana");
  const [title, setTitle] = useState("");
  const [targetArea, setTargetArea] = useState<ConfigAlertTarget>("calidad");
  const [timingMode, setTimingMode] = useState<"fixed" | "relative">("fixed");
  const [anchor, setAnchor] = useState<CustomReminderAnchor>("desayunoOpen");
  const [fixedTime, setFixedTime] = useState("08:00");
  const [offsetMinutes, setOffsetMinutes] = useState(-15);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [detail, setDetail] = useState("");
  const [duration, setDuration] = useState(45);
  const [priority, setPriority] = useState<ConfigAlertPriority>("warning");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);

  const resolvedBlocks = useMemo(
    () => resolveTimelineBlocks(config, resolvedGroups),
    [config, resolvedGroups],
  );

  const groupBlockIdsMap = useMemo(() => {
    const map = new Map<string, ConfigTimelineBlockId[]>();
    for (const block of resolvedBlocks) {
      if (block.enabled === false) continue;
      for (const gid of block.groupIds) {
        const list = map.get(gid) ?? [];
        list.push(block.id);
        map.set(gid, list);
      }
    }
    return map;
  }, [resolvedBlocks]);

  const taskChoices = useMemo<TaskChoice[]>(() => {
    const list: TaskChoice[] = [];
    for (const group of resolvedGroups) {
      const periodic = isPeriodicGroupId(group.id);
      const area = groupShiftToAlertTarget(
        group.shift,
        periodic,
        groupBlockIdsMap.get(group.id),
      );
      group.items.forEach((itemTitle, idx) => {
        const key = getGroupItemKey(group, idx);
        const scheduledTime = group.itemTimes?.[idx] ?? getTaskScheduledTime(key, config);
        list.push({
          key,
          title: itemTitle,
          groupTitle: group.title,
          targetArea: area,
          scheduledTime,
        });
      });
    }
    return list;
  }, [config, groupBlockIdsMap, resolvedGroups]);

  const groupChoices = useMemo<GroupChoice[]>(
    () =>
      resolvedGroups
        .filter((g) => g.items.length > 0)
        .map((group) => {
          const periodic = isPeriodicGroupId(group.id);
          return {
            id: group.id,
            title: group.title,
            targetArea: groupShiftToAlertTarget(
              group.shift,
              periodic,
              groupBlockIdsMap.get(group.id),
            ),
            scheduledTime: group.scheduledTime ?? getGroupScheduledTime(group.id, config),
          };
        }),
    [config, groupBlockIdsMap, resolvedGroups],
  );

  const serviceChoices = useMemo<ServiceChoice[]>(() => {
    const list: ServiceChoice[] = [];
    if (hotelOps.qualityServices.manana.enabled) {
      list.push({
        id: "manana",
        label: hotelOps.qualityServices.manana.label,
        anchor: "desayunoOpen",
        targetArea: "calidad",
      });
    }
    if (hotelOps.showPoolBar) {
      list.push({
        id: "poolBar",
        label: "Bar Piscina",
        anchor: "poolBarOpen",
        targetArea: "calidad",
      });
    }
    if (hotelOps.qualityServices.tarde.enabled) {
      list.push({
        id: "tarde",
        label: hotelOps.qualityServices.tarde.label,
        anchor: "lunchOpen",
        targetArea: "calidad",
      });
    }
    if (hotelOps.qualityServices.noche.enabled) {
      list.push({
        id: "noche",
        label: hotelOps.qualityServices.noche.label,
        anchor: "dinnerOpen",
        targetArea: "calidad",
      });
    }
    return list;
  }, [hotelOps]);

  const choicesByGroup = useMemo(() => {
    const map = new Map<string, TaskChoice[]>();
    for (const choice of taskChoices) {
      const bucket = map.get(choice.groupTitle) ?? [];
      bucket.push(choice);
      map.set(choice.groupTitle, bucket);
    }
    return Array.from(map.entries());
  }, [taskChoices]);

  const selectedTask = useMemo(
    () => taskChoices.find((t) => t.key === selectedTaskKey),
    [selectedTaskKey, taskChoices],
  );
  const selectedGroup = useMemo(
    () => groupChoices.find((g) => g.id === selectedGroupId),
    [selectedGroupId, groupChoices],
  );

  const availableAnchors = useMemo<CustomReminderAnchor[]>(() => {
    const list: CustomReminderAnchor[] = [];
    if (subjectMode === "task" && selectedTask?.scheduledTime) list.push("taskTime");
    if (subjectMode === "group" && selectedGroup?.scheduledTime) list.push("groupTime");
    if (hotelOps.qualityServices.manana.enabled) list.push("desayunoOpen");
    if (hotelOps.showPoolBar) list.push("poolBarOpen");
    if (hotelOps.qualityServices.tarde.enabled) list.push("lunchOpen");
    if (hotelOps.qualityServices.noche.enabled) list.push("dinnerOpen");
    for (const blockId of TIMELINE_BLOCK_IDS) {
      if (enabledBlockIds.includes(blockId)) {
        list.push(`block_${blockId}` as CustomReminderAnchor);
      }
    }
    return list;
  }, [
    enabledBlockIds,
    hotelOps.qualityServices.manana.enabled,
    hotelOps.qualityServices.noche.enabled,
    hotelOps.qualityServices.tarde.enabled,
    hotelOps.showPoolBar,
    selectedGroup?.scheduledTime,
    selectedTask?.scheduledTime,
    subjectMode,
  ]);

  const getAnchorDisplayLabel = (anchorKey: CustomReminderAnchor): string => {
    if (anchorKey === "taskTime" && selectedTask?.scheduledTime) {
      return `Hora de la tarea (${selectedTask.scheduledTime})`;
    }
    if (anchorKey === "groupTime" && selectedGroup?.scheduledTime) {
      return `Hora del bloque (${selectedGroup.scheduledTime})`;
    }
    const blockId = BLOCK_ANCHOR_TO_ID[anchorKey];
    if (blockId) {
      return `Inicio turno ${getEffectiveBlockSchedule(blockId, config).label}`;
    }
    return ANCHOR_LABELS[anchorKey];
  };

  const updateAlertSettings = (patch: Partial<AlertSettingsConfig>) => {
    onChange({
      ...config,
      alertSettings: {
        ...alertSettings,
        ...patch,
      },
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setSubjectMode("task");
    setSelectedTaskKey("");
    setSelectedGroupId("");
    setSelectedServiceId(serviceChoices[0]?.id ?? "manana");
    setTitle("");
    setTargetArea("calidad");
    setTimingMode("fixed");
    setAnchor(
      availableAnchors.find((a) => a !== "taskTime" && a !== "groupTime") ?? "block_apertura",
    );
    setFixedTime("08:00");
    setOffsetMinutes(-15);
    setShowAdvanced(false);
    setDetail("");
    setDuration(45);
    setPriority("warning");
    setWeekdays([]);
  };

  const openNewForm = () => {
    resetForm();
    const first = taskChoices[0];
    if (first) {
      setSelectedTaskKey(first.key);
      setTitle(first.title);
      setTargetArea(first.targetArea);
      if (first.scheduledTime) {
        setTimingMode("relative");
        setAnchor("taskTime");
        setOffsetMinutes(-15);
        setFixedTime(first.scheduledTime);
      }
    }
    setShowForm(true);
  };

  const startEdit = (rule: CustomAlertRule) => {
    setEditingId(rule.id);
    if (rule.taskKey) {
      setSubjectMode("task");
      setSelectedTaskKey(rule.taskKey);
      setSelectedGroupId("");
    } else if (rule.groupId) {
      setSubjectMode("group");
      setSelectedGroupId(rule.groupId);
      setSelectedTaskKey("");
    } else if (rule.serviceId) {
      setSubjectMode("service");
      setSelectedServiceId(rule.serviceId);
      setSelectedTaskKey("");
      setSelectedGroupId("");
    } else {
      setSubjectMode("general");
      setSelectedTaskKey("");
      setSelectedGroupId("");
    }
    setTitle(rule.title);
    setTargetArea(rule.targetArea);
    setTimingMode(rule.anchor === "fixed" ? "fixed" : "relative");
    setAnchor(
      rule.anchor === "fixed"
        ? availableAnchors.find((a) => a !== "taskTime" && a !== "groupTime") ?? "block_apertura"
        : rule.anchor,
    );
    setFixedTime(rule.fixedTime);
    setOffsetMinutes(rule.offsetMinutes);
    setDetail(rule.detail);
    setDuration(rule.windowDurationMinutes);
    setPriority(rule.priority);
    setWeekdays(rule.weekdays);
    setShowAdvanced(Boolean(rule.detail || rule.weekdays.length > 0 || rule.priority !== "warning"));
    setShowForm(true);
  };

  const handleSelectTaskChoice = (nextKey: string) => {
    setSelectedTaskKey(nextKey);
    const chosen = taskChoices.find((t) => t.key === nextKey);
    if (!chosen) return;
    setTitle(chosen.title);
    setTargetArea(chosen.targetArea);
    if (chosen.scheduledTime) {
      setTimingMode("relative");
      setAnchor("taskTime");
      setFixedTime(chosen.scheduledTime);
    } else if (anchor === "taskTime") {
      setTimingMode("fixed");
    }
  };

  const handleSelectGroupChoice = (nextGroupId: string) => {
    setSelectedGroupId(nextGroupId);
    const chosen = groupChoices.find((g) => g.id === nextGroupId);
    if (!chosen) return;
    setTitle(`Completar bloque: ${chosen.title}`);
    setTargetArea(chosen.targetArea);
    if (chosen.scheduledTime) {
      setTimingMode("relative");
      setAnchor("groupTime");
      setFixedTime(chosen.scheduledTime);
    } else if (anchor === "groupTime") {
      setTimingMode("fixed");
    }
  };

  const handleSelectServiceChoice = (nextServiceId: CustomAlertServiceId) => {
    setSelectedServiceId(nextServiceId);
    const chosen = serviceChoices.find((s) => s.id === nextServiceId);
    if (!chosen) return;
    setTitle(`Control ${chosen.label}`);
    setTargetArea(chosen.targetArea);
    setTimingMode("relative");
    setAnchor(chosen.anchor);
    setOffsetMinutes(-15);
  };

  const handleSwitchSubjectMode = (mode: SubjectMode) => {
    setSubjectMode(mode);
    if (mode === "task") {
      const target = selectedTask ?? taskChoices[0];
      if (target) handleSelectTaskChoice(target.key);
    } else if (mode === "group") {
      const target = selectedGroup ?? groupChoices[0];
      if (target) handleSelectGroupChoice(target.id);
    } else if (mode === "service") {
      const target = serviceChoices.find((s) => s.id === selectedServiceId) ?? serviceChoices[0];
      if (target) handleSelectServiceChoice(target.id);
    }
  };

  const resolvedAnchor: CustomReminderAnchor = timingMode === "fixed" ? "fixed" : anchor;

  const previewTriggerMinutes = useMemo(() => {
    const draftRule: CustomAlertRule = {
      id: "preview",
      enabled: true,
      title: title || "Vista previa",
      detail: "",
      anchor: resolvedAnchor,
      fixedTime,
      offsetMinutes: resolvedAnchor === "fixed" ? 0 : offsetMinutes,
      windowDurationMinutes: duration,
      targetArea,
      priority,
      weekdays,
      ...(subjectMode === "task" && selectedTaskKey ? { taskKey: selectedTaskKey } : {}),
      ...(subjectMode === "group" && selectedGroupId ? { groupId: selectedGroupId } : {}),
      ...(subjectMode === "service" ? { serviceId: selectedServiceId } : {}),
    };
    return resolveAlertRuleTriggerMinutes(draftRule, config, season);
  }, [
    config,
    duration,
    fixedTime,
    offsetMinutes,
    priority,
    resolvedAnchor,
    season,
    selectedGroupId,
    selectedServiceId,
    selectedTaskKey,
    subjectMode,
    targetArea,
    title,
    weekdays,
  ]);

  const sortedRules = useMemo(() => {
    return config.customAlertRules
      .map((rule) => ({
        rule,
        triggerMin: resolveAlertRuleTriggerMinutes(rule, config, season),
      }))
      .sort((a, b) => {
        const aVal = a.triggerMin ?? Number.POSITIVE_INFINITY;
        const bVal = b.triggerMin ?? Number.POSITIVE_INFINITY;
        if (aVal !== bVal) return aVal - bVal;
        return a.rule.title.localeCompare(b.rule.title);
      });
  }, [config, season]);

  const handleSaveRule = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const taskChoice = subjectMode === "task" ? selectedTask : undefined;
    const groupChoice = subjectMode === "group" ? selectedGroup : undefined;
    const serviceChoice =
      subjectMode === "service" ? serviceChoices.find((s) => s.id === selectedServiceId) : undefined;

    const rule: CustomAlertRule = {
      id: editingId ?? `rule_${Date.now().toString(36)}`,
      enabled: editingId
        ? (config.customAlertRules.find((r) => r.id === editingId)?.enabled ?? true)
        : true,
      title: cleanTitle,
      detail: detail.trim(),
      anchor: resolvedAnchor,
      fixedTime: fixedTime || "09:00",
      offsetMinutes: resolvedAnchor === "fixed" ? 0 : offsetMinutes,
      windowDurationMinutes: Math.max(5, Math.min(720, duration || 45)),
      targetArea: taskChoice
        ? taskChoice.targetArea
        : groupChoice
          ? groupChoice.targetArea
          : serviceChoice
            ? serviceChoice.targetArea
            : targetArea,
      priority,
      weekdays,
      ...(taskChoice ? { taskKey: taskChoice.key, taskTitle: taskChoice.title } : {}),
      ...(groupChoice ? { groupId: groupChoice.id, groupTitle: groupChoice.title } : {}),
      ...(serviceChoice ? { serviceId: serviceChoice.id } : {}),
    };

    const exists = config.customAlertRules.some((r) => r.id === rule.id);
    onChange({
      ...config,
      customAlertRules: exists
        ? config.customAlertRules.map((r) => (r.id === rule.id ? rule : r))
        : [rule, ...config.customAlertRules],
    });
    resetForm();
    setShowForm(false);
  };

  const addQuickTemplate = (template: Omit<CustomAlertRule, "id" | "enabled">) => {
    const newRule: CustomAlertRule = {
      ...template,
      id: `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      enabled: true,
    };
    onChange({
      ...config,
      customAlertRules: [newRule, ...config.customAlertRules],
    });
    setShowTemplates(false);
  };

  return (
    <div className="space-y-3">
      {/* Avisos automáticos del sistema */}
      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ShieldCheck className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Avisos automáticos del sistema</h2>
            <p className="text-xs text-muted-foreground">
              Ajusta con cuánta antelación avisa la app antes de cada servicio o límite.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-foreground">
                Pre-apertura de servicios (Desayuno, Bar Piscina, Almuerzo, Cena)
              </span>
              <button
                type="button"
                onClick={() =>
                  updateAlertSettings({
                    servicePreOpeningEnabled: !alertSettings.servicePreOpeningEnabled,
                  })
                }
                className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                  alertSettings.servicePreOpeningEnabled
                    ? "bg-status-ok-bg text-status-ok"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {alertSettings.servicePreOpeningEnabled ? "Activo" : "Pausado"}
              </button>
            </div>
            {alertSettings.servicePreOpeningEnabled && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Avisar antes:</span>
                {PRE_OPENING_LEAD_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => updateAlertSettings({ servicePreOpeningLeadMinutes: mins })}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                      alertSettings.servicePreOpeningLeadMinutes === mins
                        ? "bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            )}
          </div>

          {showBreakfastMachines && (
            <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-foreground">
                  Limpieza máquinas café y zumo ({config.serviceTimes.breakfastMachinesDeadline})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateAlertSettings({
                      breakfastMachinesEnabled: !alertSettings.breakfastMachinesEnabled,
                    })
                  }
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                    alertSettings.breakfastMachinesEnabled
                      ? "bg-status-ok-bg text-status-ok"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {alertSettings.breakfastMachinesEnabled ? "Activo" : "Pausado"}
                </button>
              </div>
              {alertSettings.breakfastMachinesEnabled && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Ventana de aviso:
                  </span>
                  {MACHINES_LEAD_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => updateAlertSettings({ breakfastMachinesLeadMinutes: mins })}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        alertSettings.breakfastMachinesLeadMinutes === mins
                          ? "bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {mins} min antes
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">
            Los avisos de seguridad alimentaria (temperaturas fuera de rango, polares altos, tareas
            periódicas vencidas y pedidos del día) permanecen siempre activos.
          </p>
        </div>
      </section>

      {/* Avisos personalizados */}
      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Avisos personalizados</h2>
            <p className="text-xs text-muted-foreground">
              Ordenados por hora. Se silencian solos cuando completas la tarea, bloque o servicio.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNewForm())}
            className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground shadow-2xs"
          >
            {showForm ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
            {showForm ? "Cerrar" : "Nuevo aviso"}
          </button>
        </div>

        {!showForm && (
          <div>
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            >
              <Sparkles className="size-3.5" />
              {showTemplates ? "Ocultar plantillas rápidas" : "Usar plantilla rápida (1 toque)"}
            </button>

            {(showTemplates || config.customAlertRules.length === 0) && (
              <div className="mt-2 space-y-2 rounded-2xl border border-primary/20 bg-primary/5 p-3">
                {alertSettings.servicePreOpeningEnabled && (
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    Los avisos pre-apertura de cada servicio ya están activos arriba; usa estas
                    plantillas para recordatorios operativos extra sin duplicar alertas:
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      addQuickTemplate({
                        title: "Revisar temperaturas de cámaras",
                        detail: "Comprobar y anotar las cámaras al iniciar la jornada.",
                        anchor: "block_apertura",
                        fixedTime: "06:30",
                        offsetMinutes: 30,
                        windowDurationMinutes: 60,
                        targetArea: "manana",
                        priority: "warning",
                        weekdays: [],
                      })
                    }
                    className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-primary"
                  >
                    + Cámaras · 30 min tras abrir {getEffectiveBlockSchedule("apertura", config).label}
                  </button>
                  {hotelOps.showFryers && hotelOps.qualityServices.tarde.enabled && (
                    <button
                      type="button"
                      onClick={() =>
                        addQuickTemplate({
                          title: "Filtrar y medir polares de freidoras",
                          detail: "Revisar aceite antes del servicio de almuerzo.",
                          anchor: "lunchOpen",
                          fixedTime: "12:30",
                          offsetMinutes: -30,
                          windowDurationMinutes: 45,
                          targetArea: "freidoras",
                          priority: "warning",
                          weekdays: [],
                        })
                      }
                      className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-primary"
                    >
                      + Freidoras · 30 min antes de Almuerzo
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {showForm && (
          <form
            onSubmit={handleSaveRule}
            className="space-y-3 rounded-2xl border border-border bg-muted/25 p-3.5"
          >
            {/* 1. ¿Sobre qué? */}
            <div className="space-y-2">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                1. ¿Sobre qué avisar?
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-4">
                {(
                  [
                    { id: "task", label: "Tarea" },
                    { id: "group", label: "Bloque" },
                    { id: "service", label: "Servicio" },
                    { id: "general", label: "General" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSwitchSubjectMode(tab.id)}
                    className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                      subjectMode === tab.id
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {subjectMode === "task" && (
                <div className="space-y-2">
                  <select
                    value={selectedTaskKey}
                    onChange={(e) => handleSelectTaskChoice(e.target.value)}
                    className="appcc-input text-xs font-semibold text-foreground"
                  >
                    {choicesByGroup.map(([groupTitle, items]) => (
                      <optgroup key={groupTitle} label={groupTitle}>
                        {items.map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.scheduledTime ? `[${item.scheduledTime}] ` : ""}
                            {item.title}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Texto del aviso (puedes personalizarlo)"
                    className="appcc-input text-xs"
                    required
                  />
                </div>
              )}

              {subjectMode === "group" && (
                <div className="space-y-2">
                  <select
                    value={selectedGroupId}
                    onChange={(e) => handleSelectGroupChoice(e.target.value)}
                    className="appcc-input text-xs font-semibold text-foreground"
                  >
                    {groupChoices.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.scheduledTime ? `[${g.scheduledTime}] ` : ""}
                        {g.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Texto del aviso"
                    className="appcc-input text-xs"
                    required
                  />
                </div>
              )}

              {subjectMode === "service" && (
                <div className="space-y-2">
                  <select
                    value={selectedServiceId}
                    onChange={(e) =>
                      handleSelectServiceChoice(e.target.value as CustomAlertServiceId)
                    }
                    className="appcc-input text-xs font-semibold text-foreground"
                  >
                    {serviceChoices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Texto del aviso"
                    className="appcc-input text-xs"
                    required
                  />
                </div>
              )}

              {subjectMode === "general" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: Revisar mercancía congelada"
                    className="appcc-input text-xs"
                    required
                  />
                  <select
                    value={targetArea}
                    onChange={(e) => setTargetArea(e.target.value as ConfigAlertTarget)}
                    className="appcc-input text-xs font-semibold text-foreground"
                  >
                    {(Object.keys(ALERT_TARGET_LABELS) as ConfigAlertTarget[]).map((t) => (
                      <option key={t} value={t}>
                        Zona: {ALERT_TARGET_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 2. ¿Cuándo? */}
            <div className="space-y-2">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                2. ¿Cuándo suena?
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setTimingMode("fixed")}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                    timingMode === "fixed"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground"
                  }`}
                >
                  Hora fija
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimingMode("relative");
                    if (subjectMode === "task" && selectedTask?.scheduledTime) {
                      setAnchor("taskTime");
                    } else if (subjectMode === "group" && selectedGroup?.scheduledTime) {
                      setAnchor("groupTime");
                    } else if (!availableAnchors.includes(anchor)) {
                      setAnchor(availableAnchors[0] ?? "block_apertura");
                    }
                  }}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                    timingMode === "relative"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground"
                  }`}
                >
                  Con antelación
                </button>
              </div>

              {timingMode === "fixed" ? (
                <label className="block space-y-1 text-xs font-semibold text-muted-foreground">
                  <span>Hora exacta</span>
                  <input
                    type="time"
                    value={fixedTime}
                    onChange={(e) => setFixedTime(e.target.value)}
                    className="appcc-input font-mono text-xs text-foreground"
                  />
                </label>
              ) : (
                <div className="space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                      <span>Referencia</span>
                      <select
                        value={availableAnchors.includes(anchor) ? anchor : availableAnchors[0]}
                        onChange={(e) => setAnchor(e.target.value as CustomReminderAnchor)}
                        className="appcc-input text-xs text-foreground"
                      >
                        {availableAnchors.map((anchorKey) => (
                          <option key={anchorKey} value={anchorKey}>
                            {getAnchorDisplayLabel(anchorKey)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                      <span>Minutos (- antes / + después)</span>
                      <input
                        type="number"
                        min={-360}
                        max={360}
                        value={offsetMinutes}
                        onChange={(e) => setOffsetMinutes(Number(e.target.value))}
                        className="appcc-input font-mono text-xs text-foreground"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {OFFSET_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setOffsetMinutes(preset.value)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                          offsetMinutes === preset.value
                            ? "bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {previewTriggerMinutes !== null ? (
              <div className="flex items-center gap-2 rounded-xl bg-status-ok-bg px-3 py-2 text-xs font-bold text-primary">
                <Bell className="size-3.5 shrink-0" />
                <span>
                  Sonará a las <span className="font-mono">{formatMinutesAsHHMM(previewTriggerMinutes)}</span>
                  {subjectMode === "task" && selectedTaskKey
                    ? " · Se apaga al marcar la tarea."
                    : subjectMode === "group" && selectedGroupId
                      ? " · Se apaga al completar el bloque."
                      : subjectMode === "service"
                        ? " · Se apaga al confirmar el servicio."
                        : ` · Visible ${duration} min.`}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>
                  La referencia elegida no tiene hora asignada o su turno está desactivado. Elige otra referencia u «Hora fija».
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              <ChevronDown
                className={`size-3.5 transition-transform ${showAdvanced ? "rotate-180" : ""}`}
              />
              Más opciones (días, nivel y nota)
            </button>

            {showAdvanced && (
              <div className="space-y-2.5 rounded-xl border border-border/70 bg-card p-3">
                <input
                  type="text"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="Nota adicional opcional…"
                  className="appcc-input text-xs"
                />

                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                    <span>Nivel</span>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as ConfigAlertPriority)}
                      className="appcc-input text-xs text-foreground"
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                    <span>Visible (min)</span>
                    <input
                      type="number"
                      min={5}
                      max={720}
                      value={duration}
                      onChange={(e) => setDuration(Number(e.target.value))}
                      className="appcc-input font-mono text-xs text-foreground"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-muted-foreground">
                    Solo estos días (vacío = todos):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_CHIPS.map((item) => {
                      const active = weekdays.includes(item.day);
                      return (
                        <button
                          key={item.day}
                          type="button"
                          onClick={() =>
                            setWeekdays((prev) =>
                              prev.includes(item.day)
                                ? prev.filter((d) => d !== item.day)
                                : [...prev, item.day],
                            )
                          }
                          className={`flex size-8 items-center justify-center rounded-lg text-xs font-extrabold ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : "border border-border bg-card text-muted-foreground"
                          }`}
                        >
                          {item.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
                className="rounded-xl bg-secondary px-3 py-1.5 text-xs font-bold text-secondary-foreground"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={previewTriggerMinutes === null}
                className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground disabled:opacity-50"
              >
                <Check className="size-3.5" />
                {editingId ? "Actualizar" : "Guardar aviso"}
              </button>
            </div>
          </form>
        )}

        {sortedRules.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            Sin avisos propios todavía. También puedes crear uno tocando la campana 🔔 junto a cualquier tarea.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-2xl border border-border bg-card px-3">
            {sortedRules.map(({ rule, triggerMin }) => {
              const triggerText = triggerMin !== null ? formatMinutesAsHHMM(triggerMin) : "Sin hora";
              const isAutoSilent = Boolean(rule.taskKey || rule.groupId || rule.serviceId);
              const blockId = BLOCK_ANCHOR_TO_ID[rule.anchor];
              const anchorDescription = blockId
                ? `Inicio turno ${getEffectiveBlockSchedule(blockId, config).label}`
                : ANCHOR_LABELS[rule.anchor];
              return (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                          triggerMin !== null
                            ? "bg-primary/15 text-primary"
                            : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {triggerMin !== null ? `🔔 ${triggerText}` : "⚠️ Sin hora asignada"}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-secondary-foreground">
                        {ALERT_TARGET_LABELS[rule.targetArea]}
                      </span>
                      {isAutoSilent && (
                        <span className="rounded-full bg-status-ok-bg px-2 py-0.5 text-[10px] font-bold text-primary">
                          Auto-silencio
                        </span>
                      )}
                      {!rule.enabled && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          Pausado
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs font-bold ${
                        rule.enabled ? "text-foreground" : "text-muted-foreground line-through"
                      }`}
                    >
                      {rule.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {anchorDescription}
                      {rule.anchor !== "fixed" && rule.offsetMinutes !== 0
                        ? ` (${rule.offsetMinutes > 0 ? `+${rule.offsetMinutes}` : rule.offsetMinutes} min)`
                        : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...config,
                          customAlertRules: config.customAlertRules.map((r) =>
                            r.id === rule.id ? { ...r, enabled: !r.enabled } : r,
                          ),
                        })
                      }
                      className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                        rule.enabled
                          ? "bg-status-ok-bg text-status-ok"
                          : "bg-secondary text-secondary-foreground"
                      }`}
                    >
                      {rule.enabled ? "Activo" : "Pausado"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Editar aviso: ${rule.title}`}
                      onClick={() => startEdit(rule)}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Borrar aviso: ${rule.title}`}
                      onClick={() =>
                        onChange({
                          ...config,
                          customAlertRules: config.customAlertRules.filter(
                            (r) => r.id !== rule.id,
                          ),
                        })
                      }
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
