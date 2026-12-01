import { Link } from "@tanstack/react-router";
import {
  BellRing,
  Camera,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  FileText,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings,
  Share2,
  ShieldAlert,
  Smartphone,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppccAdminPanel } from "@/components/AppccAdminPanel";
import { AppccAuditHistoryView } from "@/components/AppccAuditHistoryView";
import type { PwaAlertsController } from "@/hooks/usePwaAlerts";
import {
  SHIFT_LABELS,
  type AdminPendingWorkSummary,
  type CameraSpec,
  type ChecklistGroup,
  type DailyDraft,
  type KitchenConfig,
  type SavedShiftRecord,
  type ShiftId,
} from "@/lib/appcc-data";
import { computeEquipmentReincidence } from "@/lib/audit-history";
import {
  fetchActiveSessions,
  revokeOtherSessions,
  type UserSessionInfo,
} from "@/lib/auth-client";
import type { DailyArchiveRecord } from "@/lib/daily-archive";
import type { ChefRole, KitchenSchedule } from "@/lib/kitchen-schedule";
import type { KitchenAccessLog } from "@/lib/kitchen-sync";

interface AppccControlTabProps {
  kitchenId: string;
  currentUserId: string;
  currentDraft: DailyDraft;
  resolvedGroups?: ChecklistGroup[] | undefined;
  resolvedCameras?: ReadonlyArray<CameraSpec> | undefined;
  kitchenConfig?: KitchenConfig | undefined;
  outOfRange: Array<{ camera: CameraSpec; value: string }>;
  accion: string;
  quien: string;
  fotoNombre: string;
  fotoDataUrl: string;
  selectedShift: ShiftId;
  todayKey: string;
  todayShiftRecords: Partial<Record<ShiftId, SavedShiftRecord>>;
  history: SavedShiftRecord[];
  headChefName: string;
  sousChefName: string;
  scheduledShiftChef: ChefRole;
  inviteCode: string;
  userIdentity: string;
  isMainAdmin: boolean;
  accessLogs: KitchenAccessLog[];
  adminSummary: AdminPendingWorkSummary;
  schedule: KitchenSchedule;
  todayShifts: Record<ShiftId, ChefRole>;
  syncState: "ok" | "saving" | "error";
  syncLabel: string;
  isOnline: boolean;
  hasPendingOfflineChanges: boolean;
  pwaAlerts: PwaAlertsController;
  onQuienChange: (value: string) => void;
  onShiftChange: (shift: ShiftId) => void;
  onOpenIncidentModal: () => void;
  onOpenSettings?: (() => void) | undefined;
  onRetryCloudSync: () => void;
  onExport: () => void;
  onExportAuditRange: (
    records: SavedShiftRecord[],
    rangeLabel: string,
    fileSuffix: string,
    dailyRecords?: DailyArchiveRecord[],
    format?: "txt" | "csv",
  ) => void;
  onSave: () => void;
  onCopyInvite: () => void;
  onRotateInviteCode?: (() => Promise<string>) | undefined;
  onSignOut: () => void;
}

