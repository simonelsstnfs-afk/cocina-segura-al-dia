import type { DailyDraft, SavedShiftRecord } from "./appcc-data";
import { createDefaultSchedule, normalizeSchedule, type KitchenSchedule } from "./kitchen-schedule";
import type { KitchenInfo } from "./kitchen-sync";

export const SCHEDULE_STORAGE_KEY = "appcc_schedule";
export const PENDING_SYNC_STORAGE_KEY = "appcc_pending_sync";
export const LAST_SYNCED_DRAFT_STORAGE_KEY = "appcc_last_synced_draft";
export const CACHED_KITCHEN_STORAGE_KEY = "appcc_cached_kitchen";
export const CACHED_USER_STORAGE_KEY = "appcc_cached_user";

export interface CachedUser {
  id: string;
  email: string;
  fullName: string;
  mustChangePassword?: boolean;
}

/** Reads and normalizes the locally cached chef schedule from `localStorage`. */
export function readLocalSchedule(): KitchenSchedule {
  if (typeof window === "undefined") return createDefaultSchedule();
  try {
    const raw = window.localStorage.getItem(SCHEDULE_STORAGE_KEY);
    if (raw) return normalizeSchedule(JSON.parse(raw));
  } catch {
    // Ignore malformed localStorage data
  }
  return createDefaultSchedule();
}

export interface LocalSaveResult {
  ok: boolean;
  quotaExceeded: boolean;
  strippedHistoryPhotos: boolean;
  strippedDraftPhoto: boolean;
}

/**
 * Strips heavy inline Base64 `fotoDataUrl` strings from historical shift records
 * to protect `localStorage` quota, while keeping lightweight `/api/uploads/...` URLs intact.
 */
export function stripHistoryPhotosForLocalCache(
  history: ReadonlyArray<SavedShiftRecord>,
): SavedShiftRecord[] {
  return history.map((record) => {
    if (!record.fotoDataUrl || !record.fotoDataUrl.startsWith("data:")) return record;
    const { fotoDataUrl: _omitted, ...rest } = record;
    return rest;
  });
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  const code = "code" in err ? Number((err as { code?: unknown }).code) : NaN;
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    code === 22 ||
    code === 1014
  );
}

/** Persists offline draft, shift history, and schedule to `localStorage` with quota-safe photo fallback. */
export function saveLocalCacheState(
  payload: {
    draft?: DailyDraft;
    history?: SavedShiftRecord[];
    schedule?: KitchenSchedule;
  },
  options?: { stripHistoryPhotos?: boolean },
): LocalSaveResult {
  const result: LocalSaveResult = {
    ok: true,
    quotaExceeded: false,
    strippedHistoryPhotos: false,
    strippedDraftPhoto: false,
  };
  if (typeof window === "undefined") {
    return { ...result, ok: false };
  }

  if (payload.schedule !== undefined) {
    try {
      window.localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(payload.schedule));
    } catch (err) {
      if (isQuotaError(err)) result.quotaExceeded = true;
      result.ok = false;
    }
  }

  if (payload.history !== undefined) {
    const shouldStrip = options?.stripHistoryPhotos ?? true;
    const preStripped = shouldStrip
      ? stripHistoryPhotosForLocalCache(payload.history)
      : payload.history;
    if (shouldStrip) {
      result.strippedHistoryPhotos = preStripped.some(
        (rec, idx) => Boolean(payload.history?.[idx]?.fotoDataUrl) && !rec.fotoDataUrl,
      );
    }
    try {
      window.localStorage.setItem("appcc", JSON.stringify(preStripped));
    } catch (err) {
      if (isQuotaError(err)) result.quotaExceeded = true;
      if (!shouldStrip) {
        try {
          window.localStorage.setItem(
            "appcc",
            JSON.stringify(stripHistoryPhotosForLocalCache(payload.history)),
          );
          result.strippedHistoryPhotos = true;
        } catch {
          result.ok = false;
        }
      } else {
        result.ok = false;
      }
    }
  }

  if (payload.draft !== undefined) {
    try {
      window.localStorage.setItem("appcc_draft", JSON.stringify(payload.draft));
    } catch (err) {
      if (isQuotaError(err)) result.quotaExceeded = true;
      if (payload.draft.fotoDataUrl && payload.draft.fotoDataUrl.startsWith("data:")) {
        try {
          window.localStorage.setItem(
            "appcc_draft",
            JSON.stringify({ ...payload.draft, fotoDataUrl: "" }),
          );
          result.strippedDraftPhoto = true;
        } catch {
          result.ok = false;
        }
      } else {
        result.ok = false;
      }
    }
  }

  return result;
}

