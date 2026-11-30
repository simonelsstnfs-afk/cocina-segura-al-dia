import {
  ArrowLeft,
  BellPlus,
  Clock,
  Layers,
  RotateCcw,
  Settings,
  UtensilsCrossed,
} from "lucide-react";
import { useMemo, useState } from "react";
import { CAMARAS, CHECKLIST_GROUPS } from "@/lib/appcc-data";
import {
  createDefaultKitchenConfig,
  resolveCameras,
  resolveChecklistGroups,
  type KitchenConfig,
} from "@/lib/kitchen-config";
import { resolveTimelineBlocks } from "@/lib/timeline-blocks";
import { AlertsConfigTab } from "./customization/AlertsConfigTab";
import { HotelAndCamerasTab } from "./customization/HotelAndCamerasTab";
import { SchedulesConfigTab } from "./customization/SchedulesConfigTab";
import { TasksAndBlocksTab } from "./customization/TasksAndBlocksTab";

interface KitchenCustomizationViewProps {
  config: KitchenConfig;
  season: "verano" | "invierno";
  syncState?: "ok" | "saving" | "error";
  hasPendingOfflineChanges?: boolean;
  onRetrySync?: () => void;
  onChange: (next: KitchenConfig) => void;
  onSeasonChange: (season: "verano" | "invierno") => void;
  onBack: () => void | Promise<void>;
}

type CustomTabId = "tareas" | "avisos" | "horarios" | "hotel";

export function KitchenCustomizationView({
  config,
  season,
  syncState = "ok",
  hasPendingOfflineChanges = false,
  onRetrySync,
  onChange,
  onSeasonChange,
  onBack,
}: KitchenCustomizationViewProps) {
  const [activeTab, setActiveTab] = useState<CustomTabId>("tareas");
  const [confirmReset, setConfirmReset] = useState(false);
  const [closing, setClosing] = useState(false);

  const handleClose = async () => {
    if (closing) return;
    setClosing(true);
    try {
      await onBack();
    } finally {
      setClosing(false);
    }
  };

  const resolvedGroups = useMemo(
    () => resolveChecklistGroups(CHECKLIST_GROUPS, config),
    [config],
  );
  const resolvedBlocks = useMemo(
    () => resolveTimelineBlocks(config, resolvedGroups),
    [config, resolvedGroups],
  );
  const resolvedCameras = useMemo(
    () => resolveCameras(CAMARAS, config),
    [config],
  );

  const enabledAlertsCount = config.customAlertRules.filter((r) => r.enabled).length;

  const handleResetAll = () => {
    onChange(createDefaultKitchenConfig());
    setConfirmReset(false);
  };

  return (
    <div className="space-y-3">
      {/* Cabecera limpia y mobile-first */}
      <section className="appcc-card space-y-3 rounded-[26px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={closing}
              onClick={() => void handleClose()}
              className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground hover:opacity-95 disabled:opacity-60"
            >
              <ArrowLeft className="size-3.5" />
              {closing ? "Guardando…" : "Guardar y volver"}
            </button>
            <div>
              <h1 className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-foreground">
                <Settings className="size-4 shrink-0 text-primary" />
                Personalizar cocina
              </h1>
              <p className="text-[11px] text-muted-foreground">
                {syncState === "saving"
                  ? "Guardando cambios en la nube…"
                  : syncState === "error" || hasPendingOfflineChanges
                    ? "Pendiente de sincronizar (guardado en este dispositivo)"
                    : "Cambios guardados en servidor ✓"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(syncState === "error" || hasPendingOfflineChanges) && onRetrySync && (
              <button
                type="button"
                onClick={onRetrySync}
                className="rounded-xl bg-destructive/15 px-2.5 py-1.5 text-[11px] font-extrabold text-destructive"
              >
                Reintentar
              </button>
            )}
            {confirmReset ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetAll}
                className="rounded-xl bg-destructive px-2.5 py-1.5 text-[11px] font-extrabold text-destructive-foreground"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-xl bg-secondary px-2 py-1.5 text-[11px] font-bold text-secondary-foreground"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="size-3" />
              Restaurar
            </button>
          )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Secciones de personalización"
          className="grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1"
        >
          {(
            [
              { id: "tareas", label: "Tareas", icon: <Layers className="size-3.5" /> },
              {
                id: "avisos",
                label: enabledAlertsCount > 0 ? `Avisos (${enabledAlertsCount})` : "Avisos",
                icon: <BellPlus className="size-3.5" />,
              },
              { id: "horarios", label: "Horarios", icon: <Clock className="size-3.5" /> },
              { id: "hotel", label: "Hotel", icon: <UtensilsCrossed className="size-3.5" /> },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-extrabold transition-colors ${
                  active
                    ? "bg-card text-primary shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {activeTab === "tareas" && (
        <TasksAndBlocksTab
          config={config}
          resolvedGroups={resolvedGroups}
          resolvedBlocks={resolvedBlocks}
          season={season}
          onChange={onChange}
        />
      )}

      {activeTab === "avisos" && (
        <AlertsConfigTab
          config={config}
          resolvedGroups={resolvedGroups}
          season={season}
          onChange={onChange}
        />
      )}

      {activeTab === "horarios" && (
        <SchedulesConfigTab
          config={config}
          season={season}
          onChange={onChange}
          onSeasonChange={onSeasonChange}
        />
      )}

      {activeTab === "hotel" && (
        <HotelAndCamerasTab
          config={config}
          resolvedCameras={resolvedCameras}
          onChange={onChange}
        />
      )}
    </div>
  );
}
