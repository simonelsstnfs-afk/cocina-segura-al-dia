import type { QueryClient } from "@tanstack/react-query";
import { signOutAccount } from "./auth-client";
import { reportClientTelemetry } from "./dev-telemetry";
import {
  SHOW_COOKING_CLEANING_DAYS,
  addDaysToDateKey,
  createDefaultKitchenConfig,
  createDefaultSuppliersState,
  createEmptyDraft,
  migrateCleaningChecks,
  normalizeBuffetOpening,
  normalizeFryers,
  normalizeJars,
  normalizeKitchenConfig,
  normalizePeriodicTasks,
  normalizeQuality,
  normalizeShowCookingCleaning,
  normalizeSuppliersState,
  parseIntervalDays,
  rollOverBuffetOpening,
  rollOverFryers,
  setPeriodicTaskLastDone,
  type DailyDraft,
  type FryerRecord,
  type JarsRecord,
  type PeriodicTasksMap,
  type QualityShift,
  type QualityShiftRecord,
  type SavedShiftRecord,
  type ShowCookingCleaningRecord,
} from "./appcc-data";
import {
  normalizeDailyArchiveRecord,
  type DailyArchiveRecord,
} from "./daily-archive";
import { normalizeOrdersDone } from "./kitchen-orders";
import {
  mergeSuppliersStateForNonAdmin,
  redactSuppliersStateForNonAdmin,
} from "./suppliers-data";
import { normalizeSchedule, type KitchenSchedule } from "./kitchen-schedule";
import {
  normalizeDismissedSuggestions,
  normalizeManualReminders,
  rollOverManualReminders,
  type ManualReminder,
} from "./reminders-engine";

export interface KitchenInfo {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  memberRole?: "admin" | "segundo" | undefined;
}

export interface KitchenMember {
  id: string;
  email: string;
  fullName: string;
  role: "admin" | "segundo";
  mustChangePassword: boolean;
  disabled: boolean;
  tempPasswordExpiresAt?: string | null | undefined;
  isOwner?: boolean | undefined;
  createdAt: string;
}

export type AccessEventType = "entrada" | "salida";

export interface KitchenAccessLog {
  id: string;
  userId: string;
  userLabel: string;
  eventType: AccessEventType;
  createdAt: string;
}

export interface KitchenRemoteState {
  draft: DailyDraft;
  history: SavedShiftRecord[];
  schedule: KitchenSchedule;
  updatedBy: string | null;
  updatedAt: string;
}

