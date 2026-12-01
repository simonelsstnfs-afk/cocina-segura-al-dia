import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Bell, BellRing, Settings } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppccControlTab } from "@/components/AppccControlTab";
import { BottomNavigationBar } from "@/components/BottomNavigationBar";
import { IncidentModal } from "@/components/IncidentModal";
import { KitchenCustomizationView } from "@/components/KitchenCustomizationView";
import { KitchenSetupCard } from "@/components/KitchenSetupCard";
import { NotificationsDrawerModal } from "@/components/NotificationsDrawerModal";
import { TeamHubTab } from "@/components/TeamHubTab";
import { TimelineAssistant } from "@/components/TimelineAssistant";
import { ZonesExplorer, type ZoneId } from "@/components/ZonesExplorer";
import { parseNotificationLaunchUrl } from "@/lib/pwa-notifications";
import { usePwaAlerts } from "@/hooks/usePwaAlerts";
import { useSharedKitchen } from "@/hooks/useSharedKitchen";
import {
  CAMARAS,
  CHECKLIST_GROUPS,
  SHIFT_LABELS,
  SHOW_COOKING_CLEANING_DAYS,
  addDaysToDateKey,
  buildAdminPendingSummary,
  buildSanidadReport,
  calculateProgress,
  checkItemKey,
  getLocalDateKey,
  getOutOfRangeCameras,
  getPendingControls,
  getQualityOutOfRange,
  markPeriodicTaskDone,
  normalizeBuffetOpening,
  normalizeKitchenConfig,
  normalizePeriodicTasks,
  normalizeQuality,
  normalizeSuppliersState,
  parsePolarPercentage,
  toggleTemperatureSign,
  validateSignOff,
  type JarsRecord,
  type KitchenConfig,
  type SavedShiftRecord,
  type ShiftId,
  type ShowCookingCleaningRecord,
  type SuppliersWorkspaceState,
} from "@/lib/appcc-data";
import {
  buildOnDemandSanidadCsv,
  buildOnDemandSanidadReport,
  type DailyArchiveRecord,
} from "@/lib/daily-archive";
import {
  applyJarsUpdateToDraft,
  applyPeriodicTaskLastDoneToDraft,
  applyShowCookingUpdateToDraft,
  formatUserIdentity,
  signOutCleanly,
} from "@/lib/kitchen-sync";
import { resolveCameras, resolveChecklistGroups } from "@/lib/kitchen-config";
import { getChefDisplayName, resolveDaySchedule } from "@/lib/kitchen-schedule";
import { getOrdersSummaryForDate, type KitchenOrderId } from "@/lib/kitchen-orders";
import {
  supplierProfilesToOrderRules,
  type PurchaseRecord,
} from "@/lib/suppliers-data";
import {
  buildNotificationsSummary,
  createManualReminder,
  deleteManualReminder,
  toggleManualReminder,
  type NotificationsTabId,
  type ReminderActionTarget,
  type ReminderTargetShift,
  type SuggestedReminder,
} from "@/lib/reminders-engine";
import {
  getTimelineBlockForMinutes,
  resolveTimelineBlocks,
  type NavTabId,
} from "@/lib/timeline-blocks";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "Cocina Segura al Día — Control APPCC" },
      {
        name: "description",
        content:
          "Control diario APPCC compartido de cocina: temperaturas, limpieza, calidad, cuadrante e informe de Sanidad.",
      },
      { property: "og:title", content: "Cocina Segura al Día — Control APPCC" },
      {
        property: "og:description",
        content:
          "Control diario APPCC compartido de cocina: temperaturas, limpieza, calidad, cuadrante e informe de Sanidad.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SharedAppccHome,
});

