import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { reportClientTelemetry } from "@/lib/dev-telemetry";
import {
  createEmptyDraft,
  getLocalDateKey,
  type DailyDraft,
  type SavedShiftRecord,
} from "@/lib/appcc-data";
import { createDefaultSchedule, normalizeSchedule, type KitchenSchedule } from "@/lib/kitchen-schedule";
import {
  readCachedKitchen,
  readLastSyncedDraft,
  readLocalSchedule,
  readPendingSyncFlag,
  saveLocalCacheState,
  writeCachedKitchen,
  writeLastSyncedDraft,
  writePendingSyncFlag,
} from "@/lib/offline-cache";
import {
  adminRotateInviteCode,
  createSharedKitchen,
  fetchKitchenAccessLogs,
  fetchKitchenState,
  fetchUserKitchen,
  isKitchenMainAdmin,
  joinSharedKitchen,
  KitchenSyncConflictError,
  logKitchenAccess,
  mergeDailyDrafts,
  mergeShiftHistories,
  normalizeDraftForDay,
  normalizeHistoryList,
  saveKitchenState,
  uploadIncidentPhoto,
  type KitchenAccessLog,
  type KitchenInfo,
} from "@/lib/kitchen-sync";

const HISTORY_STORAGE_KEY = "appcc";
const DRAFT_STORAGE_KEY = "appcc_draft";
const PENDING_INVITE_KEY = "appcc_pending_invite";

function formatFechaTextoEs(date: Date): string {
  const rawDate = date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return rawDate.charAt(0).toUpperCase() + rawDate.slice(1);
}

function readLocalFallback(todayKey: string): {
  draft: DailyDraft;
  history: SavedShiftRecord[];
  hasData: boolean;
} {
  let draft = createEmptyDraft(todayKey);
  let history: SavedShiftRecord[] = [];
  let hasData = false;
  try {
    const rawDraft = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (rawDraft) {
      draft = normalizeDraftForDay(JSON.parse(rawDraft), todayKey);
      hasData = true;
    }
    const rawHistory = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (rawHistory) {
      history = normalizeHistoryList(JSON.parse(rawHistory));
      if (history.length > 0) hasData = true;
    }
  } catch {
    // Ignore corrupt local storage
  }
  return { draft, history, hasData };
}