export function formatUserIdentity(user: {
  email?: string | null;
  fullName?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): string {
  const meta = user.user_metadata;
  const rawName =
    typeof user.fullName === "string" && user.fullName.trim()
      ? user.fullName
      : typeof meta?.["full_name"] === "string"
        ? meta["full_name"]
        : typeof meta?.["name"] === "string"
          ? meta["name"]
          : "";
  const name = rawName.trim();
  const email = (user.email ?? "").trim();
  if (name && email && name.toLowerCase() !== email.toLowerCase()) return `${name} (${email})`;
  return name || email || "Usuario";
}

function hydratePeriodicTasks(
  rawPeriodic: unknown,
  showCooking: ShowCookingCleaningRecord,
  jars: JarsRecord,
): PeriodicTasksMap {
  let periodic = normalizePeriodicTasks(rawPeriodic);
  if (showCooking.lastCleaning.trim() && !periodic["checkQuincenal:4"]) {
    periodic = setPeriodicTaskLastDone(
      periodic,
      "checkQuincenal:4",
      showCooking.lastCleaning,
      "",
      SHOW_COOKING_CLEANING_DAYS,
    );
  }
  if (jars.lastChange.trim() && !periodic["checkSemanal:5"]) {
    const interval = parseIntervalDays(jars.intervalDays) ?? 7;
    periodic = setPeriodicTaskLastDone(periodic, "checkSemanal:5", jars.lastChange, "", interval);
  }
  return periodic;
}

/** Updates a periodic task date and keeps matching legacy fields (`jars` / `showCookingCleaning`) in sync. */
export function applyPeriodicTaskLastDoneToDraft(
  draft: DailyDraft,
  key: string,
  lastDoneDate: string,
  actor: string,
  intervalDays: number,
  todayKey: string,
): DailyDraft {
  const cleanDate = lastDoneDate.trim();
  const nextPeriodic = setPeriodicTaskLastDone(
    draft.periodicTasks,
    key,
    cleanDate,
    actor,
    intervalDays,
  );
  const nextShowCooking =
    key === "checkQuincenal:4"
      ? {
          lastCleaning: cleanDate,
          nextCleaning: cleanDate ? addDaysToDateKey(cleanDate, intervalDays) : "",
        }
      : draft.showCookingCleaning;
  const nextJars = key === "checkSemanal:5" ? { ...draft.jars, lastChange: cleanDate } : draft.jars;
  return {
    ...draft,
    checks: { ...draft.checks, [key]: Boolean(todayKey && cleanDate === todayKey) },
    periodicTasks: nextPeriodic,
    showCookingCleaning: nextShowCooking,
    jars: nextJars,
  };
}

/** Updates `draft.jars` and mirrors changes (including clears) to `periodicTasks["checkSemanal:5"]`. */
export function applyJarsUpdateToDraft(
  draft: DailyDraft,
  nextJars: JarsRecord,
  actor: string,
  todayKey: string,
): DailyDraft {
  const interval = parseIntervalDays(nextJars.intervalDays) ?? 7;
  const cleanDate = nextJars.lastChange.trim();
  return {
    ...draft,
    jars: nextJars,
    checks: { ...draft.checks, "checkSemanal:5": Boolean(todayKey && cleanDate === todayKey) },
    periodicTasks: setPeriodicTaskLastDone(
      draft.periodicTasks,
      "checkSemanal:5",
      cleanDate,
      actor,
      interval,
    ),
  };
}

/** Updates `draft.showCookingCleaning` and mirrors changes (including clears) to `periodicTasks["checkQuincenal:4"]`. */
export function applyShowCookingUpdateToDraft(
  draft: DailyDraft,
  nextShowCooking: ShowCookingCleaningRecord,
  actor: string,
  todayKey: string,
): DailyDraft {
  const cleanDate = nextShowCooking.lastCleaning.trim();
  return {
    ...draft,
    showCookingCleaning: nextShowCooking,
    checks: { ...draft.checks, "checkQuincenal:4": Boolean(todayKey && cleanDate === todayKey) },
    periodicTasks: setPeriodicTaskLastDone(
      draft.periodicTasks,
      "checkQuincenal:4",
      cleanDate,
      actor,
      SHOW_COOKING_CLEANING_DAYS,
    ),
  };
}

export function normalizeDraftForDay(raw: unknown, todayKey: string): DailyDraft {
  if (!raw || typeof raw !== "object") return createEmptyDraft(todayKey);
  const parsed = raw as Partial<DailyDraft>;
  const jars = normalizeJars(parsed.jars);
  const showCookingCleaning = normalizeShowCookingCleaning(parsed.showCookingCleaning);
  const periodicTasks = hydratePeriodicTasks(parsed.periodicTasks, showCookingCleaning, jars);
  const manualReminders = normalizeManualReminders(parsed.manualReminders);
  const kitchenConfig = normalizeKitchenConfig(parsed.kitchenConfig);
  const suppliersState = normalizeSuppliersState(parsed.suppliersState);
  if (parsed.dateKey === todayKey) {
    return {
      dateKey: todayKey,
      checksVersion: 3,
      temps: parsed.temps ?? {},
      checks: migrateCleaningChecks(parsed.checks ?? {}, parsed.checksVersion),
      accion: parsed.accion ?? "",
      quien: parsed.quien ?? "",
      fotoNombre: parsed.fotoNombre ?? "",
      fotoDataUrl: parsed.fotoDataUrl ?? "",
      fryers: normalizeFryers(parsed.fryers),
      fryerLimit: parsed.fryerLimit ?? "20",
      jars,
      quality: normalizeQuality(parsed.quality),
      showCookingCleaning,
      buffetOpening: normalizeBuffetOpening(parsed.buffetOpening),
      ordersDone: normalizeOrdersDone(parsed.ordersDone),
      periodicTasks,
      manualReminders,
      dismissedSuggestions: normalizeDismissedSuggestions(parsed.dismissedSuggestions),
      kitchenConfig,
      suppliersState,
    };
  }
  return {
    ...createEmptyDraft(todayKey),
    fryers: rollOverFryers(normalizeFryers(parsed.fryers)),
    fryerLimit: parsed.fryerLimit ?? "20",
    jars,
    showCookingCleaning,
    buffetOpening: rollOverBuffetOpening(normalizeBuffetOpening(parsed.buffetOpening)),
    ordersDone: {},
    periodicTasks,
    manualReminders: rollOverManualReminders(manualReminders),
    dismissedSuggestions: [],
    kitchenConfig,
    suppliersState,
  };
}

export function normalizeHistoryList(raw: unknown): SavedShiftRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx) => {
      const turno = item["turno"] === "tarde" || item["turno"] === "cierre" ? item["turno"] : "manana";
      const record: SavedShiftRecord = {
        id: typeof item["id"] === "string" ? item["id"] : `legacy-${idx}`,
        fecha: typeof item["fecha"] === "string" ? item["fecha"] : "",
        fechaIso: typeof item["fechaIso"] === "string" ? item["fechaIso"] : "",
        turno,
        quien: typeof item["quien"] === "string" ? item["quien"] : "Sin nombre",
        accion: typeof item["accion"] === "string" ? item["accion"] : "",
        progreso: typeof item["progreso"] === "string" ? item["progreso"] : "0%",
        fueraDeRango: Array.isArray(item["fueraDeRango"]) ? item["fueraDeRango"].map(String) : [],
        tieneFoto: Boolean(item["tieneFoto"]),
        fotoNombre: typeof item["fotoNombre"] === "string" ? item["fotoNombre"] : "",
        fryers: Array.isArray(item["fryers"]) ? normalizeFryers(item["fryers"]) : [],
        fryerLimit: typeof item["fryerLimit"] === "string" ? item["fryerLimit"] : "",
      };
      if (typeof item["fotoDataUrl"] === "string" && item["fotoDataUrl"].trim()) {
        record.fotoDataUrl = item["fotoDataUrl"];
      }
      if (item["jars"] !== undefined) record.jars = normalizeJars(item["jars"]);
      if (item["quality"] !== undefined) record.quality = normalizeQuality(item["quality"]);
      if (item["buffetOpening"] !== undefined) {
        record.buffetOpening = normalizeBuffetOpening(item["buffetOpening"]);
      }
      if (item["showCookingCleaning"] !== undefined) {
        record.showCookingCleaning = normalizeShowCookingCleaning(item["showCookingCleaning"]);
      }
      if (item["periodicTasks"] !== undefined) {
        record.periodicTasks = normalizePeriodicTasks(item["periodicTasks"]);
      }
      if (item["temps"] && typeof item["temps"] === "object" && !Array.isArray(item["temps"])) {
        const cleanTemps: Record<string, string> = {};
        for (const [tk, tv] of Object.entries(item["temps"] as Record<string, unknown>)) {
          if (typeof tv === "string" && tv.trim() !== "") cleanTemps[tk] = tv.trim();
        }
        if (Object.keys(cleanTemps).length > 0) record.temps = cleanTemps;
      }
      if (item["checks"] && typeof item["checks"] === "object" && !Array.isArray(item["checks"])) {
        const cleanChecks: Record<string, boolean> = {};
        for (const [ck, cv] of Object.entries(item["checks"] as Record<string, unknown>)) {
          if (cv === true) cleanChecks[ck] = true;
        }
        if (Object.keys(cleanChecks).length > 0) record.checks = cleanChecks;
      }
      if (typeof item["cuenta"] === "string" && item["cuenta"].trim()) {
        record.cuenta = item["cuenta"].trim();
      }
      return record;
    });
}

