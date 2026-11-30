import {
  Building2,
  Check,
  ChevronDown,
  Droplet,
  Pencil,
  Plus,
  Thermometer,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CAMARAS } from "@/lib/appcc-data";
import {
  CAMERA_RANGE_PRESETS,
  TIMELINE_BLOCK_IDS,
  createDefaultHotelOps,
  formatBlockTimeWindow,
  formatOilChangeDaysLabel,
  getEffectiveBlockSchedule,
  type ConfigQualityServiceId,
  type CustomCameraDefinition,
  type HotelOperationsConfig,
  type KitchenConfig,
  type ResolvableCameraSpec,
} from "@/lib/kitchen-config";
import { WEEKDAY_CHIPS, buildCompactSlugId, parseCameraBoundInput } from "./shared";

interface HotelAndCamerasTabProps {
  config: KitchenConfig;
  resolvedCameras: ResolvableCameraSpec[];
  onChange: (next: KitchenConfig) => void;
}

type SectionKey = "quality" | "cameras" | "fryers" | "modules";

function AccordionSection({
  title,
  summary,
  icon,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  icon: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[22px] border border-border/80 bg-card shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-foreground">{title}</h2>
            <p className="truncate text-xs text-muted-foreground">{summary}</p>
          </div>
        </div>
        <ChevronDown
          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>
      {isOpen && <div className="border-t border-border/60 px-4 pb-4 pt-3">{children}</div>}
    </section>
  );
}

