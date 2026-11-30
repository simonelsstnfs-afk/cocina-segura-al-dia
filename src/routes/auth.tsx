import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChefHat, KeyRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { fetchCurrentUser, signInWithPassword, signUpWithPassword } from "@/lib/auth-client";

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
  const [busy, setBusy] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);

  useEffect(() => {
    if (codigo) window.sessionStorage.setItem(PENDING_INVITE_KEY, codigo);
  }, [codigo]);

  const { data: user } = useQuery({
    queryKey: ["auth-session-user"],
    queryFn: async () => (await fetchCurrentUser()).user,
    staleTime: 0,
  });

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
    if (password.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setBusy(true);
    try {
      const authenticated =
        mode === "signup"
          ? await signUpWithPassword(cleanEmail, password, fullName.trim())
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

        {codigo && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-center text-xs font-semibold text-foreground">
            Invitación detectada · Código <span className="font-mono font-extrabold">{codigo}</span> listo al entrar.
          </div>
        )}

        <section className="appcc-card space-y-3">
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

          <form onSubmit={handleEmailSubmit} className="space-y-2.5">
            {mode === "signup" && (
              <input
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Tu nombre completo (ej: Norman Elie)"
                className="appcc-input"
              />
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
              placeholder="Contraseña (mínimo 6 caracteres)"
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
                <div className="rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-left text-xs text-muted-foreground">
                  <p className="flex items-center gap-1.5 font-bold text-foreground">
                    <KeyRound className="size-3.5 shrink-0 text-primary" />
                    Recuperación por Jefe de Cocina (Admin)
                  </p>
                  <p className="mt-1">
                    Pide al Jefe de Cocina que genere una nueva clave temporal desde{" "}
                    <strong className="text-foreground">Control → Gestión de accesos</strong>.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