function SharedAppccHome() {
  const { user, queryClient } = Route.useRouteContext();
  const navigate = useNavigate();
  const [activeNav, setActiveNav] = useState<NavTabId>("timeline");
  const [previousNav, setPreviousNav] = useState<NavTabId>("timeline");
  const [selectedZone, setSelectedZone] = useState<ZoneId | null>(null);
  const [selectedShift, setSelectedShift] = useState<ShiftId>("manana");
  const [manualSigner, setManualSigner] = useState<string | null>(null);
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsInitialTab, setNotificationsInitialTab] = useState<NotificationsTabId | undefined>(
    undefined,
  );
  const [notificationsOpenAddForm, setNotificationsOpenAddForm] = useState(false);
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });
  const userIdentity = useMemo(() => formatUserIdentity(user), [user]);

  useEffect(() => {
    setManualSigner(null);
  }, [user.id]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const launch = parseNotificationLaunchUrl(window.location.search);
    if (launch) {
      setNotificationsInitialTab(launch.tab);
      setNotificationsOpenAddForm(false);
      setNotificationsOpen(true);
      window.history.replaceState({}, "", window.location.pathname);
    }

    const onNotificationClick = (event: Event) => {
      const url = (event as CustomEvent<{ url?: unknown }>).detail?.url;
      const parsed = typeof url === "string" ? parseNotificationLaunchUrl(url) : null;
      setNotificationsInitialTab(parsed?.tab ?? "urgente");
      setNotificationsOpenAddForm(false);
      setNotificationsOpen(true);
    };
    window.addEventListener("appcc-notification-click", onNotificationClick);
    return () => window.removeEventListener("appcc-notification-click", onNotificationClick);
  }, []);

  const {
    todayKey,
    fechaTexto,
    kitchen,
    isMainAdmin,
    accessLogs,
    loading,
    draft,
    history,
    schedule,
    syncState,
    isOnline,
    hasPendingOfflineChanges,
    pendingCode,
    hasLocalData,
    setDraft,
    setSchedule,
    uploadPhoto,
    appendShiftRecord,
    flushCloudSave,
    retryCloudSync,
    cancelPendingSave,
    handleCreateKitchen,
    handleJoinKitchen,
    rotateInviteCode,
    recordMemberExit,
  } = useSharedKitchen(user.id, userIdentity);

  const todaySchedule = useMemo(() => resolveDaySchedule(schedule, todayKey), [schedule, todayKey]);
  const scheduledShiftChef = todaySchedule.shifts[selectedShift];
  const defaultShiftSigner = getChefDisplayName(schedule, scheduledShiftChef);
  const currentQuien = manualSigner ?? (draft.quien.trim() ? draft.quien : defaultShiftSigner);
  const suppliersState = useMemo(
    () => normalizeSuppliersState(draft.suppliersState),
    [draft.suppliersState],
  );
  const supplierOrderRules = useMemo(
    () => supplierProfilesToOrderRules(suppliersState.suppliers),
    [suppliersState.suppliers],
  );
  const ordersSummary = useMemo(
    () => getOrdersSummaryForDate(todayKey, draft.ordersDone, supplierOrderRules),
    [todayKey, draft.ordersDone, supplierOrderRules],
  );

  const kitchenConfig = useMemo(
    () => normalizeKitchenConfig(draft.kitchenConfig),
    [draft.kitchenConfig],
  );
  const resolvedGroups = useMemo(
    () => resolveChecklistGroups(CHECKLIST_GROUPS, kitchenConfig),
    [kitchenConfig],
  );
  const resolvedCameras = useMemo(
    () => resolveCameras(CAMARAS, kitchenConfig),
    [kitchenConfig],
  );
  const resolvedBlocks = useMemo(
    () => resolveTimelineBlocks(kitchenConfig, resolvedGroups),
    [kitchenConfig, resolvedGroups],
  );

  const progress = useMemo(
    () =>
      calculateProgress(
        draft.temps,
        draft.checks,
        draft.periodicTasks,
        todayKey,
        resolvedGroups,
        resolvedCameras,
      ),
    [draft.temps, draft.checks, draft.periodicTasks, todayKey, resolvedGroups, resolvedCameras],
  );
  const outOfRange = useMemo(
    () => [
      ...getOutOfRangeCameras(draft.temps, resolvedCameras),
      ...getQualityOutOfRange(draft.quality, resolvedCameras, kitchenConfig),
    ],
    [draft.temps, draft.quality, kitchenConfig, resolvedCameras],
  );

  const todayShiftRecords = useMemo(() => {
    const map: Partial<Record<ShiftId, SavedShiftRecord>> = {};
    for (const record of history) {
      if (!todayKey || record.fechaIso.startsWith(todayKey)) map[record.turno] = record;
    }
    return map;
  }, [history, todayKey]);

  const adminSummary = useMemo(
    () =>
      buildAdminPendingSummary(
        draft,
        todayShiftRecords,
        ordersSummary,
        resolvedGroups,
        resolvedCameras,
      ),
    [draft, todayShiftRecords, ordersSummary, resolvedGroups, resolvedCameras],
  );

  const realTimeShift = useMemo(
    () => getTimelineBlockForMinutes(nowMinutes, resolvedBlocks).shift,
    [nowMinutes, resolvedBlocks],
  );

  const notificationsSummary = useMemo(
    () =>
      buildNotificationsSummary({
        draft,
        dateKey: todayKey,
        nowMinutes,
        currentShift: realTimeShift,
        config: kitchenConfig,
        groups: resolvedGroups,
        cameras: resolvedCameras,
        supplierRules: supplierOrderRules,
      }),
    [
      draft,
      todayKey,
      nowMinutes,
      realTimeShift,
      kitchenConfig,
      resolvedGroups,
      resolvedCameras,
      supplierOrderRules,
    ],
  );

  const pwaAlerts = usePwaAlerts(notificationsSummary, todayKey, kitchen?.id);

  const handleSignOut = async () => {
    await flushCloudSave();
    cancelPendingSave();
    await recordMemberExit();
    await signOutCleanly(queryClient);
    void navigate({ to: "/auth", replace: true });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm font-semibold text-muted-foreground">
        Cargando cocina compartida…
      </div>
    );
  }

  if (!kitchen) {
    return (
      <KitchenSetupCard
        userEmail={user.email ?? ""}
        initialCode={pendingCode}
        hasLocalData={hasLocalData}
        onCreateKitchen={handleCreateKitchen}
        onJoinKitchen={handleJoinKitchen}
        onSignOut={handleSignOut}
      />
    );
  }

  const handleSelectNav = (nav: NavTabId) => {
    if (nav === "settings") {
      if (!isMainAdmin) return;
      if (activeNav === "settings") {
        void flushCloudSave();
        setActiveNav(previousNav === "settings" ? "timeline" : previousNav);
      } else {
        setPreviousNav(activeNav);
        setActiveNav("settings");
      }
      return;
    }
    if (activeNav === "settings") {
      void flushCloudSave();
    }
    if (nav === "timeline" && typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
    setActiveNav(nav);
    if (nav !== "zones") setSelectedZone(null);
  };

  const handleKitchenConfigChange = (nextConfig: KitchenConfig) => {
    if (!isMainAdmin) return;
    setDraft((prev) => ({ ...prev, kitchenConfig: nextConfig }));
  };

  const handleSuppliersStateChange = (nextSuppliers: SuppliersWorkspaceState) => {
    setDraft((prev) => ({ ...prev, suppliersState: nextSuppliers }));
  };

  const handleRecordPurchase = (record: PurchaseRecord, markTodayDone: boolean) => {
    setDraft((prev) => {
      const currentSup = normalizeSuppliersState(prev.suppliersState);
      const nextLog = [record, ...currentSup.purchaseLog].slice(0, 300);
      return {
        ...prev,
        suppliersState: {
          ...currentSup,
          purchaseLog: nextLog,
        },
        ...(markTodayDone
          ? { ordersDone: { ...(prev.ordersDone ?? {}), [record.supplierId]: true } }
          : {}),
      };
    });
  };

  const handleGoToZone = (zone?: ZoneId) => {
    setSelectedZone(zone ?? null);
    setActiveNav("zones");
  };

  const handleGoToControl = (shift?: ShiftId) => {
    if (shift) {
      setSelectedShift(shift);
      setManualSigner(null);
    }
    setActiveNav("control");
  };

  const handleOpenNotifications = (options?: {
    tab?: NotificationsTabId;
    openAddForm?: boolean;
  }) => {
    setNotificationsInitialTab(options?.tab);
    setNotificationsOpenAddForm(Boolean(options?.openAddForm));
    setNotificationsOpen(true);
  };

  const handleReminderAction = (target: ReminderActionTarget) => {
    if (target === "incident") {
      setIncidentModalOpen(true);
      return;
    }
    if (target === "control") {
      handleGoToControl(realTimeShift);
      return;
    }
    handleGoToZone(target);
  };

  const handleShiftChange = (shift: ShiftId) => {
    setSelectedShift(shift);
    setManualSigner(null);
  };

  const handleQuienChange = (value: string) => {
    setManualSigner(value);
    setDraft((prev) => ({ ...prev, quien: value }));
  };

  const handleTempChange = (camId: string, value: string) => {
    setDraft((prev) => ({ ...prev, temps: { ...prev.temps, [camId]: value } }));
  };

  const handleToggleSign = (camId: string) => {
    setDraft((prev) => ({
      ...prev,
      temps: { ...prev.temps, [camId]: toggleTemperatureSign(prev.temps[camId]) },
    }));
    const inputEl = document.getElementById(camId);
    if (inputEl instanceof HTMLInputElement) inputEl.focus();
  };

  const handleCheckToggle = (key: string, checked: boolean) => {
    setDraft((prev) => ({ ...prev, checks: { ...prev.checks, [key]: checked } }));
  };

  const handleOrderToggle = (orderId: KitchenOrderId, done: boolean) => {
    setDraft((prev) => ({ ...prev, ordersDone: { ...prev.ordersDone, [orderId]: done } }));
  };

  const handleMarkShowCookingDoneToday = () => {
    if (!draft.dateKey) return;
    const nextCleaning = addDaysToDateKey(draft.dateKey, SHOW_COOKING_CLEANING_DAYS);
    setDraft((prev) => ({
      ...prev,
      showCookingCleaning: { lastCleaning: draft.dateKey, nextCleaning },
      checks: { ...prev.checks, [checkItemKey("checkQuincenal", 4)]: true },
      periodicTasks: markPeriodicTaskDone(
        prev.periodicTasks,
        "checkQuincenal:4",
        draft.dateKey,
        userIdentity,
        SHOW_COOKING_CLEANING_DAYS,
      ),
    }));
  };

  const handleMarkPeriodicDone = (key: string, intervalDays: number) => {
    if (!todayKey) return;
    setDraft((prev) => {
      const nextPeriodic = markPeriodicTaskDone(prev.periodicTasks, key, todayKey, userIdentity, intervalDays);
      const nextShowCooking =
        key === "checkQuincenal:4"
          ? { lastCleaning: todayKey, nextCleaning: addDaysToDateKey(todayKey, intervalDays) }
          : prev.showCookingCleaning;
      const nextJars = key === "checkSemanal:5" ? { ...prev.jars, lastChange: todayKey } : prev.jars;
      return {
        ...prev,
        checks: { ...prev.checks, [key]: true },
        periodicTasks: nextPeriodic,
        showCookingCleaning: nextShowCooking,
        jars: nextJars,
      };
    });
    toast.success("Tarea periódica registrada ✓");
  };

  const handleSetPeriodicLastDone = (key: string, lastDoneDate: string, intervalDays: number) => {
    setDraft((prev) =>
      applyPeriodicTaskLastDoneToDraft(prev, key, lastDoneDate, userIdentity, intervalDays, todayKey),
    );
  };

  const handleJarsChange = (jars: JarsRecord) => {
    setDraft((prev) => applyJarsUpdateToDraft(prev, jars, userIdentity, todayKey));
  };

  const handleShowCookingChange = (showCookingCleaning: ShowCookingCleaningRecord) => {
    setDraft((prev) => applyShowCookingUpdateToDraft(prev, showCookingCleaning, userIdentity, todayKey));
  };

  const handleAddManualReminder = (input: {
    title: string;
    detail: string;
    dueDate: string;
    targetShift: ReminderTargetShift;
  }) => {
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `rem-${Date.now()}`;
    const reminder = createManualReminder({
      id,
      title: input.title,
      detail: input.detail,
      dueDate: input.dueDate,
      targetShift: input.targetShift,
      createdBy: currentQuien.trim() || userIdentity,
      nowIso: new Date().toISOString(),
      source: "manual",
    });
    setDraft((prev) => ({
      ...prev,
      manualReminders: [reminder, ...(prev.manualReminders ?? [])],
    }));
    toast.success("Recordatorio de relevo fijado ✓");
  };

  const handleToggleManualReminder = (id: string) => {
    const actor = currentQuien.trim() || userIdentity;
    const nowIso = new Date().toISOString();
    setDraft((prev) => ({
      ...prev,
      manualReminders: toggleManualReminder(prev.manualReminders ?? [], id, actor, nowIso),
    }));
  };

  const handleDeleteManualReminder = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      manualReminders: deleteManualReminder(prev.manualReminders ?? [], id),
    }));
  };

  const handleAcceptSuggestion = (suggestion: SuggestedReminder) => {
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sug-${Date.now()}`;
    const reminder = createManualReminder({
      id,
      title: suggestion.title,
      detail: suggestion.detail,
      dueDate: suggestion.dueDate,
      targetShift: suggestion.targetShift,
      createdBy: currentQuien.trim() || userIdentity,
      nowIso: new Date().toISOString(),
      source: "suggested",
      suggestionKey: suggestion.suggestionKey,
    });
    setDraft((prev) => ({
      ...prev,
      manualReminders: [reminder, ...(prev.manualReminders ?? [])],
    }));
    toast.success("Sugerencia añadida al relevo ✓");
  };

  const handleDismissSuggestion = (suggestionKey: string) => {
    setDraft((prev) => {
      const existing = prev.dismissedSuggestions ?? [];
      if (existing.includes(suggestionKey)) return prev;
      return {
        ...prev,
        dismissedSuggestions: [...existing, suggestionKey],
      };
    });
  };

  const handleSave = async () => {
    if (
      draft.fryers.some((f) => f.polars.trim() && parsePolarPercentage(f.polars) === null) ||
      (draft.fryerLimit.trim() &&
        (parsePolarPercentage(draft.fryerLimit) === null || parsePolarPercentage(draft.fryerLimit) === 0))
    ) {
      toast.error("Revisa los componentes polares: medición de 0 a 100% y límite mayor que 0%.");
      return;
    }
    const pending = getPendingControls(
      selectedShift,
      draft.temps,
      draft.checks,
      draft.periodicTasks ?? {},
      todayKey,
      resolvedGroups,
      resolvedCameras,
    );
    if (pending.length > 0) {
      toast.error(
        `Faltan ${pending.length} control(es) del turno ${SHIFT_LABELS[selectedShift]}: ${pending.slice(0, 3).join(" · ")}${pending.length > 3 ? "…" : ""}`,
      );
      return;
    }
    const validation = validateSignOff({
      temps: draft.temps,
      quality: draft.quality,
      accion: draft.accion,
      tieneFoto: Boolean(draft.fotoDataUrl || draft.fotoNombre),
      cameras: resolvedCameras,
      kitchenConfig,
    });
    if (!validation.ok) {
      toast.error(validation.message);
      return;
    }

    const now = new Date();
    const quien = currentQuien.trim() || defaultShiftSigner;
    const record: SavedShiftRecord = {
      id: `${now.getTime()}-${selectedShift}`,
      fecha: now.toLocaleString("es-ES"),
      fechaIso: `${getLocalDateKey(now)}T${now.toTimeString().slice(0, 8)}`,
      turno: selectedShift,
      quien,
      accion: draft.accion.trim(),
      progreso: `${progress.percent}%`,
      fueraDeRango: outOfRange.map((item) => `${item.camera.name} (${item.value}°C)`),
      tieneFoto: Boolean(draft.fotoDataUrl || draft.fotoNombre),
      fotoNombre: draft.fotoNombre,
      ...(draft.fotoDataUrl ? { fotoDataUrl: draft.fotoDataUrl } : {}),
      fryers: draft.fryers.map((f) => ({ ...f })),
      fryerLimit: draft.fryerLimit,
      jars: { ...draft.jars },
      quality: normalizeQuality(draft.quality),
      showCookingCleaning: { ...draft.showCookingCleaning },
      buffetOpening: normalizeBuffetOpening(draft.buffetOpening),
      periodicTasks: normalizePeriodicTasks(draft.periodicTasks),
      temps: { ...draft.temps },
      checks: { ...draft.checks },
      cuenta: userIdentity,
    };

    const saved = await appendShiftRecord(record);
    if (saved) toast.success(`Guardado y sincronizado · Turno ${SHIFT_LABELS[selectedShift]} · ${quien} (${record.progreso})`);
  };

  const handleExport = () => {
    const teamHeader = `${schedule.headChefName.toUpperCase()} Y ${schedule.sousChefName.toUpperCase()}`;
    const reportText = buildSanidadReport(
      history,
      draft.temps,
      draft.fryers,
      draft.fryerLimit,
      draft.dateKey,
      draft.jars,
      draft.quality,
      draft.showCookingCleaning,
      teamHeader,
      draft.buffetOpening,
      draft.periodicTasks,
      resolvedGroups,
      resolvedCameras,
      kitchenConfig,
    );
    const blob = new Blob([reportText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `informe-appcc-${todayKey || "cocina"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Informe descargado. Ya lo tienes listo para Sanidad.");
  };

  const handleExportAuditRange = (
    records: SavedShiftRecord[],
    rangeLabel: string,
    fileSuffix: string,
    dailyRecords: DailyArchiveRecord[] = [],
    format: "txt" | "csv" = "txt",
  ) => {
    const teamHeader = `${schedule.headChefName.toUpperCase()} Y ${schedule.sousChefName.toUpperCase()}`;
    const isCsv = format === "csv";
    const content = isCsv
      ? buildOnDemandSanidadCsv({
          dailyRecords,
          shiftRecords: records,
          kitchenConfig,
        })
      : buildOnDemandSanidadReport({
          dailyRecords,
          shiftRecords: records,
          rangeLabel,
          teamHeader,
          kitchenConfig,
        });
    const blob = new Blob([content], {
      type: isCsv ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isCsv ? `datos-appcc-${fileSuffix}.csv` : `informe-appcc-${fileSuffix}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(
      isCsv
        ? "Hoja Excel (.csv) descargada con lecturas completas ✓"
        : "Informe del rango descargado para Sanidad ✓",
    );
  };

  const handleCopyInvite = async () => {
    const link = `${window.location.origin}/auth?codigo=${kitchen.inviteCode}`;
    const text = `Hola ${schedule.sousChefName}, aquí tienes el acceso compartido al Control APPCC de cocina:\n${link}\nCódigo de cocina: ${kitchen.inviteCode}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Invitación copiada. Pégala en WhatsApp para pasársela a tu segundo.");
    } catch {
      toast.info(`Código: ${kitchen.inviteCode} · Enlace: ${link}`);
    }
  };

  const syncLabel =
    !isOnline || hasPendingOfflineChanges
      ? "Sin red · Pendiente"
      : syncState === "saving"
        ? "Guardando…"
        : syncState === "error"
          ? "Sin conexión"
          : "Sincronizado ✓";

  const isTimelineView = activeNav === "timeline";

  return (
    <div
      className={
        isTimelineView
          ? "flex h-dvh flex-col overflow-hidden bg-background"
          : "min-h-screen bg-background pb-32"
      }
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-border/60 bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              title={syncLabel}
              className={`size-2.5 shrink-0 rounded-full ${
                !isOnline || hasPendingOfflineChanges || syncState === "error"
                  ? "bg-destructive"
                  : syncState === "saving"
                    ? "animate-pulse bg-warning"
                    : "bg-primary"
              }`}
            />
            <div className="min-w-0">
              <span className="block truncate text-xs font-extrabold tracking-tight text-foreground">
                {kitchen.name}
              </span>
              <span className="block truncate text-[11px] font-medium text-muted-foreground">
                {!isOnline || hasPendingOfflineChanges || syncState !== "ok"
                  ? syncLabel
                  : `${userIdentity.split(" (")[0] ?? userIdentity}${isMainAdmin ? " · Admin" : ""}`}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isMainAdmin && (
              <button
                type="button"
                aria-label="Personalizar cocina"
                aria-pressed={activeNav === "settings"}
                onClick={() => handleSelectNav("settings")}
                className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
                  activeNav === "settings"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground hover:bg-accent"
                }`}
              >
                <Settings className="size-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={
                notificationsSummary.totalCount > 0
                  ? `Centro de avisos (${notificationsSummary.totalCount} pendientes)`
                  : "Centro de avisos"
              }
              onClick={() => handleOpenNotifications()}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                notificationsSummary.badgeTone === "critical"
                  ? "bg-destructive text-destructive-foreground"
                  : notificationsSummary.badgeTone === "warning"
                    ? "bg-warning/20 text-warning-foreground"
                    : "bg-secondary text-secondary-foreground hover:bg-accent"
              }`}
            >
              {notificationsSummary.badgeTone === "critical" ? (
                <BellRing className="size-3.5 shrink-0" />
              ) : (
                <Bell className="size-3.5 shrink-0" />
              )}
              <span>Avisos</span>
              {notificationsSummary.totalCount > 0 && (
                <span className="font-mono">{notificationsSummary.totalCount}</span>
              )}
            </button>
          </div>
        </div>
      </header>

      <div
        className={
          isTimelineView
            ? "mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col px-4 pt-3"
            : "mx-auto max-w-xl px-4 pt-4"
        }
      >
        <main className={isTimelineView ? "flex min-h-0 flex-1 flex-col" : "space-y-4"}>
          {activeNav === "timeline" && (
            <TimelineAssistant
              draft={draft}
              blocks={resolvedBlocks}
              checklistGroups={resolvedGroups}
              cameras={resolvedCameras}
              kitchenConfig={kitchenConfig}
              supplierOrderRules={supplierOrderRules}
              todayKey={todayKey}
              nowMinutes={nowMinutes}
              fechaTexto={fechaTexto}
              userIdentity={userIdentity}
              isMainAdmin={isMainAdmin}
              schedule={schedule}
              progress={progress}
              outOfRange={outOfRange}
              ordersSummary={ordersSummary}
              todayShiftRecords={todayShiftRecords}
              onTempChange={handleTempChange}
              onToggleSign={handleToggleSign}
              onCheckToggle={handleCheckToggle}
              onOrderToggle={handleOrderToggle}
              onQualityChange={(quality) => setDraft((prev) => ({ ...prev, quality }))}
              onBuffetOpeningChange={(buffetOpening) => setDraft((prev) => ({ ...prev, buffetOpening }))}
              onFryersChange={(fryers) => setDraft((prev) => ({ ...prev, fryers }))}
              onFryerLimitChange={(fryerLimit) => setDraft((prev) => ({ ...prev, fryerLimit }))}
              onJarsChange={handleJarsChange}
              onShowCookingChange={handleShowCookingChange}
              onMarkShowCookingDoneToday={handleMarkShowCookingDoneToday}
              onMarkPeriodicDone={handleMarkPeriodicDone}
              onSetPeriodicLastDone={handleSetPeriodicLastDone}
              notificationsSummary={notificationsSummary}
              onOpenNotifications={handleOpenNotifications}
              onOpenIncidentModal={() => setIncidentModalOpen(true)}
              onGoToZone={handleGoToZone}
              onGoToControl={handleGoToControl}
            />
          )}

          {activeNav === "zones" && (
            <ZonesExplorer
              selectedZone={selectedZone}
              onSelectZone={setSelectedZone}
              draft={draft}
              blocks={resolvedBlocks}
              checklistGroups={resolvedGroups}
              cameras={resolvedCameras}
              kitchenConfig={kitchenConfig}
              suppliersState={suppliersState}
              supplierOrderRules={supplierOrderRules}
              kitchenName={kitchen.name}
              senderName={currentQuien}
              isMainAdmin={isMainAdmin}
              todayKey={todayKey}
              outOfRange={outOfRange}
              ordersSummary={ordersSummary}
              onTempChange={handleTempChange}
              onToggleSign={handleToggleSign}
              onCheckToggle={handleCheckToggle}
              onOrderToggle={handleOrderToggle}
              onSuppliersStateChange={handleSuppliersStateChange}
              onRecordPurchase={handleRecordPurchase}
              onQualityChange={(quality) => setDraft((prev) => ({ ...prev, quality }))}
              onBuffetOpeningChange={(buffetOpening) => setDraft((prev) => ({ ...prev, buffetOpening }))}
              onFryersChange={(fryers) => setDraft((prev) => ({ ...prev, fryers }))}
              onFryerLimitChange={(fryerLimit) => setDraft((prev) => ({ ...prev, fryerLimit }))}
              onJarsChange={handleJarsChange}
              onShowCookingChange={handleShowCookingChange}
              onMarkShowCookingDoneToday={handleMarkShowCookingDoneToday}
              onMarkPeriodicDone={handleMarkPeriodicDone}
              onSetPeriodicLastDone={handleSetPeriodicLastDone}
              onOpenIncidentModal={() => setIncidentModalOpen(true)}
              onGoControl={() => handleGoToControl()}
            />
          )}

          {activeNav === "team" && (
            <TeamHubTab
              schedule={schedule}
              checklistGroups={resolvedGroups}
              todayKey={todayKey}
              todaySchedule={todaySchedule}
              ordersSummary={ordersSummary}
              checks={draft.checks}
              isMainAdmin={isMainAdmin}
              onScheduleChange={(next) => {
                if (!isMainAdmin) return;
                setSchedule(next);
              }}
              onCheckToggle={handleCheckToggle}
              onGoToMorningOrders={() => handleGoToZone("proveedores")}
            />
          )}

          {activeNav === "control" && (
            <AppccControlTab
              kitchenId={kitchen.id}
              currentUserId={user.id}
              currentDraft={draft}
              resolvedGroups={resolvedGroups}
              resolvedCameras={resolvedCameras}
              kitchenConfig={kitchenConfig}
              outOfRange={outOfRange}
              accion={draft.accion}
              quien={currentQuien}
              fotoNombre={draft.fotoNombre}
              fotoDataUrl={draft.fotoDataUrl}
              selectedShift={selectedShift}
              todayKey={todayKey}
              todayShiftRecords={todayShiftRecords}
              history={history}
              headChefName={schedule.headChefName}
              sousChefName={schedule.sousChefName}
              scheduledShiftChef={scheduledShiftChef}
              inviteCode={kitchen.inviteCode}
              userIdentity={userIdentity}
              isMainAdmin={isMainAdmin}
              accessLogs={accessLogs}
              adminSummary={adminSummary}
              schedule={schedule}
              todayShifts={todaySchedule.shifts}
              syncState={syncState}
              syncLabel={syncLabel}
              isOnline={isOnline}
              hasPendingOfflineChanges={hasPendingOfflineChanges}
              pwaAlerts={pwaAlerts}
              onQuienChange={handleQuienChange}
              onShiftChange={handleShiftChange}
              onOpenIncidentModal={() => setIncidentModalOpen(true)}
              onOpenSettings={isMainAdmin ? () => handleSelectNav("settings") : undefined}
              onRetryCloudSync={() => void retryCloudSync()}
              onExport={handleExport}
              onExportAuditRange={handleExportAuditRange}
              onSave={() => void handleSave()}
              onCopyInvite={() => void handleCopyInvite()}
              onRotateInviteCode={isMainAdmin ? rotateInviteCode : undefined}
              onSignOut={() => void handleSignOut()}
            />
          )}

          {activeNav === "settings" && isMainAdmin && (
            <KitchenCustomizationView
              config={kitchenConfig}
              season={draft.buffetOpening.season}
              syncState={syncState}
              hasPendingOfflineChanges={hasPendingOfflineChanges}
              onRetrySync={() => void retryCloudSync()}
              onChange={handleKitchenConfigChange}
              onSeasonChange={(season) =>
                setDraft((prev) => ({
                  ...prev,
                  buffetOpening: { ...prev.buffetOpening, season },
                }))
              }
              onBack={async () => {
                await flushCloudSave();
                handleSelectNav(previousNav === "settings" ? "timeline" : previousNav);
              }}
            />
          )}
        </main>
      </div>

      <IncidentModal
        open={incidentModalOpen}
        onOpenChange={setIncidentModalOpen}
        outOfRange={outOfRange}
        accion={draft.accion}
        fotoNombre={draft.fotoNombre}
        fotoDataUrl={draft.fotoDataUrl}
        onAccionChange={(value) => setDraft((prev) => ({ ...prev, accion: value }))}
        onFotoSelected={(fileName, dataUrl) => {
          setDraft((prev) => ({ ...prev, fotoNombre: fileName, fotoDataUrl: dataUrl }));
          void uploadPhoto(fileName, dataUrl).then((uploaded) => {
            if (uploaded.url && uploaded.url !== dataUrl) {
              setDraft((prev) =>
                prev.fotoDataUrl === dataUrl
                  ? { ...prev, fotoNombre: uploaded.fileName, fotoDataUrl: uploaded.url }
                  : prev,
              );
            }
          });
        }}
        onClearFoto={() => setDraft((prev) => ({ ...prev, fotoNombre: "", fotoDataUrl: "" }))}
      />

      <NotificationsDrawerModal
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        initialTab={notificationsInitialTab}
        initialOpenAddForm={notificationsOpenAddForm}
        summary={notificationsSummary}
        dateKey={todayKey}
        currentShift={realTimeShift}
        soundEnabled={pwaAlerts.prefs.soundEnabled}
        notificationPermission={pwaAlerts.permission}
        onToggleSound={() => pwaAlerts.updatePrefs({ soundEnabled: !pwaAlerts.prefs.soundEnabled })}
        onEnableNotifications={() => void pwaAlerts.enableSystemNotifications()}
        onTestNotification={() => void pwaAlerts.sendTestNotification("warning")}
        onAddManualReminder={handleAddManualReminder}
        onToggleManualReminder={handleToggleManualReminder}
        onDeleteManualReminder={handleDeleteManualReminder}
        onAcceptSuggestion={handleAcceptSuggestion}
        onDismissSuggestion={handleDismissSuggestion}
        onMarkPeriodicDone={handleMarkPeriodicDone}
        onActionTarget={handleReminderAction}
      />

      <BottomNavigationBar
        activeNav={activeNav}
        outOfRangeCount={outOfRange.length}
        hasIncidentPhoto={Boolean(draft.fotoDataUrl || draft.fotoNombre)}
        onSelectNav={handleSelectNav}
        onOpenIncidentModal={() => setIncidentModalOpen(true)}
      />
    </div>
  );
}