/** Reads whether this user has un-uploaded offline edits stored locally. */
export function readPendingSyncFlag(userId: string): boolean {
  if (typeof window === "undefined" || !userId) return false;
  try {
    return window.localStorage.getItem(`${PENDING_SYNC_STORAGE_KEY}:${userId}`) === "1";
  } catch {
    return false;
  }
}

/** Persists or clears this user's pending-offline-sync flag in `localStorage`. */
export function writePendingSyncFlag(userId: string, pending: boolean): void {
  if (typeof window === "undefined" || !userId) return;
  const key = `${PENDING_SYNC_STORAGE_KEY}:${userId}`;
  try {
    if (pending) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

/** Reads cached kitchen metadata for offline startup resilience. */
export function readCachedKitchen(userId: string): KitchenInfo | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = window.localStorage.getItem(`${CACHED_KITCHEN_STORAGE_KEY}:${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KitchenInfo>;
    if (
      typeof parsed?.id === "string" &&
      parsed.id &&
      typeof parsed.name === "string" &&
      typeof parsed.createdBy === "string"
    ) {
      return {
        id: parsed.id,
        name: parsed.name,
        inviteCode: typeof parsed.inviteCode === "string" ? parsed.inviteCode : "",
        createdBy: parsed.createdBy,
        ...(parsed.memberRole === "admin" || parsed.memberRole === "segundo"
          ? { memberRole: parsed.memberRole }
          : {}),
      };
    }
  } catch {
    // Ignore corrupt cache
  }
  return null;
}

/** Persists or clears cached kitchen metadata in `localStorage`. */
export function writeCachedKitchen(userId: string, kitchen: KitchenInfo | null): void {
  if (typeof window === "undefined" || !userId) return;
  const key = `${CACHED_KITCHEN_STORAGE_KEY}:${userId}`;
  try {
    if (kitchen) {
      window.localStorage.setItem(key, JSON.stringify(kitchen));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

/** Reads cached authenticated user metadata for offline PWA startup. */
export function readCachedUser(): CachedUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHED_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUser>;
    if (typeof parsed?.id === "string" && parsed.id && typeof parsed.email === "string") {
      return {
        id: parsed.id,
        email: parsed.email,
        fullName: typeof parsed.fullName === "string" ? parsed.fullName : "",
        ...(typeof parsed.mustChangePassword === "boolean"
          ? { mustChangePassword: parsed.mustChangePassword }
          : {}),
      };
    }
  } catch {
    // Ignore corrupt cache
  }
  return null;
}

/** Persists or clears cached authenticated user metadata in `localStorage`. */
export function writeCachedUser(user: CachedUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      window.localStorage.setItem(CACHED_USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(CACHED_USER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/** Reads the last server-confirmed draft snapshot used as 3-way merge base across reloads. */
export function readLastSyncedDraft(): unknown | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_SYNCED_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Persists the last server-confirmed draft snapshot, stripping inline Base64 photos to save quota. */
export function writeLastSyncedDraft(draft: DailyDraft | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!draft) {
      window.localStorage.removeItem(LAST_SYNCED_DRAFT_STORAGE_KEY);
      return;
    }
    const safeDraft =
      draft.fotoDataUrl && draft.fotoDataUrl.startsWith("data:")
        ? { ...draft, fotoDataUrl: "" }
        : draft;
    window.localStorage.setItem(LAST_SYNCED_DRAFT_STORAGE_KEY, JSON.stringify(safeDraft));
  } catch {
    // Ignore quota / storage errors for non-critical merge base
  }
}

/**
 * Purges all cached user, kitchen, draft, history, schedule, and pending-sync entries
 * on sign-out so shared kitchen devices never leak operational or economic data across accounts.
 */
export function clearAllLocalSessionCaches(): void {
  if (typeof window === "undefined") return;
  const staticKeys = [
    "appcc",
    "appcc_draft",
    SCHEDULE_STORAGE_KEY,
    LAST_SYNCED_DRAFT_STORAGE_KEY,
    CACHED_USER_STORAGE_KEY,
  ];
  try {
    for (const key of staticKeys) {
      window.localStorage.removeItem(key);
    }
    const dynamicKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith(`${PENDING_SYNC_STORAGE_KEY}:`) ||
          k.startsWith(`${CACHED_KITCHEN_STORAGE_KEY}:`))
      ) {
        dynamicKeys.push(k);
      }
    }
    for (const key of dynamicKeys) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
  try {
    window.sessionStorage.removeItem("appcc_pending_invite");
  } catch {
    // Ignore sessionStorage errors
  }
}
