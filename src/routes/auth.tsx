import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChefHat, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  fetchAuthConfig,
  fetchCurrentUser,
  recoverAccountWithCode,
  signInWithPassword,
  signUpWithPassword,
} from "@/lib/auth-client";

const PENDING_INVITE_KEY = "appcc_pending_invite";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { codigo?: string } => {
    const raw = typeof search["codigo"] === "string" ? search["codigo"].trim().toUpperCase() : "";
    return raw ? { codigo: raw } : {};
  },
  head: () => ({
    meta: [
      { title: "Acceso Jefes de Cocina — APPCC" },
      {
        name: "description",
        content: "Inicia sesión para gestionar el control diario APPCC, temperaturas y turnos de cocina.",
      },
      { property: "og:title", content: "Acceso Jefes de Cocina — APPCC" },
      {
        property: "og:description",
        content: "Inicia sesión para gestionar el control diario APPCC, temperaturas y turnos de cocina.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { codigo } = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCodeInput, setInviteCodeInput] = useState(() => codigo ?? "");
  const [showInviteSignup, setShowInviteSignup] = useState(() => Boolean(codigo));
  const [busy, setBusy] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [showRecoveryForm, setShowRecoveryForm] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryPasswordConfirm, setRecoveryPasswordConfirm] = useState("");
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (codigo) {
      window.sessionStorage.setItem(PENDING_INVITE_KEY, codigo);
      setInviteCodeInput(codigo);
      setShowInviteSignup(true);
      return;
    }
    const stored = window.sessionStorage.getItem(PENDING_INVITE_KEY)?.trim().toUpperCase() ?? "";
    if (stored) {
      setInviteCodeInput(stored);
      setShowInviteSignup(true);
    }
  }, [codigo]);

  const { data: user } = useQuery({
    queryKey: ["auth-session-user"],
    queryFn: async () => (await fetchCurrentUser()).user,
    staleTime: 0,
  });

  const { data: authConfig } = useQuery({
    queryKey: ["auth-config"],
    queryFn: fetchAuthConfig,
    staleTime: 60_000,
  });

  const minPasswordLength = authConfig?.minPasswordLength ?? 10;
  const publicSignupEnabled = Boolean(authConfig?.publicSignupEnabled);
  const requiresInviteCode = authConfig?.requiresInviteCode ?? !publicSignupEnabled;
  const canSwitchToSignup =
    publicSignupEnabled || showInviteSignup || Boolean(inviteCodeInput.trim());

  useEffect(() => {
    if (!user) return;
    if (user.mustChangePassword) {
      void navigate({ to: "/reset-password", replace: true });
      return;
    }
    void navigate({ to: "/", replace: true });
  }, [user, navigate]);

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      toast.error("Escribe tu correo electrónico.");
      return;
    }
    if (mode === "signin" && password.length === 0) {
      toast.error("Escribe tu contraseña.");
      return;
    }
    if (mode === "signup") {
      if (password.length < minPasswordLength) {
        toast.error(`La contraseña debe tener al menos ${minPasswordLength} caracteres.`);
        return;
      }
      if (requiresInviteCode && inviteCodeInput.trim().length < 6) {
        toast.error("Introduce el código de invitación válido de tu cocina.");
        return;
      }
    }

    setBusy(true);
    try {
      const authenticated =
        mode === "signup"
          ? await signUpWithPassword(
              cleanEmail,
              password,
              fullName.trim(),
              inviteCodeInput.trim() || undefined,
            )
          : await signInWithPassword(cleanEmail, password);

      if (authenticated.mustChangePassword) {
        void navigate({ to: "/reset-password", replace: true });
      } else {
        void navigate({ to: "/", replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo completar el acceso.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const cleanCode = recoveryCodeInput.trim();
    if (!cleanEmail) {
      toast.error("Escribe tu correo electrónico de Admin arriba o en el formulario.");
      return;
    }
    if (!cleanCode) {
      toast.error("Introduce uno de tus códigos de recuperación de Admin.");
      return;
    }
    if (recoveryPassword.length < minPasswordLength) {
      toast.error(`La nueva contraseña debe tener al menos ${minPasswordLength} caracteres.`);
      return;
    }
    if (recoveryPassword !== recoveryPasswordConfirm) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }
    setRecovering(true);
    try {
      await recoverAccountWithCode({
        email: cleanEmail,
        recoveryCode: cleanCode,
        newPassword: recoveryPassword,
      });
      toast.success("Cuenta recuperada ✓ Sesión iniciada con tu nueva contraseña.");
      await navigate({ to: "/", replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo validar el código de recuperación.");
    } finally {
      setRecovering(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-3 py-6 sm:px-5">
      <div className="mx-auto max-w-md space-y-4">
        <header className="rounded-[26px] border border-border/75 bg-card p-5 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                COCINA SEGURA AL DÍA
              </p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-foreground">
                Acceso APPCC
              </h1>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Control diario compartido y trazable para equipo de cocina
              </p>
            </div>
            <span className="appcc-icon-ring">
              <ChefHat className="size-5" />
            </span>
          </div>
          <p className="mt-3 rounded-xl bg-secondary/70 px-3 py-2 text-[11px] font-medium text-muted-foreground">
            Cada jefe entra con su cuenta personal para registrar y firmar controles válidos ante Sanidad.
          </p>
        </header>

        {inviteCodeInput.trim() && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-center text-xs font-semibold text-foreground">
            Invitación detectada · Código{" "}
            <span className="font-mono font-extrabold">{inviteCodeInput.trim().toUpperCase()}</span> listo al entrar.
          </div>
        )}

        <section className="appcc-card space-y-3">
          {canSwitchToSignup ? (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setShowResetHelp(false);
                }}
                className={`rounded-lg py-2 text-xs font-extrabold ${
                  mode === "signin"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                ENTRAR
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setShowResetHelp(false);
                }}
                className={`rounded-lg py-2 text-xs font-extrabold ${
                  mode === "signup"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                CREAR CUENTA
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
              <span className="text-xs font-extrabold tracking-wide text-foreground">
                INICIAR SESIÓN
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                <ShieldCheck className="size-3" />
                Acceso privado
              </span>
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-2.5">
            {mode === "signup" && (
              <>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Tu nombre completo (ej: Norman Elie)"
                  className="appcc-input"
                />
                {requiresInviteCode && (
                  <input
                    type="text"
                    required
                    value={inviteCodeInput}
                    onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                    placeholder="Código de invitación (ej: K7M4-P9X2-Q8)"
                    autoCapitalize="characters"
                    className="appcc-input font-mono text-sm font-bold tracking-wider uppercase"
                  />
                )}
              </>
            )}
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo electrónico"
              className="appcc-input"
            />
            <input
              type="password"
              required
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === "signup"
                  ? `Contraseña (mínimo ${minPasswordLength} caracteres)`
                  : "Contraseña"
              }
              className="appcc-input"
            />
            <button type="submit" disabled={busy} className="appcc-btn-primary">
              {busy
                ? "CARGANDO..."
                : mode === "signup"
                  ? "CREAR CUENTA Y ENTRAR"
                  : "ENTRAR EN LA COCINA"}
            </button>
          </form>

          {mode === "signin" && (
            <div className="space-y-2 pt-1 text-center">
              <button
                type="button"
                onClick={() => setShowResetHelp((prev) => !prev)}
                className="text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                ¿Olvidaste tu contraseña?
              </button>
              {showResetHelp && (
                <div className="space-y-2.5 rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-left text-xs text-muted-foreground">
                  <div>
                    <p className="flex items-center gap-1.5 font-bold text-foreground">
                      <KeyRound className="size-3.5 shrink-0 text-primary" />
                      Recuperación por Jefe de Cocina (Admin)
                    </p>
                    <p className="mt-1">
                      Pide al Jefe de Cocina que genere una nueva clave temporal desde{" "}
                      <strong className="text-foreground">Control → Gestión de accesos</strong>.
                    </p>
                  </div>
                  <div className="border-t border-border/60 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowRecoveryForm((prev) => !prev)}
                      className="font-bold text-primary underline underline-offset-2"
                    >
                      {showRecoveryForm
                        ? "Ocultar recuperación de Admin"
                        : "Soy Jefe de Cocina (Admin) y tengo un código de recuperación"}
                    </button>
                    {showRecoveryForm && (
                      <form onSubmit={handleRecoverySubmit} className="mt-2.5 space-y-2">
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Correo electrónico de Admin"
                          className="appcc-input py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          required
                          value={recoveryCodeInput}
                          onChange={(e) => setRecoveryCodeInput(e.target.value.toUpperCase())}
                          placeholder="Código de recuperación (ej: ABCD-EFGH-JKLM)"
                          autoCapitalize="characters"
                          className="appcc-input py-1.5 font-mono text-xs font-bold tracking-wider uppercase"
                        />
                        <input
                          type="password"
                          required
                          autoComplete="new-password"
                          value={recoveryPassword}
                          onChange={(e) => setRecoveryPassword(e.target.value)}
                          placeholder={`Nueva contraseña (mínimo ${minPasswordLength} caracteres)`}
                          className="appcc-input py-1.5 text-xs"
                        />
                        <input
                          type="password"
                          required
                          autoComplete="new-password"
                          value={recoveryPasswordConfirm}
                          onChange={(e) => setRecoveryPasswordConfirm(e.target.value)}
                          placeholder="Repite la nueva contraseña"
                          className="appcc-input py-1.5 text-xs"
                        />
                        <button type="submit" disabled={recovering} className="appcc-btn-primary py-2 text-xs">
                          {recovering ? "VERIFICANDO CÓDIGO..." : "RESTABLECER CONTRASEÑA ADMIN"}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {!canSwitchToSignup && (
                <div className="rounded-xl border border-border/70 bg-muted/35 px-3 py-2.5 text-[11px] text-muted-foreground">
                  <p>
                    Acceso privado · Si eres nuevo en cocina, pide tu cuenta o enlace de invitación al Jefe de Cocina.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowInviteSignup(true);
                      setMode("signup");
                      setShowResetHelp(false);
                    }}
                    className="mt-1.5 font-bold text-primary underline underline-offset-2"
                  >
                    Tengo un código de invitación
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