export class KitchenSyncConflictError extends Error {
  constructor(message = "Conflicto de sincronización: la cocina cambió en el servidor.") {
    super(message);
    this.name = "KitchenSyncConflictError";
  }
}

export function mergeShiftHistories(
  remote: ReadonlyArray<SavedShiftRecord>,
  local: ReadonlyArray<SavedShiftRecord>,
): SavedShiftRecord[] {
  const seen = new Set(remote.map((r) => r.id));
  const merged = [...remote];
  for (const item of local) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

function mergeRecordByKey<T>(
  remote: Record<string, T>,
  local: Record<string, T>,
  base: Record<string, T> | undefined,
  isMeaningful: (val: T | undefined) => boolean,
): Record<string, T> {
  const out: Record<string, T> = { ...remote };
  const keys = new Set([
    ...Object.keys(remote),
    ...Object.keys(local),
    ...(base ? Object.keys(base) : []),
  ]);
  for (const key of keys) {
    const lVal = local[key];
    const rVal = remote[key];
    if (base) {
      const bVal = base[key];
      if (lVal !== bVal) {
        if (lVal === undefined) {
          delete out[key];
        } else {
          out[key] = lVal;
        }
      } else if (rVal === undefined) {
        delete out[key];
      } else {
        out[key] = rVal;
      }
    } else if (isMeaningful(lVal)) {
      out[key] = lVal as T;
    }
  }
  return out;
}

function pickString3Way(remote: string, local: string, base: string | undefined): string {
  if (base !== undefined) {
    return local !== base ? local : remote;
  }
  return local.trim() ? local : remote;
}

function mergeFryersList(
  remote: ReadonlyArray<FryerRecord>,
  local: ReadonlyArray<FryerRecord>,
  base: ReadonlyArray<FryerRecord> | undefined,
): FryerRecord[] {
  const remoteMap = new Map(remote.map((f) => [f.id, f]));
  const baseMap = new Map((base ?? []).map((f) => [f.id, f]));
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  for (const f of remote) {
    if (!seen.has(f.id)) {
      seen.add(f.id);
      orderedIds.push(f.id);
    }
  }
  for (const f of local) {
    if (!seen.has(f.id)) {
      seen.add(f.id);
      orderedIds.push(f.id);
    }
  }

  const localMap = new Map(local.map((f) => [f.id, f]));
  const merged: FryerRecord[] = [];
  for (const id of orderedIds) {
    const r = remoteMap.get(id);
    const l = localMap.get(id);
    const b = baseMap.get(id);
    if (!r) {
      if (l) merged.push(l);
      continue;
    }
    if (!l) {
      if (!b) merged.push(r);
      continue;
    }
    if (b) {
      merged.push({
        id,
        name: l.name !== b.name ? l.name : r.name,
        filtered: l.filtered !== b.filtered ? l.filtered : r.filtered,
        polars: l.polars !== b.polars ? l.polars : r.polars,
        lastChange: l.lastChange !== b.lastChange ? l.lastChange : r.lastChange,
        nextChange: l.nextChange !== b.nextChange ? l.nextChange : r.nextChange,
      });
    } else {
      merged.push({
        id,
        name: l.name.trim() ? l.name : r.name,
        filtered: l.filtered || r.filtered,
        polars: l.polars.trim() ? l.polars : r.polars,
        lastChange: l.lastChange.trim() ? l.lastChange : r.lastChange,
        nextChange: l.nextChange.trim() ? l.nextChange : r.nextChange,
      });
    }
  }
  return merged;
}

function mergeManualRemindersList(
  remote: ReadonlyArray<ManualReminder>,
  local: ReadonlyArray<ManualReminder>,
  base: ReadonlyArray<ManualReminder> | undefined,
): ManualReminder[] {
  const remoteMap = new Map(remote.map((r) => [r.id, r]));
  const localMap = new Map(local.map((r) => [r.id, r]));
  const baseMap = new Map((base ?? []).map((r) => [r.id, r]));
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  for (const r of [...local, ...remote]) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      orderedIds.push(r.id);
    }
  }
  const out: ManualReminder[] = [];
  for (const id of orderedIds) {
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    const b = baseMap.get(id);
    if (l && r) {
      if (b) {
        out.push(l.done !== b.done || l.title !== b.title || l.detail !== b.detail ? l : r);
      } else {
        out.push(l.done ? l : r);
      }
    } else if (l && !r) {
      if (!b) out.push(l);
    } else if (r && !l) {
      if (!b) out.push(r);
    }
  }
  return out;
}

