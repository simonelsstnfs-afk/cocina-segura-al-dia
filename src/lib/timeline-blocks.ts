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
  DEFAULT_BLOCK_SCHEDULES,
  TIMELINE_BLOCK_SHORT_LABELS,
  formatBlockTimeWindow,
  formatMinutesAsHHMM,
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
  enabled?: boolean | undefined;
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
 * Resolves customized timeline blocks (time ranges, enabled state, custom labels,
 * and group-to-block assignments) while falling back cleanly to defaults when
 * no customization is present and re-routing orphaned groups from disabled blocks.
 */
export function resolveTimelineBlocks(
  config?: KitchenConfig,
  resolvedGroups?: ReadonlyArray<ChecklistGroup>,
): TimelineBlock[] {
  const effectiveBlocks: TimelineBlock[] = TIMELINE_BLOCKS.map((base) => {
    const schedule = getEffectiveBlockSchedule(base.id, config);
    const startMinutes = parseHHMMToMinutes(schedule.startTime) ?? 0;
    const endMinutes = parseHHMMToMinutes(schedule.endTime) ?? 0;
    const qualityService = config ? getQualityServiceForBlock(base.id, config) : undefined;
    const qualityHintShift: QualityShift | undefined = schedule.enabled
      ? config
        ? qualityService?.id
        : base.qualityHintShift
      : undefined;
    const includeFryers = config
      ? config.hotelOps.showFryers && config.hotelOps.fryerBlockIds.includes(base.id)
      : base.includeFryers;

    return {
      ...base,
      shortLabel: schedule.label,
      title: schedule.label !== TIMELINE_BLOCK_SHORT_LABELS[base.id] ? schedule.label : base.title,
      timeWindow: formatBlockTimeWindow(schedule.startTime, schedule.endTime),
      enabled: schedule.enabled,
      startMinutes,
      endMinutes,
      ...(includeFryers !== undefined ? { includeFryers } : {}),
      qualityHintShift,
      groupIds: [] as string[],
    };
  });

  const enabledBlocks = effectiveBlocks.filter((b) => b.enabled !== false);
  const fallbackTargetBlock =
    enabledBlocks[enabledBlocks.length - 1] ?? effectiveBlocks[effectiveBlocks.length - 1];

  const assignGroupToTargets = (groupId: string, targetBlockIds: ReadonlyArray<TimelineBlockId>) => {
    if (targetBlockIds.length === 0) return;
    let pushed = false;
    for (const bId of targetBlockIds) {
      const targetBlock = blockById.get(bId);
      if (targetBlock && targetBlock.enabled !== false) {
        if (!targetBlock.groupIds.includes(groupId)) {
          targetBlock.groupIds.push(groupId);
        }
        pushed = true;
      }
    }
    if (!pushed && fallbackTargetBlock && !fallbackTargetBlock.groupIds.includes(groupId)) {
      fallbackTargetBlock.groupIds.push(groupId);
    }
  };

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
        const tardeBlock = blockById.get("tarde_revision");
        const periodicTarget =
          tardeBlock && tardeBlock.enabled !== false ? tardeBlock : fallbackTargetBlock;
        if (periodicTarget && !periodicTarget.groupIds.includes(group.id)) {
          periodicTarget.groupIds.push(group.id);
        }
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

      assignGroupToTargets(group.id, targetBlockIds);
    }
    return effectiveBlocks;
  }

  for (const block of TIMELINE_BLOCKS) {
    for (const gid of block.groupIds) {
      const override = config?.groupOverrides[gid];
      if (override?.blockIds !== undefined || override?.shift !== undefined) continue;
      assignGroupToTargets(gid, [block.id]);
    }
  }

  if (config) {
    for (const cg of config.customGroups) {
      const override = config.groupOverrides[cg.id];
      if (override?.blockIds !== undefined) continue;
      assignGroupToTargets(cg.id, cg.blockIds);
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
      assignGroupToTargets(gid, targetBlockIds);
    }
  }

  return effectiveBlocks;
}

