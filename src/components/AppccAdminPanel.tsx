import {
  ClipboardList,
  Copy,
  Eye,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { AdminPendingWorkSummary, ShiftId } from "@/lib/appcc-data";
import { getChefDisplayName, type ChefRole, type KitchenSchedule } from "@/lib/kitchen-schedule";
import {
  adminCreateKitchenMember,
  adminResetMemberPassword,
  fetchKitchenMembers,
  type KitchenAccessLog,
  type KitchenMember,
} from "@/lib/kitchen-sync";

interface AppccAdminPanelProps {
  kitchenId: string;
  currentUserId: string;
  summary: AdminPendingWorkSummary;
  accessLogs: KitchenAccessLog[];
  schedule: KitchenSchedule;
  todayShifts: Record<ShiftId, ChefRole>;
  sousChefName: string;
}

function formatAccessDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AppccAdminPanel({
  kitchenId,
  currentUserId,
  summary,
  accessLogs,
  schedule,
  todayShifts,
  sousChefName,
}: AppccAdminPanelProps) {
  const [members, setMembers] = useState<KitchenMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [issuedCredential, setIssuedCredential] = useState<{
    fullName: string;
    email: string;
    password: string;
  } | null>(null);

  const loadMembers = useCallback(async () => {
    setLoadingMembers(true);
    try {
      const list = await fetchKitchenMembers(kitchenId);
      setMembers(list);
    } catch {
      // Keep quiet on transient offline errors
    } finally {
      setLoadingMembers(false);
    }
  }, [kitchenId]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim();
    if (!cleanName || !cleanEmail) {
      toast.error("Indica el nombre y correo del compañero.");
      return;
    }
    if (newPassword.length > 0 && newPassword.length < 10) {
      toast.error("La contraseña manual debe tener al menos 10 caracteres.");
      return;
    }
    setBusyAction("create");
    try {
      const res = await adminCreateKitchenMember(kitchenId, {
        fullName: cleanName,
        email: cleanEmail,
        ...(newPassword.length > 0 ? { password: newPassword } : {}),
      });
      setIssuedCredential({
        fullName: res.member.fullName,
        email: res.member.email,
        password: res.temporaryPassword,
      });
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setShowCreateForm(false);
      await loadMembers();
      toast.success("Cuenta creada ✓ Copia los datos de acceso para pasárselos.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear la cuenta.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetPassword = async (member: KitchenMember) => {
    setBusyAction(member.id);
    try {
      const res = await adminResetMemberPassword(kitchenId, member.id);
      setIssuedCredential({
        fullName: member.fullName || member.email,
        email: member.email,
        password: res.temporaryPassword,
      });
      await loadMembers();
      toast.success(`Nueva contraseña temporal generada para ${member.fullName || member.email}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo restablecer la contraseña.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCredential) return;
    const text = [
      `Acceso APPCC Cocina Segura`,
      `Enlace: ${window.location.origin}/auth`,
      `Correo: ${issuedCredential.email}`,
      `Contraseña temporal: ${issuedCredential.password}`,
      `(Al entrar te pedirá elegir tu contraseña definitiva)`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Acceso copiado al portapapeles ✓");
    } catch {
      toast.info(`Correo: ${issuedCredential.email} · Clave: ${issuedCredential.password}`);
    }
  };

  return (
    <div className="space-y-3">
      <section aria-label="Gestión de accesos y contraseñas" className="appcc-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <KeyRound className="size-4 shrink-0" />
            GESTIÓN DE ACCESOS Y CONTRASEÑAS
          </h2>
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-extrabold text-primary-foreground"
          >
            <UserPlus className="size-3.5" />
            {showCreateForm ? "Cerrar" : "Crear acceso"}
          </button>
        </div>

        <p className="text-xs text-muted-foreground">
          Como Jefe de Cocina (Admin), puedes dar de alta cuentas o generar contraseñas temporales de un solo uso para tu equipo.
        </p>

        {issuedCredential && (
          <div className="space-y-2 rounded-xl border-2 border-primary/40 bg-primary/5 p-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-extrabold text-foreground">
                  Acceso listo para {issuedCredential.fullName}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Correo: <strong className="text-foreground">{issuedCredential.email}</strong>
                </p>
                <p className="text-muted-foreground">
                  Contraseña temporal:{" "}
                  <strong className="font-mono text-sm tracking-wider text-primary">
                    {issuedCredential.password}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyCredentials()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-extrabold text-primary-foreground"
              >
                <Copy className="size-3" />
                Copiar
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Guárdala o envíasela por WhatsApp ahora: por seguridad no volverá a mostrarse. Al iniciar sesión podrá elegir su propia contraseña.
            </p>
          </div>
        )}

        {showCreateForm && (
          <form onSubmit={handleCreateMember} className="space-y-2 rounded-xl border border-border bg-muted/35 p-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`Nombre (ej: ${sousChefName})`}
              className="appcc-input"
            />
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Correo electrónico del compañero"
              className="appcc-input"
            />
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Contraseña inicial (opcional, mín. 10 caracteres; vacío = automática)"
              className="appcc-input"
            />
            <button
              type="submit"
              disabled={busyAction !== null}
              className="appcc-btn-primary"
            >
              {busyAction === "create" ? "CREANDO CUENTA..." : "CREAR CUENTA Y GENERAR CLAVE"}
            </button>
          </form>
        )}

        {loadingMembers ? (
          <p className="text-xs text-muted-foreground">Cargando cuentas…</p>
        ) : members.length === 0 ? (
          <p className="text-xs text-muted-foreground">Sin cuentas listadas (modo offline).</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {members.map((member) => {
              const isSelf = member.id === currentUserId;
              return (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-foreground">
                      {member.fullName || member.email}{" "}
                      <span className="font-normal text-muted-foreground">
                        · {member.role === "admin" ? "Admin" : "Segundo"}
                        {member.mustChangePassword ? " · Clave temporal" : ""}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">{member.email}</p>
                  </div>
                  {!isSelf && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleResetPassword(member)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-secondary px-2.5 py-1.5 text-[11px] font-extrabold text-secondary-foreground hover:bg-accent"
                    >
                      <RefreshCw
                        className={`size-3 ${busyAction === member.id ? "animate-spin" : ""}`}
                      />
                      Nueva clave
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Entradas y salidas del segundo" className="appcc-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <Eye className="size-4 shrink-0" />
            ENTRADAS Y SALIDAS DE {sousChefName.toUpperCase()}
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
            <ShieldCheck className="size-3" />
            Solo administrador
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Solo tú ves cuándo entra o sale {sousChefName}. Él no ve tus entradas ni tus salidas.
        </p>
        {accessLogs.length === 0 ? (
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Todavía no hay entradas registradas de {sousChefName}.
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {accessLogs.slice(0, 10).map((log) => {
              const isEntry = log.eventType === "entrada";
              return (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 px-2.5 py-2"
                >
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    {isEntry ? (
                      <LogIn className="size-3.5 shrink-0 text-status-ok" />
                    ) : (
                      <LogOut className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className={isEntry ? "font-extrabold text-status-ok" : "font-bold text-muted-foreground"}>
                      {isEntry ? "Entrada" : "Salida"}
                    </span>
                    <span className="truncate">· {log.userLabel}</span>
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {formatAccessDateTime(log.createdAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Resumen privado de tareas pendientes" className="appcc-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="appcc-section-title m-0 flex items-center gap-2">
            <ClipboardList className="size-4 shrink-0" />
            TAREAS PENDIENTES DE AMBOS — SOLO ADMINISTRADOR
          </h2>
        </div>
        <div className="divide-y divide-border text-xs">
          {summary.shifts.map((item) => {
            const assignedName = getChefDisplayName(schedule, todayShifts[item.shift]);
            const done = item.pending.length === 0;
            return (
              <div key={item.shift} className="space-y-1 py-2.5 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-foreground">
                    {item.label}{" "}
                    <span className="text-xs font-normal text-muted-foreground">· {assignedName}</span>
                  </span>
                  <span className={done ? "appcc-badge appcc-badge-ok" : "appcc-badge appcc-badge-bad"}>
                    {done ? "COMPLETO ✓" : `${item.pending.length} PENDIENTE(S)`}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  {item.signedBy
                    ? `Firmado por ${item.signedBy}${item.signedAccount ? ` · Cuenta: ${item.signedAccount}` : ""}`
                    : "Turno todavía sin firmar"}
                </p>
                {!done && (
                  <p className="text-foreground/85">
                    Falta: {item.pending.slice(0, 3).join(" · ")}
                    {item.pending.length > 3 ? ` (+${item.pending.length - 3} más)` : ""}
                  </p>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="font-bold text-foreground">Calidad y aperturas (bufets, bar piscina y personal)</span>
            <span className={summary.qualityPendingCount === 0 ? "font-bold text-status-ok" : "font-semibold text-foreground"}>
              {summary.qualityCompleted}/{summary.qualityTotal} ·{" "}
              {summary.qualityPendingCount === 0 ? "Completo ✓" : `${summary.qualityPendingCount} pendiente(s)`}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="font-bold text-foreground">Personal y EPIs</span>
            <span className={summary.personalPending.length === 0 ? "font-bold text-status-ok" : "font-semibold text-foreground"}>
              {summary.personalPending.length === 0
                ? "Completo ✓"
                : `${summary.personalPending.length} pendiente(s)`}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="font-bold text-foreground">Cadencias periódicas (7/15/30d)</span>
            <span
              className={
                summary.periodicOverdueCount > 0
                  ? "font-bold text-status-bad"
                  : summary.periodicDueCount > 0
                    ? "font-bold text-warning-foreground"
                    : "font-bold text-status-ok"
              }
            >
              {summary.periodicOverdueCount === 0 && summary.periodicDueCount === 0
                ? "Al día ✓"
                : `${summary.periodicOverdueCount} vencida(s) · ${summary.periodicDueCount} hoy`}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 last:pb-0">
            <span className="font-bold text-foreground">Pedidos de cocina hoy</span>
            <span className={summary.ordersPendingCount === 0 ? "font-bold text-status-ok" : "font-semibold text-foreground"}>
              {summary.ordersTotal === 0
                ? "Sin pedidos hoy"
                : `${summary.ordersCompleted}/${summary.ordersTotal} · ${summary.ordersPendingCount === 0 ? "Completo ✓" : `${summary.ordersPendingCount} pendiente(s)`}`}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
