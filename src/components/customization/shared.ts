import type {
  ConfigAlertPriority,
  ConfigAlertTarget,
  ConfigGroupShift,
  ConfigTimelineBlockId,
} from "@/lib/kitchen-config";

export const SHIFT_OPTIONS: Array<{ id: ConfigGroupShift; label: string }> = [
  { id: "manana", label: "Mañana" },
  { id: "tarde", label: "Tarde" },
  { id: "cierre", label: "Cierre" },
  { id: "personal", label: "Personal" },
];

export const WEEKDAY_CHIPS: Array<{ day: number; short: string }> = [
  { day: 1, short: "L" },
  { day: 2, short: "M" },
  { day: 3, short: "X" },
  { day: 4, short: "J" },
  { day: 5, short: "V" },
  { day: 6, short: "S" },
  { day: 0, short: "D" },
];

export const OFFSET_PRESETS: Array<{ label: string; value: number }> = [
  { label: "1 h antes", value: -60 },
  { label: "30 min antes", value: -30 },
  { label: "20 min antes", value: -20 },
  { label: "15 min antes", value: -15 },
  { label: "En punto", value: 0 },
  { label: "15 min después", value: 15 },
];

export const DEFAULT_SHIFT_BLOCKS: Record<ConfigGroupShift, ConfigTimelineBlockId[]> = {
  manana: ["apertura"],
  tarde: ["servicio_mediodia", "tarde_revision"],
  cierre: ["cierre_noche"],
  personal: [],
};

export const PRIORITY_OPTIONS: Array<{ id: ConfigAlertPriority; label: string }> = [
  { id: "warning", label: "Aviso" },
  { id: "critical", label: "Urgente" },
  { id: "info", label: "Informativo" },
];

export function parseCameraBoundInput(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < -60 || num > 150) return null;
  return Math.round(num * 10) / 10;
}

export function groupShiftToAlertTarget(
  shift: ConfigGroupShift,
  isPeriodic = false,
  blockIds?: ReadonlyArray<ConfigTimelineBlockId>,
): ConfigAlertTarget {
  if (isPeriodic) return "periodicas";
  if (shift === "personal") return "personal";
  if (blockIds && blockIds.length > 0) {
    if (blockIds.length === 1 && blockIds[0] === "servicio_mediodia") return "mediodia";
    if (blockIds[0] === "apertura") return "manana";
    if (blockIds[0] === "cierre_noche") return "cierre";
    if (blockIds[0] === "servicio_mediodia") return "mediodia";
    return "tarde";
  }
  return shift;
}

export function buildCompactSlugId(prefix: string, text: string): string {
  const slug = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 22);
  return `${prefix}${slug || "item"}_${Date.now().toString(36).slice(-4)}`;
}
