import { ChefHat, KeyRound, LogOut, PlusCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

interface KitchenSetupCardProps {
  userEmail: string;
  initialCode: string;
  hasLocalData: boolean;
  onCreateKitchen: (kitchenName: string) => Promise<void>;
  onJoinKitchen: (code: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function KitchenSetupCard({
  userEmail,
  initialCode,
  hasLocalData,
  onCreateKitchen,
  onJoinKitchen,
  onSignOut,
}: KitchenSetupCardProps) {
  const [kitchenName, setKitchenName] = useState("Cocina Principal");
  const [inviteCode, setInviteCode] = useState(initialCode);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("create");
    try {
      await onCreateKitchen(kitchenName.trim() || "Cocina Principal");
      toast.success("Cocina compartida creada. Ya puedes compartir el código con tu equipo.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear la cocina.");
    } finally {
      setBusy(null);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    const clean = inviteCode.trim().toUpperCase();
    if (clean.length < 4) {
      toast.error("Escribe el código de invitación que te pasó el jefe de cocina.");
      return;
    }
    setBusy("join");
    try {
      await onJoinKitchen(clean);
      toast.success("Conectado a la cocina compartida.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Código no válido. Revísalo e inténtalo de nuevo.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-background px-3 py-6 sm:px-5">
      <div className="mx-auto max-w-md space-y-4">
        <header className="rounded-2xl bg-primary px-4 py-5 text-center text-primary-foreground shadow-sm">
          <ChefHat className="mx-auto mb-2 size-8" />
          <h1 className="text-lg font-extrabold tracking-tight">COCINA COMPARTIDA APPCC</h1>
          <p className="mt-1 text-xs opacity-90">Sesión iniciada: {userEmail}</p>
        </header>

        <section className="appcc-card space-y-3">
          <h2 className="appcc-section-title flex items-center gap-2">
            <KeyRound className="size-4 shrink-0" />
            ¿TIENES UN CÓDIGO DE INVITACIÓN?
          </h2>
          <p className="text-xs text-muted-foreground">
            Si el jefe de cocina ya creó la cocina, pega aquí el código para acceder y firmar el mismo control en tiempo real.
          </p>
          <form onSubmit={handleJoin} className="space-y-2.5">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="Código de invitación (ej: K7M4-P9X2-Q8)"
              autoCapitalize="characters"
              className="appcc-input font-mono text-center text-base font-bold tracking-widest uppercase"
            />
            <button type="submit" disabled={busy !== null} className="appcc-btn-primary">
              {busy === "join" ? "CONECTANDO..." : "UNIRME A LA COCINA"}
            </button>
          </form>
        </section>

        <section className="appcc-card space-y-3">
          <h2 className="appcc-section-title flex items-center gap-2">
            <PlusCircle className="size-4 shrink-0" />
            PRIMERA VEZ — CREAR COCINA COMPARTIDA
          </h2>
          <p className="text-xs text-muted-foreground">
            {hasLocalData
              ? "Tus registros guardados en este dispositivo se subirán automáticamente al crear la cocina."
              : "Crea la cocina una sola vez como administrador y obtendrás un código para invitar o dar de alta a tu equipo."}
          </p>
          <form onSubmit={handleCreate} className="space-y-2.5">
            <input
              type="text"
              value={kitchenName}
              onChange={(e) => setKitchenName(e.target.value)}
              placeholder="Nombre de la cocina (ej: Cocina Hotel)"
              className="appcc-input"
            />
            <button type="submit" disabled={busy !== null} className="appcc-btn-report">
              {busy === "create" ? "CREANDO..." : "CREAR COCINA COMPARTIDA"}
            </button>
          </form>
        </section>

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card py-2.5 text-xs font-bold text-muted-foreground hover:bg-accent"
        >
          <LogOut className="size-4" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
