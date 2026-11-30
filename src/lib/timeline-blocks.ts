import {
  CAMARAS,
  evaluateTemperature,
  getGroupItemKey,
  isPeriodicGroupId,
  type ChecklistGroup,
  type QualityShift,
  type ShiftId,
} from "./appcc-data";
import {
  formatBlockTimeWindow,
  getEffectiveBlockSchedule,
  getQualityServiceForBlock,
  isMinutesInBlockRange,
  parseHHMMToMinutes,
  type KitchenConfig,
} from "./kitchen-config";

export type NavTabId = "timeline" | "zones" | "team" | "control" | "settings";
export type TimelineBlockId = "apertura" | "servicio_mediodia" | "tarde_revision" | "cierre_noche";

export interface TimelineBlock {
  id: TimelineBlockId;
  shift: ShiftId;
  shortLabel: string;
  title: string;
  timeWindow: string;
  startMinutes?: number | undefined;
  endMinutes?: number | undefined;
  subtitle: string;
  groupIds: string[];
  includeOrders?: boolean;
  includeTemperatures?: boolean;
  includeJars?: boolean;
  includeFryers?: boolean;
  qualityHintShift?: QualityShift | undefined;
}

const APERTURA_BLOCK: TimelineBlock = {
  id: "apertura",
  shift: "manana",
  shortLabel: "Mañana",
  title: "Apertura y Mañana",
  timeWindow: "06:00 – 11:59",
  subtitle: "Pedidos, temperaturas de cámaras, FIFO, químicos y máquinas de desayuno",
  groupIds: ["checkDesayunoMaquinas", "checkManana", "checkQuim", "checkComedorPersonal_manana"],
  includeOrders: true,
  includeTemperatures: true,
  includeJars: true,
  qualityHintShift: "manana",
};

const SERVICIO_MEDIODIA_BLOCK: TimelineBlock = {
  id: "servicio_mediodia",
  shift: "tarde",
  shortLabel: "Mediodía",
  title: "Servicio de Mediodía",
  timeWindow: "12:00 – 15:59",
  subtitle: "Control en pase, comedor de personal y freidoras durante el servicio",
  groupIds: ["checkTarde", "checkComedorPersonal_tarde"],
  includeFryers: true,
  qualityHintShift: "tarde",
};

const TARDE_REVISION_BLOCK: TimelineBlock = {
  id: "tarde_revision",
  shift: "tarde",
  shortLabel: "Tarde",
  title: "Tarde y Mantenimiento",
  timeWindow: "16:00 – 19:59",
  subtitle: "Freidoras, supervisión de puntos de venta, calidad cena y periódicas",
  groupIds: ["checkTarde", "checkSemanal", "checkQuincenal", "checkMensual", "checkComedorPersonal_tarde"],
  includeFryers: true,
  qualityHintShift: "noche",
};

const CIERRE_NOCHE_BLOCK: TimelineBlock = {
  id: "cierre_noche",
  shift: "cierre",
  shortLabel: "Cierre",
  title: "Cierre y Limpieza Final",
  timeWindow: "20:00 – 05:59",
  subtitle: "Limpieza general, las 12 cámaras, basura, limpieza detallada y equipos",
  groupIds: [
    "checkCierre",
    "checkCamaras",
    "checkBasura",
    "checkDetalle",
    "checkEquiposDiarios",
    "checkComedorPersonal_cierre",
  ],
};

export const TIMELINE_BLOCKS: TimelineBlock[] = [
  APERTURA_BLOCK,
  SERVICIO_MEDIODIA_BLOCK,
  TARDE_REVISION_BLOCK,
  CIERRE_NOCHE_BLOCK,
];

/** Returns a Spanish time-appropriate greeting for the given 24-hour clock hour. */
export function getGreetingForHour(hour: number): string {
  if (hour >= 6 && hour < 13) return "Buenos días";
  if (hour >= 13 && hour < 20) return "Buenas tardes";
  return "Buenas noches";
}

/** Selects the active timeline block matching the current device hour. */
export function getTimelineBlockForHour(hour: number): TimelineBlock {
  if (hour >= 6 && hour < 12) return APERTURA_BLOCK;
  if (hour >= 12 && hour < 16) return SERVICIO_MEDIODIA_BLOCK;
  if (hour >= 16 && hour < 20) return TARDE_REVISION_BLOCK;
  return CIERRE_NOCHE_BLOCK;
}