function mergeQualityShiftRow(
  r: QualityShiftRecord,
  l: QualityShiftRecord,
  b: QualityShiftRecord | undefined,
): QualityShiftRecord {
  const mergedCustom = mergeRecordByKey<boolean>(
    r.customChecks ?? {},
    l.customChecks ?? {},
    b?.customChecks,
    (v) => Boolean(v),
  );
  const pickBool = (rv: boolean, lv: boolean, bv: boolean | undefined): boolean =>
    bv !== undefined ? (lv !== bv ? lv : rv) : lv || rv;
  return {
    coldTemp: pickString3Way(r.coldTemp, l.coldTemp, b?.coldTemp),
    hotTemp: pickString3Way(r.hotTemp, l.hotTemp, b?.hotTemp),
    customerFood: pickBool(r.customerFood, l.customerFood, b?.customerFood),
    staffFood: pickBool(r.staffFood, l.staffFood, b?.staffFood),
    buffetSetup: pickBool(r.buffetSetup, l.buffetSetup, b?.buffetSetup),
    ...(Object.keys(mergedCustom).length > 0 ? { customChecks: mergedCustom } : {}),
  };
}

/**
 * Merges a remote `DailyDraft` and a local `DailyDraft` for `todayKey` so concurrent edits
 * across devices preserve independent field changes instead of overwriting one another.
 */
