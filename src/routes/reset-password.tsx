import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { changeOwnPassword, fetchCurrentUser } from "@/lib/auth-client";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  beforeLoad: async () => {
    const { user } = await fetchCurrentUser();
    if (!user) {
      throw redirect({ to: "/auth" });
    }
    return { user };
  },
  head: () => ({
    meta: [
      { title: "Cambiar contraseña — APPCC Cocina" },
      {
        name: "description",
        content: "Define tu nueva contraseña personal para acceder al control APPCC de cocina.",
      },
      { property: "og:title", content: "Cambiar contraseña — APPCC Cocina" },
      {
        property: "og:description",
        content: "Define tu nueva contraseña personal para acceder al control APPCC de cocina.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      await changeOwnPassword(password);
      toast.success("Contraseña actualizada ✓");
      void navigate({ to: "/", replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar la contraseña.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-3 py-8 sm:px-5">
      <div className="mx-auto max-w-md space-y-4">
        <section className="appcc-card space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="size-5 text-primary shrink-0" />
            <h1 className="appcc-section-title m-0">CAMBIAR CONTRASEÑA</h1>
          </div>

          {user.mustChangePassword && (
            <p className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-semibold text-foreground">
              Has entrado con una contraseña temporal. Elige tu contraseña definitiva para continuar.
            </p>
          )}

          <p className="text-xs text-muted-foreground">Cuenta: {user.email}</p>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nueva contraseña (mínimo 6 caracteres)"
              className="appcc-input"
            />
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la nueva contraseña"
              className="appcc-input"
            />
            <button type="submit" disabled={busy} className="appcc-btn-primary">
              {busy ? "GUARDANDO..." : "GUARDAR NUEVA CONTRASEÑA"}
            </button>
          </form>

          {!user.mustChangePassword && (
            <div className="text-center">
              <Link to="/" className="text-xs font-semibold text-muted-foreground underline">
                Volver a la cocina
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
