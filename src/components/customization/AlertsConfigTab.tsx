import { Bell, Check, ChevronDown, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { getGroupItemKey, isPeriodicGroupId, type ChecklistGroup } from "@/lib/appcc-data";
import {
  ALERT_TARGET_LABELS,
  ANCHOR_LABELS,
  formatMinutesAsHHMM,
  getTaskScheduledTime,
  resolveAlertRuleTriggerMinutes,
  type ConfigAlertPriority,
  type ConfigAlertTarget,
  type CustomAlertRule,
  type CustomReminderAnchor,
  type KitchenConfig,
} from "@/lib/kitchen-config";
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

interface TaskChoice {
  key: string;
  title: string;
  groupTitle: string;
  targetArea: ConfigAlertTarget;
  scheduledTime?: string | undefined;
}

const REFERENCE_ANCHORS: CustomReminderAnchor[] = (
  Object.keys(ANCHOR_LABELS) as CustomReminderAnchor[]
).filter((a) => a !== "fixed");

export function AlertsConfigTab({
  config,
  resolvedGroups,
  season,
  onChange,
}: AlertsConfigTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectMode, setSubjectMode] = useState<"task" | "general">("task");
  const [selectedTaskKey, setSelectedTaskKey] = useState("");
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

  const taskChoices = useMemo<TaskChoice[]>(() => {
    const list: TaskChoice[] = [];
    for (const group of resolvedGroups) {
      const periodic = isPeriodicGroupId(group.id);
      const area = groupShiftToAlertTarget(group.shift, periodic);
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
  }, [config, resolvedGroups]);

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

  const resetForm = () => {
    setEditingId(null);
    setSubjectMode("task");
    setSelectedTaskKey("");
    setTitle("");
    setTargetArea("calidad");
    setTimingMode("fixed");
    setAnchor("desayunoOpen");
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
    } else {
      setSubjectMode("general");
      setSelectedTaskKey("");
    }
    setTitle(rule.title);
    setTargetArea(rule.targetArea);
    setTimingMode(rule.anchor === "fixed" ? "fixed" : "relative");
    setAnchor(rule.anchor === "fixed" ? "desayunoOpen" : rule.anchor);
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
    selectedTaskKey,
    subjectMode,
    targetArea,
    title,
    weekdays,
  ]);

  const handleSaveRule = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const taskChoice = subjectMode === "task" ? selectedTask : undefined;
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
      targetArea: taskChoice ? taskChoice.targetArea : targetArea,
      priority,
      weekdays,
      ...(taskChoice ? { taskKey: taskChoice.key, taskTitle: taskChoice.title } : {}),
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
      <section className="appcc-card space-y-3 rounded-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Avisos y recordatorios</h2>
            <p className="text-xs text-muted-foreground">
              Los avisos de una tarea se silencian solos en cuanto la completas ese día.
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
              <div className="mt-2 flex flex-wrap gap-1.5 rounded-2xl border border-primary/20 bg-primary/5 p-3">
                <button
                  type="button"
                  onClick={() =>
                    addQuickTemplate({
                      title: "Control de Calidad Mañana (Desayuno)",
                      detail: "Revisar calidad y montaje antes de abrir el servicio de desayuno.",
                      anchor: "desayunoOpen",
                      fixedTime: "07:30",
                      offsetMinutes: -20,
                      windowDurationMinutes: 45,
                      targetArea: "calidad",
                      priority: "warning",
                      weekdays: [],
                    })
                  }
                  className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-primary"
                >
                  + Calidad · 20 min antes de Desayuno
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addQuickTemplate({
                      title: "Revisar cámaras y bufet antes del Almuerzo",
                      detail: "Comprobar temperaturas y montaje previo al pase.",
                      anchor: "lunchOpen",
                      fixedTime: "13:00",
                      offsetMinutes: -15,
                      windowDurationMinutes: 45,
                      targetArea: "calidad",
                      priority: "warning",
                      weekdays: [],
                    })
                  }
                  className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-primary"
                >
                  + Calidad · 15 min antes de Almuerzo
                </button>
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
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setSubjectMode("task")}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                    subjectMode === "task"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground"
                  }`}
                >
                  Una tarea concreta
                </button>
                <button
                  type="button"
                  onClick={() => setSubjectMode("general")}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                    subjectMode === "general"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground"
                  }`}
                >
                  Aviso general
                </button>
              </div>

              {subjectMode === "task" ? (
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
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: Revisar calidad antes del bufet"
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
                        value={anchor}
                        onChange={(e) => setAnchor(e.target.value as CustomReminderAnchor)}
                        className="appcc-input text-xs text-foreground"
                      >
                        {REFERENCE_ANCHORS.filter(
                          (a) => a !== "taskTime" || Boolean(selectedTask?.scheduledTime),
                        ).map((anchorKey) => (
                          <option key={anchorKey} value={anchorKey}>
                            {anchorKey === "taskTime" && selectedTask?.scheduledTime
                              ? `Hora de la tarea (${selectedTask.scheduledTime})`
                              : ANCHOR_LABELS[anchorKey]}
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

            {previewTriggerMinutes !== null && (
              <div className="flex items-center gap-2 rounded-xl bg-status-ok-bg px-3 py-2 text-xs font-bold text-primary">
                <Bell className="size-3.5 shrink-0" />
                <span>
                  Sonará a las <span className="font-mono">{formatMinutesAsHHMM(previewTriggerMinutes)}</span>
                  {subjectMode === "task" && selectedTaskKey
                    ? " · Se apaga al marcar la tarea."
                    : ` · Visible ${duration} min.`}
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
                className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
              >
                <Check className="size-3.5" />
                {editingId ? "Actualizar" : "Guardar aviso"}
              </button>
            </div>
          </form>
        )}

        {config.customAlertRules.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            Sin avisos propios todavía. También puedes crear uno tocando la campana 🔔 junto a cualquier tarea.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-2xl border border-border bg-card px-3">
            {config.customAlertRules.map((rule) => {
              const triggerMin = resolveAlertRuleTriggerMinutes(rule, config, season);
              const triggerText = triggerMin !== null ? formatMinutesAsHHMM(triggerMin) : "--:--";
              return (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-primary">
                        🔔 {triggerText}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-secondary-foreground">
                        {ALERT_TARGET_LABELS[rule.targetArea]}
                      </span>
                      {rule.taskKey && (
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
                      {ANCHOR_LABELS[rule.anchor]}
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
