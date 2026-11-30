import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyDraft, type SavedShiftRecord } from "@/lib/appcc-data";
import {
  KitchenSyncConflictError,
  mergeDailyDrafts,
  mergeShiftHistories,
  type KitchenInfo,
} from "@/lib/kitchen-sync";
import {
  readCachedKitchen,
  readPendingSyncFlag,
  saveLocalCacheState,
  stripHistoryPhotosForLocalCache,
  writeCachedKitchen,
  writePendingSyncFlag,
} from "@/lib/offline-cache";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

describe("kitchen-sync conflict merge & offline persistence", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: createMemoryStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("merges concurrent 3-way edits on checks, temperatures, quality, fryers, and reminders without losing either chef's work", () => {
    const todayKey = "2026-11-30";
    const base = createEmptyDraft(todayKey);
    base.checks["checkManana:0"] = true;
    base.checks["checkManana:1"] = true;
    base.temps["cam1"] = "2.5";

    // Remote chef checked checkTarde:0, unchecked checkManana:1, recorded cam2 & tarde quality coldTemp
    const remote = createEmptyDraft(todayKey);
    remote.checks["checkManana:0"] = true;
    remote.checks["checkManana:1"] = false;
    remote.checks["checkTarde:0"] = true;
    remote.temps = { cam1: "2.5", cam2: "3.1" };
    remote.quality.tarde.coldTemp = "4.0";

    // Local chef checked checkCierre:0, updated cam3, updated fryer f1 polars, updated manana quality
    const local = createEmptyDraft(todayKey);
    local.checks["checkManana:0"] = true;
    local.checks["checkManana:1"] = true;
    local.checks["checkCierre:0"] = true;
    local.temps = { cam1: "2.5", cam3: "-19.5" };
    local.quality.manana.customerFood = true;
    local.fryers = local.fryers.map((f, idx) =>
      idx === 0 ? { ...f, filtered: true, polars: "11" } : f,
    );

    const merged = mergeDailyDrafts(remote, local, todayKey, base);

    expect(merged.checks["checkManana:0"]).toBe(true);
    // Remote intentionally unchecked checkManana:1 while local didn't touch it
    expect(merged.checks["checkManana:1"]).toBe(false);
    // Both concurrent new checks preserved
    expect(merged.checks["checkTarde:0"]).toBe(true);
    expect(merged.checks["checkCierre:0"]).toBe(true);
    // Both concurrent camera temps preserved
    expect(merged.temps["cam1"]).toBe("2.5");
    expect(merged.temps["cam2"]).toBe("3.1");
    expect(merged.temps["cam3"]).toBe("-19.5");
    // Both concurrent quality & fryer updates preserved
    expect(merged.quality.tarde.coldTemp).toBe("4.0");
    expect(merged.quality.manana.customerFood).toBe(true);
    expect(merged.fryers[0]?.filtered).toBe(true);
    expect(merged.fryers[0]?.polars).toBe("11");
  });

  it("merges offline local edits onto remote state when no base snapshot is available (2-way)", () => {
    const todayKey = "2026-11-30";
    const remote = createEmptyDraft(todayKey);
    remote.checks["checkManana:0"] = true;
    remote.temps["cam1"] = "1.8";

    const local = createEmptyDraft(todayKey);
    local.checks["checkManana:2"] = true;
    local.temps["cam2"] = "3.4";
    local.ordersDone = { panesa: true };

    const merged = mergeDailyDrafts(remote, local, todayKey);
    expect(merged.checks["checkManana:0"]).toBe(true);
    expect(merged.checks["checkManana:2"]).toBe(true);
    expect(merged.temps["cam1"]).toBe("1.8");
    expect(merged.temps["cam2"]).toBe("3.4");
    expect(merged.ordersDone?.["panesa"]).toBe(true);
  });

  it("deduplicates and preserves concurrent shift records in mergeShiftHistories", () => {
    const baseRecord: SavedShiftRecord = {
      id: "shift-1",
      fecha: "30/11/2026 12:00",
      fechaIso: "2026-11-30T12:00:00",
      turno: "manana",
      quien: "Norman",
      accion: "",
      progreso: "100%",
      fueraDeRango: [],
      tieneFoto: false,
      fotoNombre: "",
    };
    const remoteNew: SavedShiftRecord = { ...baseRecord, id: "shift-2", turno: "tarde", quien: "Juanmi" };
    const localOffline: SavedShiftRecord = { ...baseRecord, id: "shift-3", turno: "cierre", quien: "Norman" };

    const merged = mergeShiftHistories([baseRecord, remoteNew], [baseRecord, localOffline]);
    expect(merged.map((r) => r.id)).toEqual(["shift-1", "shift-2", "shift-3"]);
  });

  it("strips Base64 photos from local history cache while preserving metadata and handles quota fallback", () => {
    const history: SavedShiftRecord[] = [
      {
        id: "shift-photo-1",
        fecha: "30/11/2026 12:00",
        fechaIso: "2026-11-30T12:00:00",
        turno: "manana",
        quien: "Norman",
        accion: "Ajuste termostato",
        progreso: "98%",
        fueraDeRango: ["Cámara 1 (8°C)"],
        tieneFoto: true,
        fotoNombre: "camara1.jpg",
        fotoDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ...",
      },
    ];

    const stripped = stripHistoryPhotosForLocalCache(history);
    expect(stripped[0]?.tieneFoto).toBe(true);
    expect(stripped[0]?.fotoNombre).toBe("camara1.jpg");
    expect(stripped[0]?.fotoDataUrl).toBeUndefined();

    const saveRes = saveLocalCacheState({ history }, { stripHistoryPhotos: true });
    expect(saveRes.ok).toBe(true);
    expect(saveRes.strippedHistoryPhotos).toBe(true);
    const persisted = JSON.parse(window.localStorage.getItem("appcc") ?? "[]") as SavedShiftRecord[];
    expect(persisted[0]?.fotoNombre).toBe("camara1.jpg");
    expect(persisted[0]?.fotoDataUrl).toBeUndefined();
  });

  it("persists per-user pending sync flag, cached kitchen info, and exposes KitchenSyncConflictError", () => {
    writePendingSyncFlag("user-a", true);
    writePendingSyncFlag("user-b", false);
    expect(readPendingSyncFlag("user-a")).toBe(true);
    expect(readPendingSyncFlag("user-b")).toBe(false);

    const kitchen: KitchenInfo = {
      id: "k-123",
      name: "Cocina Hotel",
      inviteCode: "K7M4-P9X2-Q8",
      createdBy: "user-a",
    };
    writeCachedKitchen("user-a", kitchen);
    expect(readCachedKitchen("user-a")).toEqual(kitchen);
    expect(readCachedKitchen("user-b")).toBeNull();

    const err = new KitchenSyncConflictError();
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("KitchenSyncConflictError");
  });
});
