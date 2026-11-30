import postgres from "postgres";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptyDraft } from "@/lib/appcc-data";
import {
  HOTEL_3_SHIFTS_PRESET_SCHEDULES,
  createDefaultKitchenConfig,
} from "@/lib/kitchen-config";
import { mergeDailyDrafts, normalizeDraftForDay } from "@/lib/kitchen-sync";
import {
  LAST_SYNCED_DRAFT_STORAGE_KEY,
  readLastSyncedDraft,
  writeLastSyncedDraft,
} from "@/lib/offline-cache";
import { createDefaultSuppliersState } from "@/lib/suppliers-data";
import { toJsonbParam, unwrapJsonValue } from "@/server/db";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe("Persistence & JSONB serialization audit", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("encodes JSONB parameters as raw OID 3802 values (never double-stringified) and unwraps legacy string scalars", () => {
    const sql = postgres("postgres://user:pass@localhost:5432/appcc", { max: 1 });
    try {
      const draft = createEmptyDraft("2026-11-30");
      draft.kitchenConfig = {
        ...createDefaultKitchenConfig(),
        blockSchedules: {
          apertura: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.apertura },
          cierre_noche: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.cierre_noche },
        },
      };

      const param = toJsonbParam(sql, draft);
      expect(param.type).toBe(3802);
      expect(typeof param.value).toBe("object");
      expect((param.value as { dateKey?: string }).dateKey).toBe("2026-11-30");

      // Double-encoded string scalar (exact bug produced by `${JSON.stringify(x)}::jsonb` in postgres@4.1)
      const doubleEncoded = JSON.stringify(JSON.stringify(draft));
      const unwrapped = unwrapJsonValue(doubleEncoded);
      expect(typeof unwrapped).toBe("object");
      const restored = normalizeDraftForDay(unwrapped, "2026-11-30");
      expect(restored.kitchenConfig?.blockSchedules.apertura?.startTime).toBe("03:00");
      expect(restored.kitchenConfig?.blockSchedules.cierre_noche?.enabled).toBe(false);

      // Single-encoded JSON string also unwraps cleanly
      const singleEncoded = JSON.stringify(draft);
      expect(normalizeDraftForDay(unwrapJsonValue(singleEncoded), "2026-11-30").dateKey).toBe(
        "2026-11-30",
      );

      // Normal JSONB object passes through untouched
      expect(unwrapJsonValue(draft)).toBe(draft);
    } finally {
      void sql.end({ timeout: 0 });
    }
  });

  it("preserves local kitchenConfig, suppliersState, and buffet season when merging without a base snapshot", () => {
    const remote = createEmptyDraft("2026-11-30");
    const local = createEmptyDraft("2026-11-30");

    local.kitchenConfig = {
      ...createDefaultKitchenConfig(),
      blockSchedules: {
        apertura: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.apertura },
        servicio_mediodia: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.servicio_mediodia },
        tarde_revision: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.tarde_revision },
        cierre_noche: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.cierre_noche },
      },
      alertSettings: {
        ...createDefaultKitchenConfig().alertSettings,
        servicePreOpeningLeadMinutes: 20,
      },
    };
    local.buffetOpening.season = "invierno";
    local.suppliersState = {
      ...createDefaultSuppliersState(),
      monthlyBudgetEur: 9500,
    };

    const merged = mergeDailyDrafts(remote, local, "2026-11-30");
    expect(merged.kitchenConfig?.blockSchedules.apertura?.startTime).toBe("03:00");
    expect(merged.kitchenConfig?.blockSchedules.cierre_noche?.enabled).toBe(false);
    expect(merged.kitchenConfig?.alertSettings.servicePreOpeningLeadMinutes).toBe(20);
    expect(merged.buffetOpening.season).toBe("invierno");
    expect(merged.suppliersState?.monthlyBudgetEur).toBe(9500);
  });

  it("stores and restores last synced draft base safely while stripping inline Base64 photos", () => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage });

    localStorage.removeItem(LAST_SYNCED_DRAFT_STORAGE_KEY);
    const draft = createEmptyDraft("2026-11-30");
    draft.fotoDataUrl = "data:image/jpeg;base64,AAA";
    draft.kitchenConfig = {
      ...createDefaultKitchenConfig(),
      blockSchedules: {
        apertura: { ...HOTEL_3_SHIFTS_PRESET_SCHEDULES.apertura },
      },
    };

    writeLastSyncedDraft(draft);
    const loaded = readLastSyncedDraft() as {
      fotoDataUrl?: string;
      kitchenConfig?: { blockSchedules?: { apertura?: { startTime?: string } } };
    } | null;

    expect(loaded?.fotoDataUrl).toBe("");
    expect(loaded?.kitchenConfig?.blockSchedules?.apertura?.startTime).toBe("03:00");

    writeLastSyncedDraft(null);
    expect(readLastSyncedDraft()).toBeNull();
  });
});