export function mergeDailyDrafts(
  remoteRaw: DailyDraft,
  localRaw: DailyDraft,
  todayKey: string,
  baseRaw?: DailyDraft,
): DailyDraft {
  const remote = normalizeDraftForDay(remoteRaw, todayKey);
  const local = normalizeDraftForDay(localRaw, todayKey);
  const base =
    baseRaw && baseRaw.dateKey === todayKey ? normalizeDraftForDay(baseRaw, todayKey) : undefined;

  const qualityShifts: QualityShift[] = ["manana", "tarde", "noche"];
  const quality = { ...remote.quality };
  for (const s of qualityShifts) {
    quality[s] = mergeQualityShiftRow(remote.quality[s], local.quality[s], base?.quality[s]);
  }

  const periodicTasks = mergeRecordByKey(
    remote.periodicTasks ?? {},
    local.periodicTasks ?? {},
    base?.periodicTasks,
    (val) => Boolean(val && val.lastDoneDate),
  );
  if (base?.periodicTasks) {
    for (const key of Object.keys(periodicTasks)) {
      const rItem = remote.periodicTasks?.[key];
      const lItem = local.periodicTasks?.[key];
      const bItem = base.periodicTasks[key];
      if (
        rItem &&
        lItem &&
        JSON.stringify(lItem) === JSON.stringify(bItem) &&
        JSON.stringify(rItem) !== JSON.stringify(bItem)
      ) {
        periodicTasks[key] = rItem;
      }
    }
  }

  const mergedBuffet = {
    season: base
      ? local.buffetOpening.season !== base.buffetOpening.season
        ? local.buffetOpening.season
        : remote.buffetOpening.season
      : local.buffetOpening.season !== "verano"
        ? local.buffetOpening.season
        : remote.buffetOpening.season,
    poolBarOk: base
      ? local.buffetOpening.poolBarOk !== base.buffetOpening.poolBarOk
        ? local.buffetOpening.poolBarOk
        : remote.buffetOpening.poolBarOk
      : local.buffetOpening.poolBarOk || remote.buffetOpening.poolBarOk,
    lunchOk: base
      ? local.buffetOpening.lunchOk !== base.buffetOpening.lunchOk
        ? local.buffetOpening.lunchOk
        : remote.buffetOpening.lunchOk
      : local.buffetOpening.lunchOk || remote.buffetOpening.lunchOk,
    dinnerOk: base
      ? local.buffetOpening.dinnerOk !== base.buffetOpening.dinnerOk
        ? local.buffetOpening.dinnerOk
        : remote.buffetOpening.dinnerOk
      : local.buffetOpening.dinnerOk || remote.buffetOpening.dinnerOk,
    staffBreakfastOk: base
      ? local.buffetOpening.staffBreakfastOk !== base.buffetOpening.staffBreakfastOk
        ? local.buffetOpening.staffBreakfastOk
        : remote.buffetOpening.staffBreakfastOk
      : local.buffetOpening.staffBreakfastOk || remote.buffetOpening.staffBreakfastOk,
    staffLunchOk: base
      ? local.buffetOpening.staffLunchOk !== base.buffetOpening.staffLunchOk
        ? local.buffetOpening.staffLunchOk
        : remote.buffetOpening.staffLunchOk
      : local.buffetOpening.staffLunchOk || remote.buffetOpening.staffLunchOk,
    staffDinnerOk: base
      ? local.buffetOpening.staffDinnerOk !== base.buffetOpening.staffDinnerOk
        ? local.buffetOpening.staffDinnerOk
        : remote.buffetOpening.staffDinnerOk
      : local.buffetOpening.staffDinnerOk || remote.buffetOpening.staffDinnerOk,
  };

  const dismissedSet = new Set([
    ...(remote.dismissedSuggestions ?? []),
    ...(local.dismissedSuggestions ?? []),
  ]);

  const defaultConfigJson = JSON.stringify(createDefaultKitchenConfig());
  const defaultSuppliersJson = JSON.stringify(createDefaultSuppliersState());

  const kitchenConfig = base
    ? JSON.stringify(local.kitchenConfig) !== JSON.stringify(base.kitchenConfig)
      ? local.kitchenConfig
      : remote.kitchenConfig
    : JSON.stringify(local.kitchenConfig) !== defaultConfigJson
      ? local.kitchenConfig
      : remote.kitchenConfig;
  const suppliersState = base
    ? JSON.stringify(local.suppliersState) !== JSON.stringify(base.suppliersState)
      ? local.suppliersState
      : remote.suppliersState
    : JSON.stringify(local.suppliersState) !== defaultSuppliersJson
      ? local.suppliersState
      : remote.suppliersState;

  return {
    dateKey: todayKey,
    checksVersion: 3,
    temps: mergeRecordByKey<string>(
      remote.temps,
      local.temps,
      base?.temps,
      (v) => typeof v === "string" && v.trim() !== "",
    ),
    checks: mergeRecordByKey<boolean>(
      remote.checks,
      local.checks,
      base?.checks,
      (v) => Boolean(v),
    ),
    accion: pickString3Way(remote.accion, local.accion, base?.accion),
    quien: pickString3Way(remote.quien, local.quien, base?.quien),
    fotoNombre: pickString3Way(remote.fotoNombre, local.fotoNombre, base?.fotoNombre),
    fotoDataUrl: pickString3Way(remote.fotoDataUrl, local.fotoDataUrl, base?.fotoDataUrl),
    fryers: mergeFryersList(remote.fryers, local.fryers, base?.fryers),
    fryerLimit: pickString3Way(remote.fryerLimit, local.fryerLimit, base?.fryerLimit),
    jars: {
      lastChange: pickString3Way(remote.jars.lastChange, local.jars.lastChange, base?.jars.lastChange),
      intervalDays: pickString3Way(
        remote.jars.intervalDays,
        local.jars.intervalDays,
        base?.jars.intervalDays,
      ),
    },
    quality,
    showCookingCleaning: {
      lastCleaning: pickString3Way(
        remote.showCookingCleaning.lastCleaning,
        local.showCookingCleaning.lastCleaning,
        base?.showCookingCleaning.lastCleaning,
      ),
      nextCleaning: pickString3Way(
        remote.showCookingCleaning.nextCleaning,
        local.showCookingCleaning.nextCleaning,
        base?.showCookingCleaning.nextCleaning,
      ),
    },
    buffetOpening: mergedBuffet,
    ordersDone: mergeRecordByKey<boolean>(
      remote.ordersDone ?? {},
      local.ordersDone ?? {},
      base?.ordersDone,
      (v) => Boolean(v),
    ),
    periodicTasks,
    manualReminders: mergeManualRemindersList(
      remote.manualReminders ?? [],
      local.manualReminders ?? [],
      base?.manualReminders,
    ),
    dismissedSuggestions: Array.from(dismissedSet),
    ...(kitchenConfig ? { kitchenConfig } : {}),
    ...(suppliersState ? { suppliersState } : {}),
  };
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body?.error === "string" && body.error.trim()) return body.error;
  } catch {
    // Ignore parse error
  }
  return fallback;
}

