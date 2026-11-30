import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Lightbulb,
  MessageSquarePlus,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SHIFT_LABELS, type EvaluatedPeriodicTask, type ShiftId } from "@/lib/appcc-data";
import type { NotificationPermissionState } from "@/lib/pwa-notifications";
import {
  getDefaultNotificationsTab,
  type NotificationsSummary,
  type NotificationsTabId,
  type ReminderActionTarget,
  type ReminderTargetShift,
  type SuggestedReminder,
} from "@/lib/reminders-engine";

interface NotificationsDrawerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: NotificationsTabId | undefined;
  initialOpenAddForm?: boolean;
  summary: NotificationsSummary;
  dateKey: string;
  currentShift: ShiftId;
  soundEnabled?: boolean | undefined;
  notificationPermission?: NotificationPermissionState | undefined;
  onToggleSound?: (() => void) | undefined;
  onEnableNotifications?: (() => void) | undefined;
  onTestNotification?: (() => void) | undefined;
  onAddManualReminder: (input: {
    title: string;
    detail: string;
    dueDate: string;
    targetShift: ReminderTargetShift;
  }) => void;
  onToggleManualReminder: (id: string) => void;
  onDeleteManualReminder: (id: string) => void;
  onAcceptSuggestion: (suggestion: SuggestedReminder) => void;
  onDismissSuggestion: (suggestionKey: string) => void;
  onMarkPeriodicDone: (key: string, intervalDays: number) => void;
  onActionTarget: (target: ReminderActionTarget) => void;
}

const TARGET_SHIFT_OPTIONS: Array<{ id: ReminderTargetShift; label: string }> = [
  { id: "manana", label: "Mañana" },
  { id: "tarde", label: "Tarde" },
  { id: "cierre", label: "Cierre" },
  { id: "cualquiera", label: "Cualquiera" },
];

function formatDueBadge(dueDate: string, dateKey: string): { label: string; isLate: boolean } {
  if (!dueDate) return { label: "Sin fecha", isLate: false };
  if (dateKey && dueDate < dateKey) return { label: `Atrasado (${dueDate})`, isLate: true };
  if (dateKey && dueDate === dateKey) return { label: "Hoy", isLate: false };
  return { label: dueDate, isLate: false };
}

function getPeriodicStatusBadge(item: EvaluatedPeriodicTask): { label: string; className: string } {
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
    default:
      return {
        label: "Al día ✓",
        className: "appcc-badge appcc-badge-ok",
      };
  }
}