/** Filters timeline blocks to currently enabled shifts (preserving at least one block). */
export function getEnabledTimelineBlocks(
  blocks: ReadonlyArray<TimelineBlock>,
): TimelineBlock[] {
  const enabled = blocks.filter((b) => b.enabled !== false);
  return enabled.length > 0 ? enabled : [...blocks];
}

export type ShiftZoneId = "manana" | "mediodia" | "tarde" | "cierre";

/** Maps a shift zone ID from `Zonas` (`Explorador`) to its timeline block ID. */
export function getBlockIdForZoneId(zoneId: ShiftZoneId): TimelineBlockId {
  if (zoneId === "manana") return "apertura";
  if (zoneId === "mediodia") return "servicio_mediodia";
  if (zoneId === "tarde") return "tarde_revision";
  return "cierre_noche";
}

/** Maps a timeline block ID to its shift zone ID in `Zonas` (`Explorador`). */
export function getZoneIdForBlockId(blockId: TimelineBlockId): ShiftZoneId {
  if (blockId === "apertura") return "manana";
  if (blockId === "servicio_mediodia") return "mediodia";
  if (blockId === "tarde_revision") return "tarde";
  return "cierre";
}

/** Returns all non-periodic checklist groups assigned to the given timeline block ID. */
export function getGroupsForTimelineBlock(
  blockId: TimelineBlockId,
  resolvedGroups: ReadonlyArray<ChecklistGroup>,
  resolvedBlocks: ReadonlyArray<TimelineBlock>,
): ChecklistGroup[] {
  const block = resolvedBlocks.find((b) => b.id === blockId);
  if (!block) return [];
  const allowedIds = new Set(block.groupIds);
  const seen = new Set<string>();
  const result: ChecklistGroup[] = [];
  for (const group of resolvedGroups) {
    if (isPeriodicGroupId(group.id)) continue;
    if (!allowedIds.has(group.id) || seen.has(group.id)) continue;
    seen.add(group.id);
    result.push(group);
  }
  return result;
}

/** Returns non-periodic, non-personal groups not assigned to any enabled timeline block ("Solo en Zonas"). */
export function getUnassignedDailyGroups(
  resolvedGroups: ReadonlyArray<ChecklistGroup>,
  resolvedBlocks: ReadonlyArray<TimelineBlock>,
): ChecklistGroup[] {
  const assignedIds = new Set(getEnabledTimelineBlocks(resolvedBlocks).flatMap((b) => b.groupIds));
  return resolvedGroups.filter(
    (g) => !isPeriodicGroupId(g.id) && g.shift !== "personal" && !assignedIds.has(g.id),
  );
}

function resolveBlockMinuteBounds(block: TimelineBlock): { start: number; end: number } {
  const def = DEFAULT_BLOCK_SCHEDULES[block.id];
  const start = block.startMinutes ?? parseHHMMToMinutes(def.startTime) ?? 0;
  const end = block.endMinutes ?? parseHHMMToMinutes(def.endTime) ?? 0;
  return { start, end };
}

/** Returns ALL enabled timeline blocks currently in progress at `nowMinutes`. */
export function getMatchingTimelineBlocks(
  nowMinutes: number,
  blocks: ReadonlyArray<TimelineBlock> = TIMELINE_BLOCKS,
): TimelineBlock[] {
  const enabledBlocks = getEnabledTimelineBlocks(blocks);
  return enabledBlocks.filter((block) => {
    const { start, end } = resolveBlockMinuteBounds(block);
    return isMinutesInBlockRange(nowMinutes, start, end);
  });
}

