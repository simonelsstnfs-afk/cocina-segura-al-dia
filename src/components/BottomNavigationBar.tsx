import { Camera, Clock, LayoutGrid, Settings, Users } from "lucide-react";
import type { NavTabId } from "@/lib/timeline-blocks";

interface BottomNavigationBarProps {
  activeNav: NavTabId;
  outOfRangeCount: number;
  hasIncidentPhoto: boolean;
  onSelectNav: (nav: NavTabId) => void;
  onOpenIncidentModal: () => void;
}

export function BottomNavigationBar({
  activeNav,
  outOfRangeCount,
  hasIncidentPhoto,
  onSelectNav,
  onOpenIncidentModal,
}: BottomNavigationBarProps) {
  const navBtnClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 text-[11px] font-bold transition-colors ${
      active ? "text-primary" : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <nav
      aria-label="Navegación principal APPCC"
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-[28px] border-t border-border/70 bg-card/98 shadow-[0_-10px_30px_-8px_rgba(15,23,42,0.08)] backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5 items-center px-3 pb-2.5 pt-2">
        <button
          type="button"
          aria-current={activeNav === "timeline" ? "page" : undefined}
          onClick={() => onSelectNav("timeline")}
          className={navBtnClass(activeNav === "timeline")}
        >
          <Clock className={`size-5 ${activeNav === "timeline" ? "stroke-[2.5]" : ""}`} />
          <span>Mi Turno</span>
        </button>

        <button
          type="button"
          aria-current={activeNav === "zones" ? "page" : undefined}
          onClick={() => onSelectNav("zones")}
          className={navBtnClass(activeNav === "zones")}
        >
          <LayoutGrid className={`size-5 ${activeNav === "zones" ? "stroke-[2.5]" : ""}`} />
          <span>Zonas</span>
        </button>

        <div className="flex items-center justify-center">
          <button
            type="button"
            aria-label="Registrar incidencia con foto"
            onClick={onOpenIncidentModal}
            className={`relative -mt-8 flex size-[58px] items-center justify-center rounded-full text-white ring-4 ring-card transition-transform active:scale-95 ${
              outOfRangeCount > 0
                ? "bg-destructive shadow-[0_12px_24px_-4px_rgba(220,38,38,0.45)]"
                : "bg-[#1E293B] shadow-[0_12px_24px_-4px_rgba(30,41,59,0.42)]"
            }`}
          >
            <Camera className="size-6" />
            {outOfRangeCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-warning px-1 py-0.5 text-[10px] font-extrabold text-warning-foreground shadow-xs">
                {outOfRangeCount}
              </span>
            ) : (
              hasIncidentPhoto && (
                <span
                  aria-label="Foto de incidencia adjunta"
                  className="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-card bg-primary"
                />
              )
            )}
          </button>
        </div>

        <button
          type="button"
          aria-current={activeNav === "team" ? "page" : undefined}
          onClick={() => onSelectNav("team")}
          className={navBtnClass(activeNav === "team")}
        >
          <Users className={`size-5 ${activeNav === "team" ? "stroke-[2.5]" : ""}`} />
          <span>Equipo</span>
        </button>

        <button
          type="button"
          aria-current={activeNav === "control" ? "page" : undefined}
          onClick={() => onSelectNav("control")}
          className={navBtnClass(activeNav === "control")}
        >
          <span className="relative">
            <Settings className={`size-5 ${activeNav === "control" ? "stroke-[2.5]" : ""}`} />
            {outOfRangeCount > 0 && (
              <span
                aria-label="Incidencia de temperatura pendiente"
                className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-destructive"
              />
            )}
          </span>
          <span>Control</span>
        </button>
      </div>
    </nav>
  );
}