export async function fetchUserKitchen(): Promise<KitchenInfo | null> {
  const res = await fetch("/api/kitchen", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo cargar la cocina."));
  }
  const data = (await res.json()) as { kitchen?: KitchenInfo | null };
  return data.kitchen ?? null;
}

export async function fetchKitchenById(kitchenId: string): Promise<KitchenInfo | null> {
  const res = await fetch(`/api/kitchen/${encodeURIComponent(kitchenId)}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo consultar la cocina."));
  }
  const data = (await res.json()) as { kitchen?: KitchenInfo | null };
  return data.kitchen ?? null;
}

export function isKitchenMainAdmin(kitchen: KitchenInfo | null, userId: string): boolean {
  if (!kitchen) return false;
  if (kitchen.memberRole) return kitchen.memberRole === "admin";
  return kitchen.createdBy === userId;
}

/** Redacts admin-only pricing/economic fields from a `DailyDraft` for non-admin reads. */
export function sanitizeDraftForNonAdminRead(draft: DailyDraft): DailyDraft {
  if (!draft.suppliersState) return draft;
  return {
    ...draft,
    suppliersState: redactSuppliersStateForNonAdmin(normalizeSuppliersState(draft.suppliersState)),
  };
}

/**
 * Reconciles a `DailyDraft` submitted by a non-admin (`segundo`):
 * locks customization settings (`kitchenConfig`, `fryerLimit`, fryer equipment list/names,
 * `jars.intervalDays`, `buffetOpening.season`) and merges `suppliersState` without pricing access.
 */
export function reconcileNonAdminDraftUpdate(
  existing: DailyDraft,
  incoming: DailyDraft,
): DailyDraft {
  const { kitchenConfig: _ignoredConfig, ...incomingRest } = incoming;
  const incomingByFryerId = new Map(incoming.fryers.map((f) => [f.id, f]));
  const reconciledFryers = existing.fryers.map((exFryer) => {
    const inc = incomingByFryerId.get(exFryer.id);
    if (!inc) return exFryer;
    return {
      ...exFryer,
      filtered: inc.filtered,
      polars: inc.polars,
      lastChange: inc.lastChange,
      nextChange: inc.nextChange,
    };
  });

  const mergedSuppliers = mergeSuppliersStateForNonAdmin(
    normalizeSuppliersState(existing.suppliersState),
    normalizeSuppliersState(incoming.suppliersState),
  );

  return {
    ...incomingRest,
    ...(existing.kitchenConfig ? { kitchenConfig: existing.kitchenConfig } : {}),
    fryerLimit: existing.fryerLimit,
    fryers: reconciledFryers,
    jars: {
      ...incoming.jars,
      intervalDays: existing.jars.intervalDays,
    },
    buffetOpening: {
      ...incoming.buffetOpening,
      season: existing.buffetOpening.season,
    },
    suppliersState: mergedSuppliers,
  };
}

export async function logKitchenAccess(
  kitchenId: string,
  _userId: string,
  userLabel: string,
  eventType: AccessEventType,
): Promise<void> {
  await fetch(`/api/kitchen/${encodeURIComponent(kitchenId)}/access-logs`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userLabel, eventType }),
    keepalive: eventType === "salida",
  });
}

export async function fetchKitchenAccessLogs(kitchenId: string): Promise<KitchenAccessLog[]> {
  const res = await fetch(`/api/kitchen/${encodeURIComponent(kitchenId)}/access-logs`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { logs?: KitchenAccessLog[] };
  return Array.isArray(data.logs) ? data.logs : [];
}

export async function createSharedKitchen(
  name: string,
  _userId: string,
  initial: { draft: DailyDraft; history: SavedShiftRecord[]; schedule: KitchenSchedule },
): Promise<KitchenInfo> {
  const res = await fetch("/api/kitchen", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, initial }),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo crear la cocina compartida."));
  }
  const data = (await res.json()) as { kitchen?: KitchenInfo };
  if (!data.kitchen) throw new Error("Cocina creada, pero no se pudo cargar.");
  return data.kitchen;
}

export async function joinSharedKitchen(code: string): Promise<KitchenInfo> {
  const res = await fetch("/api/kitchen/join", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: code.trim().toUpperCase() }),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se encontró la cocina con ese código."));
  }
  const data = (await res.json()) as { kitchen?: KitchenInfo };
  if (!data.kitchen) throw new Error("No se encontró la cocina con ese código.");
  return data.kitchen;
}

export async function fetchKitchenState(
  kitchenId: string,
  todayKey: string,
): Promise<KitchenRemoteState | null> {
  const res = await fetch(
    `/api/kitchen/${encodeURIComponent(kitchenId)}/state?day=${encodeURIComponent(todayKey)}`,
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo leer el estado de la cocina."));
  }
  const data = (await res.json()) as {
    state?: {
      draft: unknown;
      history: unknown;
      schedule: unknown;
      updatedBy: string | null;
      updatedAt: string;
    } | null;
  };
  if (!data.state) return null;
  return {
    draft: normalizeDraftForDay(data.state.draft, todayKey),
    history: normalizeHistoryList(data.state.history),
    schedule: normalizeSchedule(data.state.schedule),
    updatedBy: data.state.updatedBy,
    updatedAt: data.state.updatedAt,
  };
}

export async function uploadIncidentPhoto(
  kitchenId: string,
  fileName: string,
  dataUrl: string,
): Promise<{ url: string; fileName: string }> {
  let res: Response;
  try {
    res = await fetch("/api/uploads", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kitchenId, fileName, dataUrl }),
    });
  } catch (err) {
    reportClientTelemetry({
      level: "error",
      category: "upload_photo_error",
      message: err instanceof Error ? err.message : "Error de red al subir foto",
      stack: err instanceof Error ? err.stack : undefined,
    });
    throw err;
  }
  if (!res.ok) {
    const message = await readApiError(res, "No se pudo subir la foto de incidencia.");
    reportClientTelemetry({
      level: "error",
      category: "upload_photo_error",
      message,
      meta: { status: res.status },
    });
    throw new Error(message);
  }
  const data = (await res.json()) as { url?: string; fileName?: string };
  if (!data.url) {
    reportClientTelemetry({
      level: "error",
      category: "upload_photo_error",
      message: "Respuesta inválida al guardar la foto.",
      meta: { status: res.status },
    });
    throw new Error("Respuesta inválida al guardar la foto.");
  }
  return { url: data.url, fileName: data.fileName || fileName };
}

export async function saveKitchenState(
  kitchenId: string,
  _userId: string,
  payload: { draft?: DailyDraft; history?: SavedShiftRecord[]; schedule?: KitchenSchedule },
  options?: { expectedUpdatedAt?: string | undefined; keepalive?: boolean | undefined },
): Promise<string> {
  let preparedDraft = payload.draft;
  let preparedHistory = payload.history;

  // Promote any offline Base64 incident photo to server disk (/api/uploads/...)
  if (preparedDraft?.fotoDataUrl?.startsWith("data:image/")) {
    const uploaded = await uploadIncidentPhoto(
      kitchenId,
      preparedDraft.fotoNombre || "incidencia.jpg",
      preparedDraft.fotoDataUrl,
    );
    const oldDataUrl = preparedDraft.fotoDataUrl;
    preparedDraft = { ...preparedDraft, fotoDataUrl: uploaded.url };
    if (preparedHistory) {
      preparedHistory = preparedHistory.map((item) =>
        item.fotoDataUrl === oldDataUrl ? { ...item, fotoDataUrl: uploaded.url } : item,
      );
    }
  }

  if (preparedHistory?.some((item) => item.fotoDataUrl?.startsWith("data:image/"))) {
    preparedHistory = await Promise.all(
      preparedHistory.map(async (item) => {
        if (!item.fotoDataUrl || !item.fotoDataUrl.startsWith("data:image/")) return item;
        const uploaded = await uploadIncidentPhoto(
          kitchenId,
          item.fotoNombre || "incidencia.jpg",
          item.fotoDataUrl,
        );
        return { ...item, fotoDataUrl: uploaded.url };
      }),
    );
  }

  const res = await fetch(`/api/kitchen/${encodeURIComponent(kitchenId)}/state`, {
    method: "PUT",
    credentials: "include",
    headers: { "content-type": "application/json" },
    ...(options?.keepalive ? { keepalive: true } : {}),
    body: JSON.stringify({
      ...(preparedDraft !== undefined ? { draft: preparedDraft } : {}),
      ...(preparedHistory !== undefined ? { history: preparedHistory } : {}),
      ...(payload.schedule !== undefined ? { schedule: payload.schedule } : {}),
      ...(options?.expectedUpdatedAt ? { expectedUpdatedAt: options.expectedUpdatedAt } : {}),
    }),
  });

  if (res.status === 409) {
    throw new KitchenSyncConflictError();
  }
  if (!res.ok) {
    throw new Error(await readApiError(res, "Error al guardar el estado compartido."));
  }
  const data = (await res.json()) as { updatedAt?: string };
  return data.updatedAt ?? new Date().toISOString();
}

export async function fetchKitchenMembers(kitchenId: string): Promise<KitchenMember[]> {
  const res = await fetch(`/api/kitchen/${encodeURIComponent(kitchenId)}/members`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo cargar la lista de usuarios."));
  }
  const data = (await res.json()) as { members?: KitchenMember[] };
  return Array.isArray(data.members) ? data.members : [];
}

export async function adminCreateKitchenMember(
  kitchenId: string,
  input: { fullName: string; email: string; password?: string | undefined },
): Promise<{ member: KitchenMember; temporaryPassword: string }> {
  const res = await fetch(`/api/kitchen/${encodeURIComponent(kitchenId)}/members`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo crear la cuenta del compañero."));
  }
  return (await res.json()) as { member: KitchenMember; temporaryPassword: string };
}

export async function adminResetMemberPassword(
  kitchenId: string,
  memberId: string,
  customPassword?: string,
): Promise<{ member: KitchenMember; temporaryPassword: string }> {
  const res = await fetch(
    `/api/kitchen/${encodeURIComponent(kitchenId)}/members/${encodeURIComponent(memberId)}/reset-password`,
    {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(customPassword ? { password: customPassword } : {}),
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo restablecer la contraseña."));
  }
  return (await res.json()) as { member: KitchenMember; temporaryPassword: string };
}

export async function adminUpdateKitchenMember(
  kitchenId: string,
  memberId: string,
  patch: { fullName?: string; role?: "admin" | "segundo"; disabled?: boolean },
): Promise<KitchenMember> {
  const res = await fetch(
    `/api/kitchen/${encodeURIComponent(kitchenId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo actualizar el usuario."));
  }
  const data = (await res.json()) as { member?: KitchenMember };
  if (!data.member) throw new Error("Respuesta inválida al actualizar el usuario.");
  return data.member;
}

export async function adminRemoveKitchenMember(
  kitchenId: string,
  memberId: string,
): Promise<void> {
  const res = await fetch(
    `/api/kitchen/${encodeURIComponent(kitchenId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "DELETE",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo expulsar al usuario."));
  }
}

export async function adminRotateInviteCode(kitchenId: string): Promise<string> {
  const res = await fetch(
    `/api/kitchen/${encodeURIComponent(kitchenId)}/invite-code/rotate`,
    {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo rotar el código de invitación."));
  }
  const data = (await res.json()) as { inviteCode?: string };
  if (!data.inviteCode) throw new Error("Respuesta inválida al rotar el código.");
  return data.inviteCode;
}

export async function fetchKitchenDailyRecords(
  kitchenId: string,
  range?: { from?: string | undefined; to?: string | undefined },
): Promise<{ dailyRecords: DailyArchiveRecord[]; shiftRecords: SavedShiftRecord[] }> {
  const params = new URLSearchParams();
  if (range?.from) params.set("from", range.from);
  if (range?.to) params.set("to", range.to);
  const qs = params.toString();
  const url = `/api/kitchen/${encodeURIComponent(kitchenId)}/daily-records${qs ? `?${qs}` : ""}`;
  const res = await fetch(url, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, "No se pudo cargar el histórico recopilado."));
  }
  const data = (await res.json()) as {
    dailyRecords?: unknown[];
    shiftRecords?: unknown[];
  };
  const dailyRecords = Array.isArray(data.dailyRecords)
    ? data.dailyRecords
        .map((entry) => normalizeDailyArchiveRecord(entry))
        .filter((item): item is DailyArchiveRecord => Boolean(item))
    : [];
  const shiftRecords = Array.isArray(data.shiftRecords)
    ? normalizeHistoryList(data.shiftRecords)
    : [];
  return { dailyRecords, shiftRecords };
}

export async function signOutCleanly(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.clear();
  await signOutAccount();
}