const DEFAULT_SHIFT_BLOCKS: Record<ShiftId | "personal", TimelineBlockId[]> = {
  manana: ["apertura"],
  tarde: ["servicio_mediodia", "tarde_revision"],
  cierre: ["cierre_noche"],
  personal: [],
};

const DEFAULT_BLOCK_MAP: Record<string, TimelineBlockId[]> = {};
for (const block of [APERTURA_BLOCK, SERVICIO_MEDIODIA_BLOCK, TARDE_REVISION_BLOCK, CIERRE_NOCHE_BLOCK]) {
  for (const gid of block.groupIds) {
    const existing = DEFAULT_BLOCK_MAP[gid] ?? [];
    DEFAULT_BLOCK_MAP[gid] = [...existing, block.id];
  }
}

/**
 * Resolves customized timeline blocks (time ranges and group-to-block assignments)
 * while falling back cleanly to defaults when no customization is present.
 */
export function resolveTimelineBlocks(
  config?: KitchenConfig,
  resolvedGroups?: ReadonlyArray<ChecklistGroup>,
): TimelineBlock[] {
  const effectiveBlocks = TIMELINE_BLOCKS.map((base) => {
    const schedule = getEffectiveBlockSchedule(base.id, config);
    const startMinutes = parseHHMMToMinutes(schedule.startTime) ?? 0;
    const endMinutes = parseHHMMToMinutes(schedule.endTime) ?? 0;
    const qualityService = config ? getQualityServiceForBlock(base.id, config) : undefined;
    const qualityHintShift: QualityShift | undefined = config
      ? qualityService?.id
      : base.qualityHintShift;
    const includeFryers = config
      ? config.hotelOps.showFryers && config.hotelOps.fryerBlockIds.includes(base.id)
      : base.includeFryers;

    return {
      ...base,
      timeWindow: formatBlockTimeWindow(schedule.startTime, schedule.endTime),
      startMinutes,
      endMinutes,
      ...(includeFryers !== undefined ? { includeFryers } : {}),
      qualityHintShift,
      groupIds: [] as string[],
    };
  });

  if (!config && !resolvedGroups) {
    return effectiveBlocks.map((block, index) => ({
      ...block,
      groupIds: [...(TIMELINE_BLOCKS[index]?.groupIds ?? [])],
    }));
  }

  const blockById = new Map(effectiveBlocks.map((b) => [b.id, b]));

  if (resolvedGroups) {
    for (const group of resolvedGroups) {
      if (isPeriodicGroupId(group.id)) {
        blockById.get("tarde_revision")?.groupIds.push(group.id);
        continue;
      }
      const override = config?.groupOverrides[group.id];
      const customGroup = config?.customGroups.find((cg) => cg.id === group.id);
      let targetBlockIds: TimelineBlockId[];
      if (override?.blockIds !== undefined) {
        targetBlockIds = override.blockIds;
      } else if (customGroup !== undefined) {
        targetBlockIds = customGroup.blockIds;
      } else if (override?.shift !== undefined) {
        targetBlockIds = DEFAULT_SHIFT_BLOCKS[override.shift];
      } else {
        targetBlockIds = DEFAULT_BLOCK_MAP[group.id] ?? DEFAULT_SHIFT_BLOCKS[group.shift];
      }

      for (const bId of targetBlockIds) {
        const targetBlock = blockById.get(bId);
        if (targetBlock && !targetBlock.groupIds.includes(group.id)) {
          targetBlock.groupIds.push(group.id);
        }
      }
    }
    return effectiveBlocks;
  }

  for (const block of TIMELINE_BLOCKS) {
    const target = blockById.get(block.id);
    if (!target) continue;
    for (const gid of block.groupIds) {
      const override = config?.groupOverrides[gid];
      if (override?.blockIds !== undefined || override?.shift !== undefined) continue;
      target.groupIds.push(gid);
    }
  }

  if (config) {
    for (const cg of config.customGroups) {
      const override = config.groupOverrides[cg.id];
      if (override?.blockIds !== undefined) continue;
      for (const bId of cg.blockIds) {
        const target = blockById.get(bId);
        if (target && !target.groupIds.includes(cg.id)) {
          target.groupIds.push(cg.id);
        }
      }
    }

    for (const [gid, override] of Object.entries(config.groupOverrides)) {
      if (isPeriodicGroupId(gid)) continue;
      const customGroup = config.customGroups.find((cg) => cg.id === gid);
      const targetBlockIds =
        override.blockIds !== undefined
          ? override.blockIds
          : override.shift !== undefined
            ? DEFAULT_SHIFT_BLOCKS[override.shift]
            : customGroup?.blockIds ?? DEFAULT_BLOCK_MAP[gid] ?? [];
      for (const bId of targetBlockIds) {
        const target = blockById.get(bId);
        if (target && !target.groupIds.includes(gid)) {
          target.groupIds.push(gid);
        }
      }
    }
  }

  return effectiveBlocks;
}