/** Selects the primary active timeline block for `nowMinutes` (supports overlaps and off-hours). */
export function getTimelineBlockForMinutes(
  nowMinutes: number,
  blocks: ReadonlyArray<TimelineBlock> = TIMELINE_BLOCKS,
): TimelineBlock {
  const normalizedNow = ((Math.round(nowMinutes) % 1440) + 1440) % 1440;
  const enabledBlocks = getEnabledTimelineBlocks(blocks);
  const matching = getMatchingTimelineBlocks(normalizedNow, enabledBlocks);

  if (matching.length === 1 && matching[0]) {
    return matching[0];
  }

  if (matching.length > 1) {
    let best = matching[0]!;
    let smallestElapsed = 1440;
    for (const block of matching) {
      const { start } = resolveBlockMinuteBounds(block);
      const elapsed = (((normalizedNow - start) % 1440) + 1440) % 1440;
      if (elapsed < smallestElapsed) {
        smallestElapsed = elapsed;
        best = block;
      }
    }
    return best;
  }

  if (enabledBlocks.length > 0) {
    let nextBlock = enabledBlocks[0]!;
    let smallestWait = 1441;
    for (const block of enabledBlocks) {
      const { start } = resolveBlockMinuteBounds(block);
      const wait = (((start - normalizedNow) % 1440) + 1440) % 1440;
      if (wait < smallestWait) {
        smallestWait = wait;
        nextBlock = block;
      }
    }
    return nextBlock;
  }

  const normalizedHour = Math.floor(normalizedNow / 60);
  const fallback = getTimelineBlockForHour(normalizedHour);
  return blocks.find((b) => b.id === fallback.id) ?? blocks[0] ?? fallback;
}

/** Sorts checklist groups chronologically relative to a block's opening minute, leaving untimed groups after. */
export function sortGroupsChronologicallyForBlock<
  T extends { id: string; scheduledTime?: string | undefined },
>(groups: ReadonlyArray<T>, blockStartMinutes = 0): T[] {
  const baseStart = ((Math.round(blockStartMinutes) % 1440) + 1440) % 1440;
  return groups
    .map((group, index) => {
      const parsedMin = parseHHMMToMinutes(group.scheduledTime);
      const relMin =
        parsedMin !== null ? (((parsedMin - baseStart) % 1440) + 1440) % 1440 : Number.POSITIVE_INFINITY;
      return { group, index, relMin };
    })
    .sort((a, b) => {
      if (a.relMin !== b.relMin) return a.relMin - b.relMin;
      return a.index - b.index;
    })
    .map((entry) => entry.group);
}

/** Detects overlapping intervals between enabled shifts (for calm handover visibility in SchedulesConfigTab). */
export function getBlockOverlapPairs(
  blocks: ReadonlyArray<TimelineBlock>,
): Array<{ a: TimelineBlock; b: TimelineBlock; overlapRange: string }> {
  const enabledBlocks = getEnabledTimelineBlocks(blocks);
  const pairs: Array<{ a: TimelineBlock; b: TimelineBlock; overlapRange: string }> = [];

  for (let i = 0; i < enabledBlocks.length; i += 1) {
    const a = enabledBlocks[i]!;
    const aBounds = resolveBlockMinuteBounds(a);
    for (let j = i + 1; j < enabledBlocks.length; j += 1) {
      const b = enabledBlocks[j]!;
      const bBounds = resolveBlockMinuteBounds(b);
      let startMin: number | null = null;
      const segments: Array<[number, number]> = [];
      for (let m = 0; m < 1440; m += 1) {
        const both =
          isMinutesInBlockRange(m, aBounds.start, aBounds.end) &&
          isMinutesInBlockRange(m, bBounds.start, bBounds.end);
        if (both && startMin === null) {
          startMin = m;
        } else if (!both && startMin !== null) {
          segments.push([startMin, m]);
          startMin = null;
        }
      }
      if (startMin !== null) {
        segments.push([startMin, 1440]);
      }
      if (segments.length === 0) continue;

      if (segments.length === 2 && segments[0]![0] === 0 && segments[1]![1] === 1440) {
        pairs.push({
          a,
          b,
          overlapRange: `${formatMinutesAsHHMM(segments[1]![0])} – ${formatMinutesAsHHMM(segments[0]![1])}`,
        });
      } else {
        pairs.push({
          a,
          b,
          overlapRange: segments
            .map(([s, e]) => `${formatMinutesAsHHMM(s)} – ${formatMinutesAsHHMM(e % 1440)}`)
            .join(", "),
        });
      }
    }
  }

  return pairs;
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