export function useSharedKitchen(userId: string, userIdentity: string) {
  const [todayKey, setTodayKey] = useState("");
  const [fechaTexto, setFechaTexto] = useState("");
  const [kitchen, setKitchen] = useState<KitchenInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraftState] = useState<DailyDraft>(() => createEmptyDraft(""));
  const [history, setHistory] = useState<SavedShiftRecord[]>([]);
  const [schedule, setScheduleState] = useState<KitchenSchedule>(() => createDefaultSchedule());
  const [syncState, setSyncState] = useState<"ok" | "saving" | "error">("ok");
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [hasPendingOfflineChanges, setHasPendingOfflineChanges] = useState<boolean>(() =>
    readPendingSyncFlag(userId),
  );
  const [pendingCode, setPendingCode] = useState("");
  const [hasLocalData, setHasLocalData] = useState(false);
  const [accessLogs, setAccessLogs] = useState<KitchenAccessLog[]>([]);
  const isMainAdmin = isKitchenMainAdmin(kitchen, userId);

  const todayKeyRef = useRef("");
  const lastSavedAtRef = useRef("");
  const lastSyncedDraftRef = useRef<DailyDraft | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const mutationVersionRef = useRef(0);
  const savedVersionRef = useRef(0);
  const saveInFlightRef = useRef<Promise<boolean> | null>(null);
  const kitchenRef = useRef<KitchenInfo | null>(null);
  kitchenRef.current = kitchen;
  const quotaWarnedRef = useRef(false);
  const loggedEntryKitchenRef = useRef<string | null>(null);
  const latestRef = useRef({ draft, schedule, history });

  const setPendingOffline = useCallback(
    (next: boolean) => {
      setHasPendingOfflineChanges(next);
      writePendingSyncFlag(userId, next);
    },
    [userId],
  );

  const persistLocalBackup = useCallback(
    (payload: { draft?: DailyDraft; history?: SavedShiftRecord[]; schedule?: KitchenSchedule }) => {
      const res = saveLocalCacheState(payload, { stripHistoryPhotos: true });
      if (!res.ok) {
        reportClientTelemetry({
          level: "warn",
          category: "storage_quota",
          message: "Almacenamiento local lleno al guardar copia de seguridad",
        });
        if (!quotaWarnedRef.current) {
          quotaWarnedRef.current = true;
          toast.warning(
            "El almacenamiento del dispositivo está lleno. Libera espacio o sincroniza con el servidor.",
          );
        }
      } else if (res.quotaExceeded && res.strippedDraftPhoto) {
        reportClientTelemetry({
          level: "warn",
          category: "storage_quota",
          message: "Cuota local casi llena: copia local omitió la foto temporal",
        });
        if (!quotaWarnedRef.current) {
          quotaWarnedRef.current = true;
          toast.warning(
            "Memoria local casi llena: la copia local omitió la foto temporal para guardar el parte.",
          );
        }
      } else {
        quotaWarnedRef.current = false;
      }
    },
    [],
  );

  const saveWithConflictResolution = useCallback(
    async (
      targetKitchenId: string,
      payload: { draft?: DailyDraft; history?: SavedShiftRecord[]; schedule?: KitchenSchedule },
    ): Promise<string> => {
      try {
        const ts = await saveKitchenState(targetKitchenId, userId, payload, {
          expectedUpdatedAt: lastSavedAtRef.current || undefined,
        });
        lastSavedAtRef.current = ts;
        if (payload.draft) {
          lastSyncedDraftRef.current = payload.draft;
          writeLastSyncedDraft(payload.draft);
        }
        return ts;
      } catch (err) {
        if (!(err instanceof KitchenSyncConflictError)) {
          throw err;
        }
        reportClientTelemetry({
          level: "info",
          category: "sync_conflict_merged",
          message: "Conflicto de estado resuelto con merge 3-way",
        });
        const activeDay = todayKeyRef.current || getLocalDateKey(new Date());
        const remote = await fetchKitchenState(targetKitchenId, activeDay);
        if (!remote) {
          throw err;
        }

        const mergedDraft = payload.draft
          ? mergeDailyDrafts(
              remote.draft,
              payload.draft,
              activeDay,
              lastSyncedDraftRef.current ?? undefined,
            )
          : remote.draft;
        const mergedHistory = payload.history
          ? mergeShiftHistories(remote.history, payload.history)
          : remote.history;
        const mergedSchedule = payload.schedule ?? remote.schedule;

        latestRef.current = {
          draft: mergedDraft,
          history: mergedHistory,
          schedule: mergedSchedule,
        };
        setDraftState(mergedDraft);
        setHistory(mergedHistory);
        setScheduleState(mergedSchedule);
        lastSyncedDraftRef.current = remote.draft;
        persistLocalBackup({
          draft: mergedDraft,
          history: mergedHistory,
          schedule: mergedSchedule,
        });

        const retryPayload: {
          draft?: DailyDraft;
          history?: SavedShiftRecord[];
          schedule?: KitchenSchedule;
        } = {};
        if (payload.draft !== undefined) retryPayload.draft = mergedDraft;
        if (payload.history !== undefined) retryPayload.history = mergedHistory;
        if (payload.schedule !== undefined) retryPayload.schedule = mergedSchedule;

        const nextTs = await saveKitchenState(targetKitchenId, userId, retryPayload, {
          expectedUpdatedAt: remote.updatedAt,
        });
        lastSavedAtRef.current = nextTs;
        lastSyncedDraftRef.current = mergedDraft;
        writeLastSyncedDraft(mergedDraft);
        return nextTs;
      }
    },
    [persistLocalBackup, userId],
  );

  const cancelPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    dirtyRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const now = new Date();
    const key = getLocalDateKey(now);
    todayKeyRef.current = key;
    setTodayKey(key);
    setFechaTexto(formatFechaTextoEs(now));
    setPendingCode(window.sessionStorage.getItem(PENDING_INVITE_KEY) ?? "");
    const local = readLocalFallback(key);
    setHasLocalData(local.hasData);

    const hadPendingOffline = readPendingSyncFlag(userId);
    setHasPendingOfflineChanges(hadPendingOffline);

    let cancelled = false;
    (async () => {
      try {
        const found = await fetchUserKitchen();
        if (cancelled) return;
        if (found) {
          writeCachedKitchen(userId, found);
          const remote = await fetchKitchenState(found.id, key);
          if (cancelled) return;
          setKitchen(found);
          if (remote) {
            if (hadPendingOffline && local.hasData) {
              const rawBase = readLastSyncedDraft();
              const normalizedBase =
                rawBase && typeof rawBase === "object"
                  ? normalizeDraftForDay(rawBase, key)
                  : undefined;
              const mergedDraft = mergeDailyDrafts(
                remote.draft,
                local.draft,
                key,
                normalizedBase,
              );
              const mergedHistory = mergeShiftHistories(remote.history, local.history);
              latestRef.current = {
                draft: mergedDraft,
                history: mergedHistory,
                schedule: remote.schedule,
              };
              setDraftState(mergedDraft);
              setHistory(mergedHistory);
              setScheduleState(remote.schedule);
              lastSavedAtRef.current = remote.updatedAt;
              lastSyncedDraftRef.current = remote.draft;
              writeLastSyncedDraft(remote.draft);
              persistLocalBackup({
                draft: mergedDraft,
                history: mergedHistory,
                schedule: remote.schedule,
              });
              try {
                await saveWithConflictResolution(found.id, {
                  draft: mergedDraft,
                  history: mergedHistory,
                  schedule: remote.schedule,
                });
                savedVersionRef.current = mutationVersionRef.current;
                if (!cancelled) {
                  setPendingOffline(false);
                  setSyncState("ok");
                  toast.success("Cambios offline sincronizados ✓");
                }
              } catch (err) {
                reportClientTelemetry({
                  level: "error",
                  category: "sync_offline_merge_error",
                  message: err instanceof Error ? err.message : "Error al sincronizar cambios offline",
                  stack: err instanceof Error ? err.stack : undefined,
                });
                if (!cancelled) {
                  setPendingOffline(true);
                  setSyncState("error");
                }
              }
            } else {
              latestRef.current = {
                draft: remote.draft,
                history: remote.history,
                schedule: remote.schedule,
              };
              setDraftState(remote.draft);
              setHistory(remote.history);
              setScheduleState(remote.schedule);
              lastSavedAtRef.current = remote.updatedAt;
              lastSyncedDraftRef.current = remote.draft;
              writeLastSyncedDraft(remote.draft);
              setPendingOffline(false);
              persistLocalBackup({
                draft: remote.draft,
                history: remote.history,
                schedule: remote.schedule,
              });
            }
          } else {
            const fresh = createEmptyDraft(key);
            latestRef.current = { ...latestRef.current, draft: fresh };
            setDraftState(fresh);
            lastSyncedDraftRef.current = fresh;
            writeLastSyncedDraft(fresh);
          }
          window.sessionStorage.removeItem(PENDING_INVITE_KEY);
        } else {
          latestRef.current = {
            ...latestRef.current,
            draft: local.draft,
            history: local.history,
          };
          setDraftState(local.draft);
          setHistory(local.history);
        }
      } catch (err) {
        if (cancelled) return;
        const cached = readCachedKitchen(userId);
        reportClientTelemetry({
          level: "error",
          category: "sync_bootstrap_error",
          message: err instanceof Error ? err.message : "Error cargando estado inicial de cocina",
          stack: err instanceof Error ? err.stack : undefined,
          meta: { hasCachedKitchen: Boolean(cached) },
        });
        if (cached) {
          const localSchedule = readLocalSchedule();
          latestRef.current = {
            draft: local.draft,
            history: local.history,
            schedule: localSchedule,
          };
          setKitchen(cached);
          setDraftState(local.draft);
          setHistory(local.history);
          setScheduleState(localSchedule);
          setIsOnline(false);
          setSyncState("error");
          toast.warning("Sin conexión: trabajando con la copia guardada en este dispositivo.");
        } else {
          latestRef.current = {
            ...latestRef.current,
            draft: local.draft,
            history: local.history,
          };
          setDraftState(local.draft);
          setHistory(local.history);
          toast.error("No se pudo cargar la cocina compartida.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [persistLocalBackup, saveWithConflictResolution, setPendingOffline, userId]);

  // Detección automática de cambio de día pasada la medianoche sin necesidad de recargar
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncDayRollover = () => {
      const now = new Date();
      const nextKey = getLocalDateKey(now);
      if (!todayKeyRef.current || nextKey === todayKeyRef.current) return;
      todayKeyRef.current = nextKey;
      setTodayKey(nextKey);
      setFechaTexto(formatFechaTextoEs(now));
      const rolled = normalizeDraftForDay(latestRef.current.draft, nextKey);
      latestRef.current = { ...latestRef.current, draft: rolled };
      setDraftState(rolled);
      persistLocalBackup({ draft: rolled });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncDayRollover();
      }
    };

    const intervalId = window.setInterval(syncDayRollover, 60_000);
    window.addEventListener("focus", syncDayRollover);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", syncDayRollover);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [persistLocalBackup]);

  // Sincronización en tiempo real vía SSE con el servidor propio
  useEffect(() => {
    if (!kitchen || !todayKey || typeof EventSource === "undefined") return;

    const es = new EventSource(`/api/kitchen/${encodeURIComponent(kitchen.id)}/events`, {
      withCredentials: true,
    });
    let sseErrorCount = 0;

    es.addEventListener("open", () => {
      sseErrorCount = 0;
    });

    es.addEventListener("error", () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      sseErrorCount += 1;
      if (sseErrorCount === 3) {
        reportClientTelemetry({
          level: "warn",
          category: "sse_error",
          message: "SSE desconectado repetidamente con red activa",
        });
      }
    });

    es.addEventListener("state_updated", (event) => {
      sseErrorCount = 0;
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as {
          updatedAt?: string;
          draft?: unknown;
          history?: unknown;
          schedule?: unknown;
        };
        const updatedAt = typeof payload.updatedAt === "string" ? payload.updatedAt : "";
        if (updatedAt && updatedAt === lastSavedAtRef.current) return;

        const activeDay = todayKeyRef.current || todayKey;
        const remoteDraft = normalizeDraftForDay(payload.draft, activeDay);
        const remoteHistory = normalizeHistoryList(payload.history);
        const remoteSchedule = normalizeSchedule(payload.schedule);

        if (dirtyRef.current || saveInFlightRef.current || mutationVersionRef.current > savedVersionRef.current) {
          const mergedDraft = mergeDailyDrafts(
            remoteDraft,
            latestRef.current.draft,
            activeDay,
            lastSyncedDraftRef.current ?? undefined,
          );
          const mergedHistory = mergeShiftHistories(remoteHistory, latestRef.current.history);
          latestRef.current = {
            ...latestRef.current,
            draft: mergedDraft,
            history: mergedHistory,
          };
          setDraftState(mergedDraft);
          setHistory(mergedHistory);
          lastSavedAtRef.current = updatedAt;
          lastSyncedDraftRef.current = remoteDraft;
          writeLastSyncedDraft(remoteDraft);
          persistLocalBackup({ draft: mergedDraft, history: mergedHistory });
          return;
        }

        latestRef.current = {
          draft: remoteDraft,
          history: remoteHistory,
          schedule: remoteSchedule,
        };
        setDraftState(remoteDraft);
        setHistory(remoteHistory);
        setScheduleState(remoteSchedule);
        lastSavedAtRef.current = updatedAt;
        lastSyncedDraftRef.current = remoteDraft;
        writeLastSyncedDraft(remoteDraft);
        persistLocalBackup({
          draft: remoteDraft,
          history: remoteHistory,
          schedule: remoteSchedule,
        });
      } catch {
        // Ignore malformed SSE event payload
      }
    });

    es.addEventListener("access_log", (event) => {
      if (!isMainAdmin) return;
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as {
          log?: KitchenAccessLog;
        };
        const item = payload.log;
        if (!item || !item.userId || item.userId === userId) return;
        setAccessLogs((prev) =>
          [item, ...prev.filter((existing) => existing.id !== item.id)].slice(0, 30),
        );
      } catch {
        // Ignore malformed SSE event payload
      }
    });

    return () => {
      es.close();
    };
  }, [isMainAdmin, kitchen, persistLocalBackup, todayKey, userId]);

  // Solo el segundo registra entrada/salida; solo el administrador principal lee los accesos.
  useEffect(() => {
    if (!kitchen) return;
    if (isMainAdmin) {
      let cancelled = false;
      void fetchKitchenAccessLogs(kitchen.id).then((rows) => {
        if (!cancelled) setAccessLogs(rows.filter((row) => row.userId !== userId));
      });
      return () => {
        cancelled = true;
      };
    }

    if (loggedEntryKitchenRef.current !== kitchen.id) {
      loggedEntryKitchenRef.current = kitchen.id;
      void logKitchenAccess(kitchen.id, userId, userIdentity, "entrada");
    }
    const handlePageHide = () => {
      void logKitchenAccess(kitchen.id, userId, userIdentity, "salida");
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [isMainAdmin, kitchen, userId, userIdentity]);

  const flushCloudSave = useCallback(async (): Promise<boolean> => {
    const activeKitchen = kitchenRef.current;
    if (!activeKitchen) return true;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      dirtyRef.current = false;
      setIsOnline(false);
      setPendingOffline(true);
      setSyncState("error");
      return false;
    }
    if (saveInFlightRef.current) {
      return saveInFlightRef.current;
    }

    const runner = (async () => {
      try {
        setSyncState("saving");
        while (mutationVersionRef.current > savedVersionRef.current || dirtyRef.current) {
          const targetVersion = mutationVersionRef.current;
          dirtyRef.current = false;
          await saveWithConflictResolution(activeKitchen.id, {
            draft: latestRef.current.draft,
            schedule: latestRef.current.schedule,
          });
          savedVersionRef.current = Math.max(savedVersionRef.current, targetVersion);
        }
        setPendingOffline(false);
        setSyncState("ok");
        return true;
      } catch (err) {
        reportClientTelemetry({
          level: "error",
          category: "sync_save_error",
          message: err instanceof Error ? err.message : "Error al sincronizar cambios con el servidor",
          stack: err instanceof Error ? err.stack : undefined,
        });
        dirtyRef.current = false;
        setPendingOffline(true);
        setSyncState("error");
        toast.error("Sin conexión estable: cambio guardado en este dispositivo y pendiente de subir.");
        return false;
      } finally {
        saveInFlightRef.current = null;
      }
    })();

    saveInFlightRef.current = runner;
    return runner;
  }, [saveWithConflictResolution, setPendingOffline]);

  const scheduleCloudSave = useCallback(
    (nextDraft: DailyDraft, nextSchedule: KitchenSchedule) => {
      if (!kitchen) return;
      mutationVersionRef.current += 1;
      persistLocalBackup({
        draft: nextDraft,
        history: latestRef.current.history,
        schedule: nextSchedule,
      });
      // Always record pending flag locally so fast tab/app close recovers changes on next open
      writePendingSyncFlag(userId, true);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        dirtyRef.current = false;
        setIsOnline(false);
        setPendingOffline(true);
        setSyncState("error");
        return;
      }
      dirtyRef.current = true;
      setSyncState("saving");
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushCloudSave();
      }, 450);
    },
    [flushCloudSave, kitchen, persistLocalBackup, setPendingOffline, userId],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const flushBeforeBackground = () => {
      const activeKitchen = kitchenRef.current;
      if (!activeKitchen) return;
      const hasUnsaved =
        mutationVersionRef.current > savedVersionRef.current ||
        dirtyRef.current ||
        saveTimerRef.current !== null;
      if (!hasUnsaved) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      writePendingSyncFlag(userId, true);

      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (saveInFlightRef.current) return;

      const draftSnap = latestRef.current.draft;
      const scheduleSnap = latestRef.current.schedule;
      const targetVersion = mutationVersionRef.current;
      try {
        const approxSize =
          JSON.stringify(draftSnap).length + JSON.stringify(scheduleSnap).length;
        if (approxSize >= 60_000) return;
      } catch {
        return;
      }

      void saveKitchenState(
        activeKitchen.id,
        userId,
        { draft: draftSnap, schedule: scheduleSnap },
        {
          expectedUpdatedAt: lastSavedAtRef.current || undefined,
          keepalive: true,
        },
      )
        .then((ts) => {
          lastSavedAtRef.current = ts;
          lastSyncedDraftRef.current = draftSnap;
          writeLastSyncedDraft(draftSnap);
          savedVersionRef.current = Math.max(savedVersionRef.current, targetVersion);
          if (mutationVersionRef.current === savedVersionRef.current) {
            dirtyRef.current = false;
            writePendingSyncFlag(userId, false);
          }
        })
        .catch(() => {
          // Keep pending flag in localStorage so startup recovers cleanly
        });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushBeforeBackground();
      }
    };

    window.addEventListener("pagehide", flushBeforeBackground);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", flushBeforeBackground);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [userId]);

  const setDraft = useCallback(
    (updater: DailyDraft | ((prev: DailyDraft) => DailyDraft)) => {
      const next = typeof updater === "function" ? updater(latestRef.current.draft) : updater;
      latestRef.current = { ...latestRef.current, draft: next };
      setDraftState(next);
      scheduleCloudSave(next, latestRef.current.schedule);
    },
    [scheduleCloudSave],
  );

  const setSchedule = useCallback(
    (updater: KitchenSchedule | ((prev: KitchenSchedule) => KitchenSchedule)) => {
      const next = typeof updater === "function" ? updater(latestRef.current.schedule) : updater;
      latestRef.current = { ...latestRef.current, schedule: next };
      setScheduleState(next);
      scheduleCloudSave(latestRef.current.draft, next);
    },
    [scheduleCloudSave],
  );

  const uploadPhoto = useCallback(
    async (fileName: string, dataUrl: string): Promise<{ url: string; fileName: string }> => {
      if (!kitchen || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return { url: dataUrl, fileName };
      }
      try {
        return await uploadIncidentPhoto(kitchen.id, fileName, dataUrl);
      } catch {
        return { url: dataUrl, fileName };
      }
    },
    [kitchen],
  );

  const appendShiftRecord = useCallback(
    async (record: SavedShiftRecord): Promise<boolean> => {
      if (!kitchen) return false;
      const nextHistory = [...latestRef.current.history, record];
      latestRef.current = { ...latestRef.current, history: nextHistory };
      setHistory(nextHistory);
      persistLocalBackup({
        draft: latestRef.current.draft,
        history: nextHistory,
        schedule: latestRef.current.schedule,
      });
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        setPendingOffline(true);
        setSyncState("error");
        toast.warning("Sin cobertura: turno guardado en el móvil y pendiente de subir.");
        return true;
      }
      setSyncState("saving");
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const targetVersion = ++mutationVersionRef.current;
      try {
        await saveWithConflictResolution(kitchen.id, {
          draft: latestRef.current.draft,
          history: nextHistory,
          schedule: latestRef.current.schedule,
        });
        savedVersionRef.current = Math.max(savedVersionRef.current, targetVersion);
        dirtyRef.current = false;
        setPendingOffline(false);
        setSyncState("ok");
        return true;
      } catch {
        setPendingOffline(true);
        setSyncState("error");
        toast.warning("Sin conexión: el turno quedó guardado en este móvil y se subirá al volver la red.");
        return true;
      }
    },
    [kitchen, persistLocalBackup, saveWithConflictResolution, setPendingOffline],
  );

  const retryCloudSync = useCallback(async (): Promise<boolean> => {
    if (!kitchen) return true;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false);
      setSyncState("error");
      return false;
    }
    setSyncState("saving");
    const targetVersion = mutationVersionRef.current;
    try {
      await saveWithConflictResolution(kitchen.id, {
        draft: latestRef.current.draft,
        history: latestRef.current.history,
        schedule: latestRef.current.schedule,
      });
      savedVersionRef.current = Math.max(savedVersionRef.current, targetVersion);
      dirtyRef.current = false;
      setPendingOffline(false);
      setSyncState("ok");
      toast.success("Conexión recuperada · Cambios sincronizados ✓");
      return true;
    } catch {
      setPendingOffline(true);
      setSyncState("error");
      return false;
    }
  }, [kitchen, saveWithConflictResolution, setPendingOffline]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      setIsOnline(true);
      if (hasPendingOfflineChanges && kitchen) {
        void retryCloudSync();
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncState("error");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [hasPendingOfflineChanges, kitchen, retryCloudSync]);

  const handleCreateKitchen = useCallback(
    async (name: string) => {
      const created = await createSharedKitchen(name, userId, { draft, history, schedule });
      setKitchen(created);
      writeCachedKitchen(userId, created);
      lastSyncedDraftRef.current = draft;
      writeLastSyncedDraft(draft);
      setPendingOffline(false);
      window.sessionStorage.removeItem(PENDING_INVITE_KEY);
    },
    [draft, history, schedule, setPendingOffline, userId],
  );

  const handleJoinKitchen = useCallback(
    async (code: string) => {
      const joined = await joinSharedKitchen(code);
      const activeDay = todayKeyRef.current || todayKey;
      const remote = await fetchKitchenState(joined.id, activeDay);
      setKitchen(joined);
      writeCachedKitchen(userId, joined);
      if (remote) {
        latestRef.current = {
          draft: remote.draft,
          history: remote.history,
          schedule: remote.schedule,
        };
        setDraftState(remote.draft);
        setHistory(remote.history);
        setScheduleState(remote.schedule);
        lastSavedAtRef.current = remote.updatedAt;
        lastSyncedDraftRef.current = remote.draft;
        writeLastSyncedDraft(remote.draft);
        persistLocalBackup({
          draft: remote.draft,
          history: remote.history,
          schedule: remote.schedule,
        });
      }
      setPendingOffline(false);
      window.sessionStorage.removeItem(PENDING_INVITE_KEY);
    },
    [persistLocalBackup, setPendingOffline, todayKey, userId],
  );

  const recordMemberExit = useCallback(async () => {
    if (!kitchen || isMainAdmin) return;
    try {
      await logKitchenAccess(kitchen.id, userId, userIdentity, "salida");
    } catch {
      // Do not block sign-out if access log fails
    }
  }, [isMainAdmin, kitchen, userId, userIdentity]);

  const rotateInviteCode = useCallback(async (): Promise<string> => {
    if (!kitchen) throw new Error("No hay cocina activa.");
    const nextCode = await adminRotateInviteCode(kitchen.id);
    const updated: KitchenInfo = { ...kitchen, inviteCode: nextCode };
    setKitchen(updated);
    writeCachedKitchen(userId, updated);
    return nextCode;
  }, [kitchen, userId]);

  return {
    todayKey,
    fechaTexto,
    kitchen,
    isMainAdmin,
    accessLogs,
    loading,
    draft,
    history,
    schedule,
    syncState,
    isOnline,
    hasPendingOfflineChanges,
    pendingCode,
    hasLocalData,
    setDraft,
    setSchedule,
    uploadPhoto,
    appendShiftRecord,
    flushCloudSave,
    retryCloudSync,
    cancelPendingSave,
    handleCreateKitchen,
    handleJoinKitchen,
    recordMemberExit,
    rotateInviteCode,
  };
}