export function AppccControlTab({
  kitchenId,
  currentUserId,
  currentDraft,
  resolvedGroups,
  resolvedCameras,
  kitchenConfig,
  outOfRange,
  accion,
  quien,
  fotoNombre,
  fotoDataUrl,
  selectedShift,
  todayKey,
  todayShiftRecords,
  history,
  headChefName,
  sousChefName,
  scheduledShiftChef,
  inviteCode,
  userIdentity,
  isMainAdmin,
  accessLogs,
  adminSummary,
  schedule,
  todayShifts,
  syncState,
  syncLabel,
  isOnline,
  hasPendingOfflineChanges,
  pwaAlerts,
  onQuienChange,
  onShiftChange,
  onOpenIncidentModal,
  onOpenSettings,
  onRetryCloudSync,
  onExport,
  onExportAuditRange,
  onSave,
  onCopyInvite,
  onRotateInviteCode,
  onSignOut,
}: AppccControlTabProps) {
  const [showAuditHistory, setShowAuditHistory] = useState(false);
  const [confirmRotateInvite, setConfirmRotateInvite] = useState(false);
  const [rotatingInvite, setRotatingInvite] = useState(false);
  const [sessions, setSessions] = useState<UserSessionInfo[] | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  useEffect(() => {
    let active = true;
    fetchActiveSessions()
      .then((rows) => {
        if (active) setSessions(rows);
      })
      .catch(() => {
        if (active) setSessions(null);
      });
    return () => {
      active = false;
    };
  }, [currentUserId]);
  const reincidence30d = useMemo(
    () => computeEquipmentReincidence(history, todayKey, 30),
    [history, todayKey],
  );
  const shifts: ShiftId[] = ["manana", "tarde", "cierre"];
  const headSignerLabel = `${headChefName} (Jefe Cocina)`;
  const sousSignerLabel = `${sousChefName} (Segundo)`;

  if (showAuditHistory) {
    return (
      <AppccAuditHistoryView
        kitchenId={kitchenId}
        currentDraft={currentDraft}
        history={history}
        todayKey={todayKey}
        isMainAdmin={isMainAdmin}
        cameras={resolvedCameras}
        groups={resolvedGroups}
        kitchenConfig={kitchenConfig}
        onBack={() => setShowAuditHistory(false)}
        onExportRange={onExportAuditRange}
      />
    );
  }

  const syncBadgeClass =
    syncState === "error"
      ? "bg-status-bad-bg text-status-bad border-status-bad/30"
      : syncState === "saving"
        ? "bg-warning/20 text-warning-foreground border-warning/40"
        : "bg-status-ok-bg text-status-ok border-status-ok/30";

  return (
    <div className="space-y-4">
      <section className="rounded-[26px] border border-border/75 bg-card p-5 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              CONTROL Y DIRECCIÓN
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-foreground">
              Control
            </h1>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              Firmas, histórico, PWA y Sanidad
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="appcc-icon-ring">
              <Settings className="size-5" />
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${syncBadgeClass}`}
            >
              {syncState === "error" ? (
                <WifiOff className="size-3" />
              ) : syncState === "saving" ? (
                <RefreshCw className="size-3 animate-spin" />
              ) : (
                <Wifi className="size-3" />
              )}
              {syncLabel}
            </span>
          </div>
        </div>

        {(hasPendingOfflineChanges || !isOnline) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/15 px-3 py-2 text-xs">
            <span className="font-semibold text-foreground">
              {!isOnline
                ? "Sin conexión en el móvil. Tus cambios quedan guardados en local hasta que vuelva la red."
                : "Hay cambios locales pendientes de subir a la nube."}
            </span>
            <button
              type="button"
              onClick={onRetryCloudSync}
              className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-extrabold text-primary-foreground"
            >
              Reintentar subir
            </button>
          </div>
        )}
      </section>

      <section className="appcc-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <Camera className="size-4 shrink-0" />
            INCIDENCIA Y EVIDENCIA FOTOGRÁFICA
          </h2>
          <button
            type="button"
            onClick={onOpenIncidentModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
          >
            <Camera className="size-3.5" />
            {fotoDataUrl || accion.trim() ? "Editar incidencia" : "Abrir cámara"}
          </button>
        </div>

        {outOfRange.length > 0 && (
          <div role="alert" className="appcc-alert space-y-1">
            <p className="flex items-center gap-1.5">
              <ShieldAlert className="size-4 shrink-0" />
              Hay temperatura fuera de rango. Foto y medida correctiva obligatorias.
            </p>
            <p className="text-xs font-normal opacity-90">
              {outOfRange.map((item) => `${item.camera.name} (${item.value}°C)`).join(" · ")}
            </p>
          </div>
        )}

        {fotoDataUrl ? (
          <div className="overflow-hidden rounded-xl border border-border bg-muted/40 p-2">
            <img
              src={fotoDataUrl}
              alt="Foto de incidencia APPCC"
              className="max-h-44 w-full rounded-lg object-cover"
            />
            <p className="mt-1.5 truncate text-xs text-muted-foreground">
              Adjunta: {fotoNombre || "Foto capturada"}
            </p>
          </div>
        ) : (
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Sin foto adjunta hoy. Usa el botón central de cámara o “Abrir cámara” si detectas cualquier anomalía.
          </p>
        )}

        {accion.trim() && (
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
            <span className="font-bold text-foreground">Acción registrada: </span>
            <span className="text-muted-foreground">{accion}</span>
          </div>
        )}
      </section>

      <section className="appcc-card space-y-3">
        <div>
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Turno a cerrar y firmar
          </span>
          <div className="grid grid-cols-3 gap-2">
            {shifts.map((shift) => {
              const active = selectedShift === shift;
              return (
                <button
                  key={shift}
                  type="button"
                  onClick={() => onShiftChange(shift)}
                  className={`rounded-lg py-2 text-xs font-extrabold transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground hover:bg-accent"
                  }`}
                >
                  {SHIFT_LABELS[shift].toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-bold text-muted-foreground">
            ¿Quién firma el turno de {SHIFT_LABELS[selectedShift]}?
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { role: "jefe" as const, name: headChefName, label: headSignerLabel, sub: "Jefe Cocina" },
                { role: "segundo" as const, name: sousChefName, label: sousSignerLabel, sub: "Segundo" },
              ] as const
            ).map((chef) => {
              const selected = quien === chef.label || quien === chef.name;
              const isScheduled = scheduledShiftChef === chef.role;
              return (
                <button
                  key={chef.role}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onQuienChange(chef.label)}
                  className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                  }`}
                >
                  <span className="block truncate text-xs font-extrabold">{chef.name}</span>
                  <span className="block text-[11px] opacity-85">
                    {chef.sub}
                    {isScheduled ? " · En turno" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <input
            id="quien"
            type="text"
            value={quien}
            onChange={(e) => onQuienChange(e.target.value)}
            placeholder={`O escribe otro nombre (ej: ${headChefName})`}
            className="appcc-input"
          />
        </div>

        <button
          type="button"
          onClick={onSave}
          className="appcc-btn-primary flex items-center justify-center gap-2 py-4 text-base shadow-sm"
        >
          <CheckCircle2 className="size-5 shrink-0" />
          CERRAR DÍA / FIRMAR TURNO ({SHIFT_LABELS[selectedShift].toUpperCase()})
        </button>

        <button type="button" onClick={onExport} className="appcc-btn-report flex items-center justify-center gap-2">
          <FileText className="size-4 shrink-0" />
          GENERAR INFORME PARA SANIDAD
        </button>
      </section>

      <section className="appcc-card">
        <h2 className="appcc-section-title flex items-center gap-2">
          <Users className="size-4 shrink-0" />
          FIRMAS COMPARTIDAS DE HOY
        </h2>

        <dl className="divide-y divide-border text-sm">
          {shifts.map((shift) => {
            const record = todayShiftRecords[shift];
            return (
              <div key={shift} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
                <dt className="font-bold text-foreground">{SHIFT_LABELS[shift]}:</dt>
                <dd className={record ? "font-semibold text-status-ok" : "text-muted-foreground"}>
                  {record ? `COMPLETO - ${record.quien} (${record.fecha})` : "Sin empezar"}
                  {isMainAdmin && record?.cuenta && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      Registrado por cuenta: {record.cuenta}
                    </span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>

        <p className="mt-2 text-xs text-muted-foreground">
          Las firmas se comparten entre {headChefName} y {sousChefName} con fecha y hora. No se puede borrar sin que se vea.
        </p>

        {history.length > 0 && (
          <div className="mt-3 border-t border-border pt-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Últimas firmas guardadas ({history.length})
            </p>
            <ul className="space-y-1.5 text-xs">
              {history.slice(-5).reverse().map((entry) => (
                <li key={entry.id} className="rounded-lg bg-muted/60 px-2.5 py-2 text-foreground">
                  <span className="font-bold">{SHIFT_LABELS[entry.turno]}</span> · {entry.quien} ·{" "}
                  <span className="font-mono">{entry.progreso}</span>
                  <span className="block text-muted-foreground">
                    {entry.fecha}
                    {isMainAdmin && entry.cuenta ? ` · Cuenta: ${entry.cuenta}` : ""}
                    {entry.accion ? ` — ${entry.accion}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="appcc-card flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="appcc-section-title m-0 flex items-center gap-2">
              <ClipboardList className="size-4 shrink-0" />
              HISTÓRICO Y AUDITORÍA PARA SANIDAD
            </h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-foreground">
              {history.length} turno{history.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Filtra por fechas, turno, fotos adjuntas, descarga por rango y revisa cámaras reincidentes.
          </p>
          {reincidence30d.length > 0 && (
            <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-[11px] font-extrabold text-destructive">
              <ShieldAlert className="size-3.5 shrink-0" />
              {reincidence30d.length} equipo(s) reincidente(s) en últimos 30 días ({reincidence30d[0]?.equipmentName})
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowAuditHistory(true)}
          className="rounded-lg bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground hover:opacity-95"
        >
          Abrir histórico →
        </button>
      </section>

      {isMainAdmin && onOpenSettings && (
        <section className="appcc-card flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="appcc-section-title m-0 flex items-center gap-2">
              <Settings className="size-4 shrink-0" />
              PERSONALIZAR COCINA
            </h2>
            <p className="text-xs text-muted-foreground">
              Tareas diarias/periódicas, turnos, horarios de bloques y avisos con antelación.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground hover:opacity-95"
          >
            Abrir configuración →
          </button>
        </section>
      )}

      {isMainAdmin && (
        <AppccAdminPanel
          kitchenId={kitchenId}
          currentUserId={currentUserId}
          summary={adminSummary}
          accessLogs={accessLogs}
          schedule={schedule}
          todayShifts={todayShifts}
          sousChefName={sousChefName}
        />
      )}

      <section className="appcc-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <Share2 className="size-4 shrink-0" />
            COCINA COMPARTIDA ({headChefName.toUpperCase()} Y {sousChefName.toUpperCase()})
          </h2>
          <span className="rounded-full bg-status-ok/15 px-2.5 py-0.5 text-[11px] font-bold text-status-ok">
            {syncLabel}
          </span>
        </div>
        {isMainAdmin && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-[11px] font-semibold text-muted-foreground">
                  Código para invitar a {sousChefName}
                </span>
                <span className="font-mono text-lg font-extrabold tracking-widest text-foreground">
                  {inviteCode}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground"
                >
                  <Copy className="size-3.5" />
                  Copiar invitación
                </button>
                {onRotateInviteCode && (
                  confirmRotateInvite ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={rotatingInvite}
                        onClick={async () => {
                          setRotatingInvite(true);
                          try {
                            const nextCode = await onRotateInviteCode();
                            setConfirmRotateInvite(false);
                            toast.success(`Código rotado a ${nextCode}. El anterior ya no sirve.`);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "No se pudo rotar el código.");
                          } finally {
                            setRotatingInvite(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-destructive px-2.5 py-2 text-xs font-extrabold text-destructive-foreground disabled:opacity-60"
                      >
                        {rotatingInvite ? "Rotando..." : "Confirmar"}
                      </button>
                      <button
                        type="button"
                        disabled={rotatingInvite}
                        onClick={() => setConfirmRotateInvite(false)}
                        className="rounded-lg bg-secondary px-2 py-2 text-xs font-bold text-secondary-foreground"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRotateInvite(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-2 text-xs font-bold text-foreground hover:bg-accent"
                    >
                      <RefreshCw className="size-3.5" />
                      Rotar código
                    </button>
                  )
                )}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Si alguien deja el equipo o compartiste el enlace por error, rota el código para invalidar el anterior.
            </p>
          </div>
        )}
        <div className="space-y-2 pt-1 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate">Sesión activa: {userIdentity}</span>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/reset-password"
                className="inline-flex items-center gap-1 font-bold text-foreground hover:underline"
              >
                <KeyRound className="size-3.5" />
                Cambiar clave
              </Link>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 font-bold text-foreground hover:underline"
              >
                <LogOut className="size-3.5" />
                Cerrar sesión
              </button>
            </div>
          </div>
          {sessions !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="size-3.5 shrink-0 text-primary" />
                {sessions.length === 1
                  ? "1 sesión activa en este usuario"
                  : `${sessions.length} sesiones activas en este usuario`}
              </span>
              {sessions.length > 1 && (
                <button
                  type="button"
                  disabled={revokingOthers}
                  onClick={async () => {
                    setRevokingOthers(true);
                    try {
                      const revoked = await revokeOtherSessions();
                      setSessions((prev) => (prev ? prev.filter((s) => s.isCurrent) : prev));
                      toast.success(
                        revoked === 1
                          ? "Se cerró 1 sesión en otro dispositivo."
                          : `Se cerraron ${revoked} sesiones en otros dispositivos.`,
                      );
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "No se pudieron cerrar las otras sesiones.");
                    } finally {
                      setRevokingOthers(false);
                    }
                  }}
                  className="font-bold text-destructive hover:underline disabled:opacity-60"
                >
                  {revokingOthers ? "Cerrando..." : `Cerrar otras (${sessions.length - 1})`}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="appcc-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <Smartphone className="size-4 shrink-0" />
            APP EN MÓVIL Y NOTIFICACIONES (PWA)
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              pwaAlerts.isInstalled
                ? "bg-status-ok-bg text-status-ok"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {pwaAlerts.isInstalled ? "Instalada ✓" : "Modo navegador"}
          </span>
        </div>

        {!pwaAlerts.isInstalled && (
          <div className="rounded-xl border border-border bg-muted/35 p-3 text-xs">
            {pwaAlerts.canInstall ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Instala la app en la pantalla principal para usarla a pantalla completa y con avisos.
                </span>
                <button
                  type="button"
                  onClick={() => void pwaAlerts.promptInstallPwa()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                >
                  <Download className="size-3.5" />
                  Instalar app
                </button>
              </div>
            ) : pwaAlerts.isIos ? (
              <p className="text-muted-foreground">
                <strong className="text-foreground">En iPhone / iPad (Safari):</strong> pulsa{" "}
                <strong className="text-foreground">Compartir</strong> y elige{" "}
                <strong className="text-foreground">“Añadir a pantalla de inicio”</strong> para tener icono propio y activar notificaciones.
              </p>
            ) : (
              <p className="text-muted-foreground">
                Abre el menú de tu navegador y pulsa{" "}
                <strong className="text-foreground">“Instalar aplicación”</strong> o{" "}
                <strong className="text-foreground">“Añadir a pantalla de inicio”</strong>.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 px-3 py-2.5 text-xs">
          <div>
            <span className="block font-bold text-foreground">Avisos del móvil</span>
            <span className="text-[11px] text-muted-foreground">
              {pwaAlerts.permission === "granted"
                ? !pwaAlerts.prefs.enabled
                  ? "Pausados en este dispositivo"
                  : pwaAlerts.pushSubscribed
                    ? pwaAlerts.prefs.criticalOnly
                      ? "Push activo · Solo críticas ✓"
                      : "Activos + Push en segundo plano listo ✓"
                    : "Permiso concedido ✓"
                : pwaAlerts.permission === "denied"
                  ? "Bloqueados en el navegador (permite notificaciones en ajustes del sitio)"
                  : pwaAlerts.permission === "unsupported"
                    ? "Navegador sin soporte de notificaciones nativas"
                    : "Pulsa activar para recibir avisos en la barra del teléfono"}
            </span>
          </div>
          {pwaAlerts.permission === "granted" ? (
            <button
              type="button"
              onClick={() => pwaAlerts.updatePrefs({ enabled: !pwaAlerts.prefs.enabled })}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                pwaAlerts.prefs.enabled
                  ? "border border-border bg-card text-foreground hover:bg-muted"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {pwaAlerts.prefs.enabled ? "Pausar" : "Reanudar"}
            </button>
          ) : (
            pwaAlerts.permission !== "unsupported" && (
              <button
                type="button"
                onClick={() => void pwaAlerts.enableSystemNotifications()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
              >
                <BellRing className="size-3.5" />
                Activar avisos
              </button>
            )
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => pwaAlerts.updatePrefs({ soundEnabled: !pwaAlerts.prefs.soundEnabled })}
            className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-extrabold transition-colors ${
              pwaAlerts.prefs.soundEnabled
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-secondary text-muted-foreground"
            }`}
          >
            {pwaAlerts.prefs.soundEnabled ? (
              <Volume2 className="size-3.5 shrink-0" />
            ) : (
              <VolumeX className="size-3.5 shrink-0" />
            )}
            {pwaAlerts.prefs.soundEnabled ? "Sonido ON" : "Silenciado"}
          </button>

          <button
            type="button"
            onClick={() =>
              pwaAlerts.updatePrefs({ vibrateEnabled: !pwaAlerts.prefs.vibrateEnabled })
            }
            className={`rounded-lg border px-2 py-2 text-[11px] font-extrabold transition-colors ${
              pwaAlerts.prefs.vibrateEnabled
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-secondary text-muted-foreground"
            }`}
          >
            {pwaAlerts.prefs.vibrateEnabled ? "Vibración ON" : "Sin vibración"}
          </button>

          <button
            type="button"
            onClick={() => pwaAlerts.updatePrefs({ criticalOnly: !pwaAlerts.prefs.criticalOnly })}
            className={`rounded-lg border px-2 py-2 text-[11px] font-extrabold transition-colors ${
              pwaAlerts.prefs.criticalOnly
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-border bg-secondary text-secondary-foreground"
            }`}
          >
            {pwaAlerts.prefs.criticalOnly ? "Solo críticas" : "Todas"}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void pwaAlerts.sendTestNotification("warning")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
          >
            <Volume2 className="size-3.5" />
            Probar sonido y aviso
          </button>
          <span className="text-[11px] text-muted-foreground">
            {pwaAlerts.permission === "granted" && !pwaAlerts.prefs.enabled
              ? "Notificaciones del móvil en pausa hasta que las reanudes."
              : pwaAlerts.pushSubscribed
                ? "Web Push HTTPS activo en segundo plano ✓"
                : "Activa los avisos para recibir notificaciones Push con la app cerrada."}
          </span>
        </div>
      </section>
    </div>
  );
}