/** Selects the active timeline block matching the current minute of day (`0..1439`). */
export function getTimelineBlockForMinutes(
  nowMinutes: number,
  blocks: ReadonlyArray<TimelineBlock> = TIMELINE_BLOCKS,
): TimelineBlock {
  for (const block of blocks) {
    if (
      block.startMinutes !== undefined &&
      block.endMinutes !== undefined &&
      isMinutesInBlockRange(nowMinutes, block.startMinutes, block.endMinutes)
    ) {
      return block;
    }
  }
  const normalizedHour = Math.floor((((Math.round(nowMinutes) % 1440) + 1440) % 1440) / 60);
  const fallback = getTimelineBlockForHour(normalizedHour);
  return blocks.find((b) => b.id === fallback.id) ?? blocks[0] ?? fallback;
}

/** Calculates completion progress for a single APPCC checklist group. */
export function getGroupProgress(
  group: ChecklistGroup,
  checks: Record<string, boolean>,
): { completed: number; total: number; isComplete: boolean } {
  const total = group.items.length;
  let completed = 0;
  for (let idx = 0; idx < total; idx += 1) {
    if (checks[getGroupItemKey(group, idx)]) completed += 1;
  }
  return {
    completed,
    total,
    isComplete: total > 0 && completed === total,
  };
}

/** Calculates completion and out-of-range status across all monitored cameras. */
export function getTemperaturesProgress(
  temps: Record<string, string>,
  cameras: ReadonlyArray<{ id: string; min: number; max: number }> = CAMARAS,
): {
  completed: number;
  total: number;
  outOfRangeCount: number;
  isComplete: boolean;
} {
  let completed = 0;
  let outOfRangeCount = 0;
  for (const cam of cameras) {
    const status = evaluateTemperature(temps[cam.id], cam.min, cam.max);
    if (status !== "pendiente") completed += 1;
    if (status === "fuera") outOfRangeCount += 1;
  }
  const total = cameras.length;
  return {
    completed,
    total,
    outOfRangeCount,
    isComplete: completed === total && outOfRangeCount === 0,
  };
}

export interface TimelineStepState {
  id: string;
  isComplete: boolean;
}

/** Returns the first incomplete step ID in display order, or null when all steps are complete. */
export function getFirstIncompleteStepId(steps: TimelineStepState[]): string | null {
  const first = steps.find((step) => !step.isComplete);
  return first ? first.id : null;
}

/**
 * Returns the next incomplete step ID after `completedStepId`, wrapping back to earlier steps
 * if the user completed an accordion out of sequence, or null if all steps are complete.
 */
export function getNextIncompleteStepId(
  steps: TimelineStepState[],
  completedStepId: string,
): string | null {
  const idx = steps.findIndex((step) => step.id === completedStepId);
  if (idx === -1) return getFirstIncompleteStepId(steps);

  for (let i = idx + 1; i < steps.length; i += 1) {
    const step = steps[i];
    if (step && !step.isComplete) return step.id;
  }

  for (let i = 0; i < idx; i += 1) {
    const step = steps[i];
    if (step && !step.isComplete) return step.id;
  }

  return null;
}

/**
 * Collapses newly completed step IDs and expands the next incomplete step ID (if any)
 * while preserving any other accordions the user opened manually.
 */
export function advanceOpenStepsOnCompletion(
  currentOpenIds: string[],
  steps: TimelineStepState[],
  newlyCompletedIds: string[],
): string[] {
  if (newlyCompletedIds.length === 0) return currentOpenIds;
  const completedSet = new Set(newlyCompletedIds);
  const nextOpen = currentOpenIds.filter((id) => !completedSet.has(id));
  const lastCompletedId = newlyCompletedIds[newlyCompletedIds.length - 1];
  if (!lastCompletedId) return nextOpen;

  const nextIncompleteId = getNextIncompleteStepId(steps, lastCompletedId);
  if (nextIncompleteId && !nextOpen.includes(nextIncompleteId)) {
    nextOpen.push(nextIncompleteId);
  }
  return nextOpen;
}