export function HotelAndCamerasTab({
  config,
  resolvedCameras,
  onChange,
}: HotelAndCamerasTabProps) {
  const [openSection, setOpenSection] = useState<SectionKey | null>(null);
  const toggleSection = (key: SectionKey) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const hotelOps = config.hotelOps ?? createDefaultHotelOps();
  const [newQualityCheckLabel, setNewQualityCheckLabel] = useState("");
  const [editingQualityCheckId, setEditingQualityCheckId] = useState<string | null>(null);
  const [editQualityCheckLabel, setEditQualityCheckLabel] = useState("");

  // Cameras state
  const [showNewCamera, setShowNewCamera] = useState(false);
  const [newCamName, setNewCamName] = useState("");
  const [newCamMin, setNewCamMin] = useState("0");
  const [newCamMax, setNewCamMax] = useState("4");
  const [newCamError, setNewCamError] = useState("");
  const [editingCamId, setEditingCamId] = useState<string | null>(null);
  const [editCamName, setEditCamName] = useState("");
  const [editCamMin, setEditCamMin] = useState("0");
  const [editCamMax, setEditCamMax] = useState("4");
  const [editCamError, setEditCamError] = useState("");

  const updateHotelOps = (patch: Partial<HotelOperationsConfig>) => {
    onChange({
      ...config,
      hotelOps: {
        ...hotelOps,
        ...patch,
      },
    });
  };

  const handleAddQualityCheck = (e: FormEvent) => {
    e.preventDefault();
    const label = newQualityCheckLabel.trim();
    if (!label) return;
    const id = buildCompactSlugId("qcheck:", label);
    updateHotelOps({
      qualityChecks: [
        ...hotelOps.qualityChecks,
        { id, label, enabled: true, isBuiltIn: false },
      ],
    });
    setNewQualityCheckLabel("");
  };

  const hiddenBaseCameras = useMemo(() => {
    const hiddenSet = new Set(config.hiddenCameraIds);
    return CAMARAS.filter((cam) => hiddenSet.has(cam.id)).map((cam) => ({
      id: cam.id,
      name: config.cameraOverrides[cam.id]?.name ?? cam.name,
      min: config.cameraOverrides[cam.id]?.min ?? cam.min,
      max: config.cameraOverrides[cam.id]?.max ?? cam.max,
    }));
  }, [config.cameraOverrides, config.hiddenCameraIds]);

  const handleCreateCamera = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newCamName.trim();
    const min = parseCameraBoundInput(newCamMin);
    const max = parseCameraBoundInput(newCamMax);
    if (!cleanName) return;
    if (min === null || max === null || min >= max) {
      setNewCamError("La temperatura mínima debe ser menor que la máxima (entre -60 y 150 °C).");
      return;
    }
    const id = `custom_cam:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const nextCam: CustomCameraDefinition = { id, name: cleanName, min, max };
    onChange({
      ...config,
      customCameras: [...config.customCameras, nextCam],
    });
    setNewCamName("");
    setNewCamMin("0");
    setNewCamMax("4");
    setNewCamError("");
    setShowNewCamera(false);
  };

  const startEditCamera = (cam: { id: string; name: string; min: number; max: number }) => {
    setEditingCamId(cam.id);
    setEditCamName(cam.name);
    setEditCamMin(String(cam.min));
    setEditCamMax(String(cam.max));
    setEditCamError("");
  };

  const handleSaveCameraEdit = (camId: string) => {
    const cleanName = editCamName.trim();
    const min = parseCameraBoundInput(editCamMin);
    const max = parseCameraBoundInput(editCamMax);
    if (!cleanName) return;
    if (min === null || max === null || min >= max) {
      setEditCamError("La temperatura mínima debe ser menor que la máxima (entre -60 y 150 °C).");
      return;
    }

    if (camId.startsWith("custom_cam:")) {
      onChange({
        ...config,
        customCameras: config.customCameras.map((c) =>
          c.id === camId ? { ...c, name: cleanName, min, max } : c,
        ),
      });
    } else {
      onChange({
        ...config,
        cameraOverrides: {
          ...config.cameraOverrides,
          [camId]: { name: cleanName, min, max },
        },
      });
    }
    setEditingCamId(null);
    setEditCamError("");
  };

  const handleHideOrDeleteCamera = (camId: string) => {
    if (camId.startsWith("custom_cam:")) {
      onChange({
        ...config,
        customCameras: config.customCameras.filter((c) => c.id !== camId),
      });
    } else if (!config.hiddenCameraIds.includes(camId)) {
      onChange({
        ...config,
        hiddenCameraIds: [...config.hiddenCameraIds, camId],
      });
    }
    if (editingCamId === camId) setEditingCamId(null);
  };

  const handleRestoreBaseCamera = (camId: string) => {
    onChange({
      ...config,
      hiddenCameraIds: config.hiddenCameraIds.filter((id) => id !== camId),
    });
  };

  const activeServicesCount = (["manana", "tarde", "noche"] as const).filter(
    (id) => hotelOps.qualityServices[id].enabled,
  ).length;
  const activeChecksCount = hotelOps.qualityChecks.filter((c) => c.enabled).length;
  const enabledModules = [
    hotelOps.showPoolBar ? "Bar Piscina" : "",
    hotelOps.showStaffDining ? "Comedor" : "",
    hotelOps.showShowCooking ? "Show Cooking" : "",
  ].filter(Boolean);

  return (
    <div className="space-y-2.5">
      {/* 1. Bufets y Calidad Pre-Servicio */}
      <AccordionSection
        title="Bufets y Calidad pre-servicio"
        summary={`${activeServicesCount} de 3 servicios · ${activeChecksCount} puntos de revisión`}
        icon={<UtensilsCrossed className="size-4" />}
        isOpen={openSection === "quality"}
        onToggle={() => toggleSection("quality")}
      >
        <div className="space-y-4">
          <div className="space-y-2.5">
            {(["manana", "tarde", "noche"] as const satisfies ReadonlyArray<ConfigQualityServiceId>).map(
              (svcId) => {
                const svc = hotelOps.qualityServices[svcId];
                const updateService = (patch: Partial<typeof svc>) => {
                  updateHotelOps({
                    qualityServices: {
                      ...hotelOps.qualityServices,
                      [svcId]: { ...svc, ...patch },
                    },
                  });
                };
                return (
                  <div
                    key={svcId}
                    className={`space-y-2.5 rounded-2xl border p-3 ${
                      svc.enabled
                        ? "border-border bg-card"
                        : "border-border/60 bg-muted/40 opacity-75"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        aria-label={`Nombre servicio ${svcId}`}
                        value={svc.label}
                        onChange={(e) => updateService({ label: e.target.value })}
                        className="appcc-input max-w-[210px] py-1.5 text-xs font-extrabold"
                      />
                      <button
                        type="button"
                        onClick={() => updateService({ enabled: !svc.enabled })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                          svc.enabled
                            ? "bg-status-ok-bg text-status-ok"
                            : "bg-secondary text-secondary-foreground"
                        }`}
                      >
                        {svc.enabled ? "Activo ✓" : "Desactivado"}
                      </button>
                    </div>

                    <label className="block space-y-1 text-[11px] font-bold text-muted-foreground">
                      <span>Dónde aparece en «Mi Turno»:</span>
                      <select
                        value={svc.blockId}
                        onChange={(e) =>
                          updateService({
                            blockId: e.target.value as typeof svc.blockId,
                          })
                        }
                        className="appcc-input py-1.5 text-xs font-semibold text-foreground"
                      >
                        {TIMELINE_BLOCK_IDS.map((bId) => {
                          const eff = getEffectiveBlockSchedule(bId, config);
                          return (
                            <option key={bId} value={bId}>
                              {eff.label} ({formatBlockTimeWindow(eff.startTime, eff.endTime)})
                              {!eff.enabled ? " · Oculta" : ""}
                            </option>
                          );
                        })}
                        <option value="none">Solo en Zonas (no en Mi Turno)</option>
                      </select>
                    </label>

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {(
                        [
                          { key: "includeColdTemp", label: "Temp. Frío" },
                          { key: "includeHotTemp", label: "Temp. Caliente" },
                          { key: "includeBuffetOpening", label: "Check apertura" },
                          { key: "includeStaffDiningOpening", label: "Comedor personal" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => updateService({ [opt.key]: !svc[opt.key] })}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                            svc[opt.key]
                              ? "border-primary/40 bg-status-ok-bg text-primary"
                              : "border-border bg-muted/40 text-muted-foreground"
                          }`}
                        >
                          {svc[opt.key] ? "✓ " : "+ "}
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              },
            )}
          </div>

          <div className="space-y-2.5 border-t border-border/60 pt-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Puntos de revisión pre-servicio
            </h3>
            <form onSubmit={handleAddQualityCheck} className="flex gap-2">
              <input
                type="text"
                value={newQualityCheckLabel}
                onChange={(e) => setNewQualityCheckLabel(e.target.value)}
                placeholder="Ej: Cartelería de alérgenos revisada"
                className="appcc-input flex-1 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground"
              >
                <Plus className="size-3.5" />
                Añadir
              </button>
            </form>

            <div className="divide-y divide-border rounded-2xl border border-border bg-card px-3">
              {hotelOps.qualityChecks.map((check) => {
                const isEditing = editingQualityCheckId === check.id;
                return (
                  <div key={check.id} className="flex items-center justify-between gap-2 py-2.5">
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-1.5">
                        <input
                          type="text"
                          value={editQualityCheckLabel}
                          onChange={(e) => setEditQualityCheckLabel(e.target.value)}
                          className="appcc-input flex-1 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = editQualityCheckLabel.trim();
                            if (!clean) return;
                            updateHotelOps({
                              qualityChecks: hotelOps.qualityChecks.map((c) =>
                                c.id === check.id ? { ...c, label: clean } : c,
                              ),
                            });
                            setEditingQualityCheckId(null);
                          }}
                          className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-bold text-primary-foreground"
                        >
                          <Check className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingQualityCheckId(null)}
                          className="rounded-lg bg-secondary p-1.5 text-secondary-foreground"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span
                          className={`min-w-0 flex-1 text-xs font-semibold ${
                            check.enabled ? "text-foreground" : "text-muted-foreground line-through"
                          }`}
                        >
                          {check.label}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateHotelOps({
                                qualityChecks: hotelOps.qualityChecks.map((c) =>
                                  c.id === check.id ? { ...c, enabled: !c.enabled } : c,
                                ),
                              })
                            }
                            className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                              check.enabled
                                ? "bg-status-ok-bg text-status-ok"
                                : "bg-secondary text-secondary-foreground"
                            }`}
                          >
                            {check.enabled ? "Activo" : "Oculto"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Editar check: ${check.label}`}
                            onClick={() => {
                              setEditingQualityCheckId(check.id);
                              setEditQualityCheckLabel(check.label);
                            }}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          {!check.isBuiltIn && (
                            <button
                              type="button"
                              aria-label={`Borrar check: ${check.label}`}
                              onClick={() =>
                                updateHotelOps({
                                  qualityChecks: hotelOps.qualityChecks.filter(
                                    (c) => c.id !== check.id,
                                  ),
                                })
                              }
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </AccordionSection>

      {/* 2. Cámaras y Temperaturas */}
      <AccordionSection
        title="Cámaras y temperaturas (°C)"
        summary={`${resolvedCameras.length} equipo(s) activos`}
        icon={<Thermometer className="size-4" />}
        isOpen={openSection === "cameras"}
        onToggle={() => toggleSection("cameras")}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Equipos medidos en Mañana y exportados al informe.
            </p>
            <button
              type="button"
              onClick={() => {
                setNewCamError("");
                setShowNewCamera((v) => !v);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
            >
              {showNewCamera ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
              {showNewCamera ? "Cerrar" : "Nueva cámara"}
            </button>
          </div>

          {showNewCamera && (
            <form
              onSubmit={handleCreateCamera}
              className="space-y-2.5 rounded-2xl border border-primary/30 bg-primary/5 p-3"
            >
              <input
                type="text"
                value={newCamName}
                onChange={(e) => setNewCamName(e.target.value)}
                placeholder="Ej: Cámara Repostería / Abatidor"
                className="appcc-input text-xs"
                required
              />

              <div className="flex flex-wrap gap-1.5">
                {CAMERA_RANGE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setNewCamMin(String(preset.min));
                      setNewCamMax(String(preset.max));
                      setNewCamError("");
                    }}
                    className="rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-foreground ring-1 ring-border hover:ring-primary"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                  <span>Mínimo (°C)</span>
                  <input
                    type="text"
                    inputMode="text"
                    value={newCamMin}
                    onChange={(e) => {
                      setNewCamMin(e.target.value);
                      setNewCamError("");
                    }}
                    className="appcc-input font-mono text-xs text-foreground"
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                  <span>Máximo (°C)</span>
                  <input
                    type="text"
                    inputMode="text"
                    value={newCamMax}
                    onChange={(e) => {
                      setNewCamMax(e.target.value);
                      setNewCamError("");
                    }}
                    className="appcc-input font-mono text-xs text-foreground"
                  />
                </label>
              </div>

              {newCamError && <p className="text-xs font-bold text-destructive">{newCamError}</p>}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                >
                  <Check className="size-3.5" />
                  Guardar cámara
                </button>
              </div>
            </form>
          )}

          {resolvedCameras.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No hay cámaras activas. Añade una o restaura las iniciales abajo.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-2xl border border-border bg-card px-3">
              {resolvedCameras.map((cam) => {
                const isCustom = cam.id.startsWith("custom_cam:");
                const isBuffetSpec = cam.id === "t13" || cam.id === "t14";
                const isEditing = editingCamId === cam.id;

                return (
                  <div key={cam.id} className="space-y-2 py-2.5">
                    {isEditing ? (
                      <div className="space-y-2 rounded-xl border border-primary/30 bg-muted/40 p-2.5">
                        <input
                          type="text"
                          value={editCamName}
                          onChange={(e) => setEditCamName(e.target.value)}
                          className="appcc-input text-xs"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {CAMERA_RANGE_PRESETS.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setEditCamMin(String(preset.min));
                                setEditCamMax(String(preset.max));
                                setEditCamError("");
                              }}
                              className="rounded-full bg-card px-2 py-0.5 text-[10px] font-bold text-foreground ring-1 ring-border hover:ring-primary"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                            <span>Mínimo (°C)</span>
                            <input
                              type="text"
                              value={editCamMin}
                              onChange={(e) => {
                                setEditCamMin(e.target.value);
                                setEditCamError("");
                              }}
                              className="appcc-input font-mono text-xs text-foreground"
                            />
                          </label>
                          <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                            <span>Máximo (°C)</span>
                            <input
                              type="text"
                              value={editCamMax}
                              onChange={(e) => {
                                setEditCamMax(e.target.value);
                                setEditCamError("");
                              }}
                              className="appcc-input font-mono text-xs text-foreground"
                            />
                          </label>
                        </div>
                        {editCamError && (
                          <p className="text-[11px] font-bold text-destructive">{editCamError}</p>
                        )}
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCamId(null);
                              setEditCamError("");
                            }}
                            className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveCameraEdit(cam.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-extrabold text-primary-foreground"
                          >
                            <Check className="size-3" />
                            Guardar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-bold text-foreground">{cam.name}</p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono font-bold text-muted-foreground">
                              {cam.min} a {cam.max}°C
                            </span>
                            {isCustom && (
                              <span className="rounded bg-primary/10 px-1.5 py-0.5 font-bold text-primary">
                                Personalizada
                              </span>
                            )}
                            {isBuffetSpec && (
                              <span className="rounded bg-secondary px-1.5 py-0.5 font-bold text-secondary-foreground">
                                Calidad
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Editar cámara: ${cam.name}`}
                            onClick={() => startEditCamera(cam)}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={
                              isCustom
                                ? `Borrar cámara: ${cam.name}`
                                : `Ocultar cámara: ${cam.name}`
                            }
                            onClick={() => handleHideOrDeleteCamera(cam.id)}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {hiddenBaseCameras.length > 0 && (
            <div className="rounded-2xl border border-dashed border-border p-3 space-y-2">
              <p className="text-[11px] font-extrabold uppercase text-muted-foreground">
                Cámaras iniciales ocultas ({hiddenBaseCameras.length})
              </p>
              <div className="divide-y divide-border">
                {hiddenBaseCameras.map((cam) => (
                  <div key={cam.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{cam.name}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {cam.min} a {cam.max}°C
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreBaseCamera(cam.id)}
                      className="shrink-0 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-extrabold text-secondary-foreground hover:bg-accent"
                    >
                      Restaurar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </AccordionSection>

      {/* 3. Freidoras y Aceites */}
      <AccordionSection
        title="Freidoras y aceites"
        summary={
          hotelOps.showFryers
            ? `Activo · Cambio: ${formatOilChangeDaysLabel(hotelOps.fryerOilChangeDays)} · Aviso ≥${hotelOps.fryerWarningPolars}%`
            : "Desactivado"
        }
        icon={<Droplet className="size-4" />}
        isOpen={openSection === "fryers"}
        onToggle={() => toggleSection("fryers")}
      >
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => updateHotelOps({ showFryers: !hotelOps.showFryers })}
            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-extrabold ${
              hotelOps.showFryers
                ? "border-primary/40 bg-status-ok-bg text-primary"
                : "border-border bg-secondary/50 text-muted-foreground"
            }`}
          >
            <span>Módulo de Freidoras y Aceites</span>
            <span>{hotelOps.showFryers ? "ON" : "OFF"}</span>
          </button>

          {hotelOps.showFryers && (
            <>
              <div>
                <span className="block text-xs font-bold text-foreground">
                  Días fijos de cambio de aceite
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {WEEKDAY_CHIPS.map((w) => {
                    const active = hotelOps.fryerOilChangeDays.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? hotelOps.fryerOilChangeDays.filter((d) => d !== w.day)
                            : [...hotelOps.fryerOilChangeDays, w.day];
                          updateHotelOps({ fryerOilChangeDays: next });
                        }}
                        className={`flex size-8 items-center justify-center rounded-lg text-xs font-extrabold ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "border border-border bg-card text-muted-foreground"
                        }`}
                      >
                        {w.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] font-bold text-muted-foreground">
                  <span>Aviso preventivo polares (%)</span>
                  <input
                    type="number"
                    min={1}
                    max={98}
                    value={hotelOps.fryerWarningPolars}
                    onChange={(e) => {
                      const num = Number(e.target.value);
                      if (
                        Number.isFinite(num) &&
                        num >= 1 &&
                        num < hotelOps.fryerDefaultLimitPolars
                      ) {
                        updateHotelOps({ fryerWarningPolars: Math.round(num) });
                      }
                    }}
                    className="appcc-input py-1.5 text-right font-mono text-xs"
                  />
                </label>
                <label className="space-y-1 text-[11px] font-bold text-muted-foreground">
                  <span>Límite cambio aceite (%)</span>
                  <input
                    type="number"
                    min={2}
                    max={99}
                    value={hotelOps.fryerDefaultLimitPolars}
                    onChange={(e) => {
                      const num = Number(e.target.value);
                      if (Number.isFinite(num) && num >= 2 && num <= 99) {
                        const cleanLimit = Math.round(num);
                        updateHotelOps({
                          fryerDefaultLimitPolars: cleanLimit,
                          fryerWarningPolars: Math.min(hotelOps.fryerWarningPolars, cleanLimit - 1),
                        });
                      }
                    }}
                    className="appcc-input py-1.5 text-right font-mono text-xs"
                  />
                </label>
              </div>

              <div>
                <span className="block text-[11px] font-bold text-muted-foreground">
                  Franjas de «Mi Turno» donde revisar freidoras
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {TIMELINE_BLOCK_IDS.map((bId) => {
                    const active = hotelOps.fryerBlockIds.includes(bId);
                    const eff = getEffectiveBlockSchedule(bId, config);
                    return (
                      <button
                        key={bId}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? hotelOps.fryerBlockIds.filter((x) => x !== bId)
                            : [...hotelOps.fryerBlockIds, bId];
                          updateHotelOps({ fryerBlockIds: next });
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "border border-border bg-card text-muted-foreground"
                        } ${!eff.enabled ? "opacity-60" : ""}`}
                      >
                        {eff.label}
                        {!eff.enabled ? " (oculta)" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </AccordionSection>

      {/* 4. Módulos de Hotel */}
      <AccordionSection
        title="Módulos de hotel"
        summary={enabledModules.length > 0 ? enabledModules.join(" · ") : "Sin módulos extra"}
        icon={<Building2 className="size-4" />}
        isOpen={openSection === "modules"}
        onToggle={() => toggleSection("modules")}
      >
        <div className="space-y-2.5">
          {(
            [
              { key: "showPoolBar", label: "Bar Piscina" },
              { key: "showStaffDining", label: "Comedor de Personal" },
              { key: "showShowCooking", label: "Show Cooking" },
            ] as const
          ).map((mod) => (
            <button
              key={mod.key}
              type="button"
              onClick={() => updateHotelOps({ [mod.key]: !hotelOps[mod.key] })}
              className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-extrabold ${
                hotelOps[mod.key]
                  ? "border-primary/40 bg-status-ok-bg text-primary"
                  : "border-border bg-secondary/50 text-muted-foreground"
              }`}
            >
              <span>{mod.label}</span>
              <span>{hotelOps[mod.key] ? "ON" : "OFF"}</span>
            </button>
          ))}

          {hotelOps.showShowCooking && (
            <label className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/25 px-3.5 py-2.5 text-xs font-bold">
              <span>Cadencia limpieza Show Cooking (días)</span>
              <input
                type="number"
                min={1}
                max={365}
                value={hotelOps.showCookingIntervalDays}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  if (Number.isInteger(num) && num >= 1 && num <= 365) {
                    updateHotelOps({ showCookingIntervalDays: num });
                  }
                }}
                className="appcc-input w-20 py-1 text-right font-mono text-xs"
              />
            </label>
          )}
        </div>
      </AccordionSection>
    </div>
  );
}