export function NotificationsDrawerModal({
  open,
  onOpenChange,
  initialTab,
  initialOpenAddForm = false,
  summary,
  dateKey,
  currentShift,
  soundEnabled = true,
  notificationPermission = "default",
  onToggleSound,
  onEnableNotifications,
  onTestNotification,
  onAddManualReminder,
  onToggleManualReminder,
  onDeleteManualReminder,
  onAcceptSuggestion,
  onDismissSuggestion,
  onMarkPeriodicDone,
  onActionTarget,
}: NotificationsDrawerModalProps) {
  const [activeTab, setActiveTab] = useState<NotificationsTabId>("relevo");
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [targetShift, setTargetShift] = useState<ReminderTargetShift>(currentShift);
  const [dueDate, setDueDate] = useState<string>(dateKey);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab ?? getDefaultNotificationsTab(summary));
    setShowAddForm(initialOpenAddForm);
    setTargetShift(currentShift);
    setDueDate(dateKey);
    // Sync tab and form only when modal opens or explicit initial intent changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialOpenAddForm]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddManualReminder({
      title: title.trim(),
      detail: detail.trim(),
      dueDate: dueDate || dateKey,
      targetShift,
    });
    setTitle("");
    setDetail("");
    setShowAddForm(false);
  };

  const handleNavigate = (target: ReminderActionTarget) => {
    onOpenChange(false);
    onActionTarget(target);
  };

  const relevoBadgeCount = summary.undoneManualCount + summary.suggestions.length;
  const tabs: Array<{ id: NotificationsTabId; label: string; count: number }> = [
    { id: "urgente", label: "Urgente", count: summary.urgentAlerts.length },
    { id: "relevo", label: "Relevo", count: relevoBadgeCount },
    { id: "cadencias", label: "Cadencias", count: summary.periodicSummary.actionableCount },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-5 sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-primary">
            <Bell className="size-5 shrink-0" />
            CENTRO DE AVISOS Y RELEVO
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Alertas urgentes del momento, notas entre turnos y resumen de cadencias de 7, 15 y 30 días.
          </DialogDescription>
        </DialogHeader>

        {(onToggleSound || onEnableNotifications || onTestNotification) && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-2.5 py-2 text-[11px]">
            {onToggleSound && (
              <button
                type="button"
                onClick={onToggleSound}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-extrabold transition-colors ${
                  soundEnabled
                    ? "bg-primary/15 text-primary"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="size-3.5" />
                ) : (
                  <VolumeX className="size-3.5" />
                )}
                {soundEnabled ? "Sonido ON" : "Silenciado"}
              </button>
            )}
            {onEnableNotifications &&
              notificationPermission !== "granted" &&
              notificationPermission !== "unsupported" && (
                <button
                  type="button"
                  onClick={onEnableNotifications}
                  className="rounded-lg bg-primary px-2.5 py-1 font-extrabold text-primary-foreground"
                >
                  Activar avisos móvil
                </button>
              )}
            {onTestNotification && (
              <button
                type="button"
                onClick={onTestNotification}
                className="ml-auto rounded-lg bg-secondary px-2.5 py-1 font-bold text-secondary-foreground hover:bg-accent"
              >
                Probar sonido
              </button>
            )}
          </div>
        )}

        <div
          role="tablist"
          aria-label="Secciones del centro de avisos"
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted p-1"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
                  selected
                    ? "bg-card text-primary shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                      tab.id === "urgente" && summary.hasOutOfRange
                        ? "bg-destructive text-destructive-foreground"
                        : selected
                          ? "bg-primary/15 text-primary"
                          : "bg-background text-foreground"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === "urgente" && (
          <div className="space-y-2.5">
            {summary.urgentAlerts.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-status-ok/40 bg-status-ok-bg/60 p-4 text-xs font-bold text-status-ok">
                <CheckCircle2 className="size-5 shrink-0" />
                <span>Sin alertas urgentes ahora mismo ✓</span>
              </div>
            ) : (
              summary.urgentAlerts.map((rem) => {
                const cardClass =
                  rem.priority === "critical"
                    ? "border-destructive/40 bg-status-bad-bg/70"
                    : rem.priority === "warning"
                      ? "border-warning/50 bg-warning/10"
                      : "border-border bg-muted/30";
                const badgeClass =
                  rem.priority === "critical"
                    ? "appcc-badge appcc-badge-bad"
                    : rem.priority === "warning"
                      ? "appcc-badge bg-warning/25 text-warning-foreground"
                      : "appcc-badge";
                return (
                  <div
                    key={rem.id}
                    className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border p-3 ${cardClass}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={badgeClass}>{rem.badge}</span>
                        <span className="text-xs font-extrabold text-foreground">{rem.title}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{rem.detail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleNavigate(rem.actionTarget)}
                      className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground hover:opacity-95"
                    >
                      {rem.actionLabel}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "relevo" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-foreground">
                <MessageSquarePlus className="size-4 shrink-0 text-primary" />
                Notas de relevo ({summary.undoneManualCount})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setTargetShift(currentShift);
                  setDueDate(dateKey);
                  setShowAddForm((v) => !v);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
              >
                {showAddForm ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
                {showAddForm ? "Cerrar" : "Nuevo relevo"}
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleSubmit}
                className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3"
              >
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Dejar descongelando merluza para mañana"
                  className="appcc-input"
                  required
                />
                <input
                  type="text"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="Nota adicional opcional (proveedor, cámara, cantidad…)"
                  className="appcc-input text-xs"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {TARGET_SHIFT_OPTIONS.map((opt) => {
                    const active = targetShift === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTargetShift(opt.id)}
                        className={`rounded-lg py-1.5 text-[11px] font-extrabold transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground hover:bg-accent"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    Fecha:
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="rounded-md border border-input bg-card px-2 py-1 text-xs text-foreground"
                    />
                  </label>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                  >
                    <Check className="size-3.5" />
                    Fijar relevo
                  </button>
                </div>
              </form>
            )}

            {summary.suggestions.length > 0 && (
              <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-primary">
                  <Lightbulb className="size-3.5 shrink-0" />
                  Sugerencias inteligentes ({summary.suggestions.length})
                </p>
                {summary.suggestions.map((sug) => (
                  <div
                    key={sug.suggestionKey}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span className="inline-block rounded bg-warning/25 px-1.5 py-0.5 text-[10px] font-extrabold text-warning-foreground">
                        {sug.reasonLabel}
                      </span>
                      <p className="text-xs font-bold text-foreground">{sug.title}</p>
                      <p className="text-[11px] text-muted-foreground">{sug.detail}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAcceptSuggestion(sug)}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-extrabold text-primary-foreground"
                      >
                        <Plus className="size-3.5" />
                        Añadir
                      </button>
                      <button
                        type="button"
                        aria-label={`Descartar sugerencia: ${sug.title}`}
                        onClick={() => onDismissSuggestion(sug.suggestionKey)}
                        className="rounded-lg bg-secondary p-1.5 text-secondary-foreground hover:bg-accent"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {summary.manualReminders.length === 0 ? (
              <p className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs text-muted-foreground">
                Sin notas de relevo activas. Pulsa “Nuevo relevo” para dejar un aviso al compañero o al siguiente turno.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                {summary.manualReminders.map((rem) => {
                  const dueBadge = formatDueBadge(rem.dueDate, dateKey);
                  const shiftLabel =
                    rem.targetShift === "cualquiera" ? "Cualquier turno" : SHIFT_LABELS[rem.targetShift];
                  return (
                    <div key={rem.id} className="flex items-start gap-2.5 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Marcar recordatorio: ${rem.title}`}
                        checked={rem.done}
                        onChange={() => onToggleManualReminder(rem.id)}
                        className="mt-0.5 size-5 shrink-0 rounded accent-primary"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p
                          className={`text-sm font-semibold leading-snug ${
                            rem.done ? "text-muted-foreground line-through" : "text-foreground"
                          }`}
                        >
                          {rem.title}
                        </p>
                        {rem.detail && <p className="text-xs text-muted-foreground">{rem.detail}</p>}
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="rounded bg-secondary px-1.5 py-0.5 font-extrabold text-secondary-foreground">
                            {shiftLabel}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-bold ${
                              dueBadge.isLate && !rem.done
                                ? "bg-status-bad-bg text-status-bad"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {dueBadge.label}
                          </span>
                          {rem.source === "suggested" && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 font-bold text-primary">
                              <Sparkles className="size-2.5" />
                              Sugerido
                            </span>
                          )}
                          <span className="text-muted-foreground">Por {rem.createdBy}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Eliminar recordatorio: ${rem.title}`}
                        onClick={() => onDeleteManualReminder(rem.id)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "cadencias" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 p-3">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <CalendarClock className="size-4 shrink-0 text-primary" />
                <span>Resumen 7 / 15 / 30 días</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                {summary.periodicSummary.overdueCount > 0 && (
                  <span className="appcc-badge appcc-badge-bad">
                    {summary.periodicSummary.overdueCount} vencida(s)
                  </span>
                )}
                {summary.periodicSummary.dueCount > 0 && (
                  <span className="appcc-badge bg-warning/25 text-warning-foreground">
                    {summary.periodicSummary.dueCount} hoy
                  </span>
                )}
                {summary.periodicSummary.upcomingCount > 0 && (
                  <span className="appcc-badge bg-primary/15 text-primary">
                    {summary.periodicSummary.upcomingCount} próxima(s)
                  </span>
                )}
                {summary.periodicSummary.tasks.length === 0 && (
                  <span className="appcc-badge appcc-badge-ok">Al día</span>
                )}
              </div>
            </div>

            {summary.periodicSummary.tasks.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-status-ok/40 bg-status-ok-bg/60 p-4 text-xs font-bold text-status-ok">
                <CheckCircle2 className="size-5 shrink-0" />
                <span>Todas las tareas periódicas (7 / 15 / 30 días) están al día ✓</span>
              </div>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                {summary.periodicSummary.tasks.map((item) => {
                  const badge = getPeriodicStatusBadge(item);
                  return (
                    <div
                      key={item.spec.key}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-extrabold text-muted-foreground">
                            {item.spec.cadenceShortLabel}
                          </span>
                          <span className={badge.className}>{badge.label}</span>
                        </div>
                        <p className="text-xs font-bold text-foreground">{item.spec.title}</p>
                        {item.record && (
                          <p className="text-[11px] text-muted-foreground">
                            Última: <span className="font-mono">{item.record.lastDoneDate}</span>
                            {item.record.lastDoneBy ? ` · ${item.record.lastDoneBy}` : ""}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!dateKey}
                        onClick={() => onMarkPeriodicDone(item.spec.key, item.spec.defaultIntervalDays)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-extrabold text-primary-foreground hover:opacity-95 disabled:opacity-50"
                      >
                        <Check className="size-3.5" />
                        Hecho hoy
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <AlertTriangle className="size-3.5 shrink-0 text-primary" />
                Las tareas periódicas no bloquean la firma diaria.
              </span>
              <button
                type="button"
                onClick={() => handleNavigate("periodicas")}
                className="font-extrabold text-primary hover:underline"
              >
                Gestionar las 14 cadencias →
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
