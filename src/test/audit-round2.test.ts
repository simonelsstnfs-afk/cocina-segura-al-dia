import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyDraft, parseDateKey } from "@/lib/appcc-data";
import {
  addDaysToDateKeyStrict,
  daysBetweenDateKeysStrict,
  formatDateKeyLocal,
  getWeekdayFromDateKeyStrict,
  isValidDateKey,
  parseDateKeyStrict,
} from "@/lib/date-keys";
import { consumeLastCapturedError, describeError } from "@/lib/error-capture";
import { isMinutesInBlockRange, isMinutesInsideWindow } from "@/lib/kitchen-config";
import { getOrdersForDate } from "@/lib/kitchen-orders";
import {
  createDefaultSchedule,
  getWeekdayFromDateKey,
  resolveDaySchedule,
  toggleWeekdayOff,
} from "@/lib/kitchen-schedule";
import {
  applyJarsUpdateToDraft,
  applyPeriodicTaskLastDoneToDraft,
  applyShowCookingUpdateToDraft,
  normalizeDraftForDay,
  normalizeHistoryList,
} from "@/lib/kitchen-sync";
import {
  readCachedUser,
  readLocalSchedule,
  saveLocalCacheState,
  writeCachedUser,
} from "@/lib/offline-cache";

function createQuotaStorage(rejectKeysStartingWith: Set<string>): Storage {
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
      if (rejectKeysStartingWith.has(key) && value.includes("data:image/")) {
        throw new DOMException("QuotaExceededError", "QuotaExceededError");
      }
      map.set(key, String(value));
    },
  };
}

describe("Round 2 audit fixes — unified strict dates, history, storage, errors & overnight windows", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      localStorage: createQuotaStorage(new Set()),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("rejects invalid, unpadded, and calendar-rollover dates consistently across helpers", () => {
    expect(parseDateKeyStrict("2026-02-31")).toBeNull();
    expect(parseDateKeyStrict("2026-04-31")).toBeNull();
    expect(parseDateKeyStrict("2026-2-5")).toBeNull();
    expect(parseDateKeyStrict("")).toBeNull();
    expect(parseDateKey("2026-02-31")).toBeNull();
    expect(isValidDateKey("2026-02-28")).toBe(true);
    expect(isValidDateKey("2026-02-29")).toBe(false); // 2026 is not a leap year

    expect(addDaysToDateKeyStrict("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysToDateKeyStrict("2026-02-31", 1)).toBe("");
    expect(daysBetweenDateKeysStrict("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetweenDateKeysStrict("2026-02-31", "2027-01-02")).toBe(0);
    expect(formatDateKeyLocal(new Date(2026, 11, 1))).toBe("2026-12-01");

    expect(getWeekdayFromDateKeyStrict("")).toBeNull();
    expect(getWeekdayFromDateKey("2026-02-31")).toBeNull();
    expect(getOrdersForDate("")).toEqual([]);
    expect(getOrdersForDate("2026-02-31")).toEqual([]);

    // Sunday off (0) must NOT falsely apply when dateKey is empty or invalid
    const sundayOffSchedule = toggleWeekdayOff(createDefaultSchedule(), "jefe", 0);
    expect(resolveDaySchedule(sundayOffSchedule, "").jefeStatus).toBe("trabajo");
    expect(resolveDaySchedule(sundayOffSchedule, "2026-02-31").jefeStatus).toBe("trabajo");
  });

  it("clears both periodicTasks and matching legacy fields bidirectionally so cleared periodic tasks stay cleared on reload", () => {
    const todayKey = "2026-11-30";

    // Start with both checkSemanal:5 and checkQuincenal:4 populated
    let draft = createEmptyDraft(todayKey);
    draft = applyPeriodicTaskLastDoneToDraft(draft, "checkSemanal:5", "2026-11-28", "Norman", 7, todayKey);
    draft = applyPeriodicTaskLastDoneToDraft(draft, "checkQuincenal:4", "2026-11-25", "Norman", 15, todayKey);
    expect(draft.jars.lastChange).toBe("2026-11-28");
    expect(draft.showCookingCleaning.lastCleaning).toBe("2026-11-25");

    // Clear checkQuincenal:4 via periodic panel -> showCookingCleaning also clears so reload does not resurrect it
    draft = applyPeriodicTaskLastDoneToDraft(draft, "checkQuincenal:4", "", "Norman", 15, todayKey);
    // Clear jars.lastChange via Jars panel -> periodicTasks["checkSemanal:5"] also clears
    draft = applyJarsUpdateToDraft(draft, { ...draft.jars, lastChange: "" }, "Norman", todayKey);

    const afterReload = normalizeDraftForDay(JSON.parse(JSON.stringify(draft)), todayKey);
    expect(afterReload.periodicTasks?.["checkQuincenal:4"]).toBeUndefined();
    expect(afterReload.periodicTasks?.["checkSemanal:5"]).toBeUndefined();
    expect(afterReload.showCookingCleaning.lastCleaning).toBe("");
    expect(afterReload.jars.lastChange).toBe("");

    // Editing showCookingCleaning mirrors into periodicTasks["checkQuincenal:4"] and clearing removes it
    draft = applyShowCookingUpdateToDraft(
      draft,
      { lastCleaning: "2026-11-29", nextCleaning: "2026-12-14" },
      "Juanmi",
      todayKey,
    );
    expect(draft.periodicTasks?.["checkQuincenal:4"]?.lastDoneDate).toBe("2026-11-29");
  });

  it("normalizes legacy and malformed shift history records cleanly", () => {
    const normalized = normalizeHistoryList([
      null,
      "bad",
      {
        id: "r1",
        fecha: "30/11/2026 14:00",
        fechaIso: "2026-11-30T14:00:00",
        turno: "invalid_shift",
        quien: "Juanmi",
        accion: "Ajuste",
        progreso: "100%",
        fueraDeRango: [123, "Cam 1"],
        tieneFoto: 1,
        fotoNombre: "foto.jpg",
        fotoDataUrl: "data:image/jpeg;base64,abc",
        cuenta: "juanmi@hotel.es",
      },
    ]);

    expect(normalized).toHaveLength(1);
    expect(normalized[0]?.turno).toBe("manana");
    expect(normalized[0]?.fueraDeRango).toEqual(["123", "Cam 1"]);
    expect(normalized[0]?.tieneFoto).toBe(true);
    expect(normalized[0]?.fotoDataUrl).toBe("data:image/jpeg;base64,abc");
    expect(normalized[0]?.cuenta).toBe("juanmi@hotel.es");
  });

  it("handles cached user fallback, corrupt schedule fallback, and QuotaExceededError stripping without throwing", () => {
    writeCachedUser({
      id: "u-1",
      email: "jefe@cocina.es",
      fullName: "Jefe Cocina",
    });
    expect(readCachedUser()?.email).toBe("jefe@cocina.es");
    window.localStorage.setItem("appcc_schedule", "{bad json");
    expect(readLocalSchedule().headChefName).toBe("Norman Elie");

    // Simulate QuotaExceededError whenever inline data:image/ appears in appcc or appcc_draft
    vi.stubGlobal("window", {
      localStorage: createQuotaStorage(new Set(["appcc", "appcc_draft"])),
    });

    const draft = createEmptyDraft("2026-11-30");
    draft.fotoNombre = "incidencia.jpg";
    draft.fotoDataUrl = "data:image/jpeg;base64,/9j/LARGE";

    const res = saveLocalCacheState(
      {
        draft,
        history: [
          {
            id: "h1",
            fecha: "30/11/2026",
            fechaIso: "2026-11-30T10:00:00",
            turno: "manana",
            quien: "Norman",
            accion: "",
            progreso: "100%",
            fueraDeRango: [],
            tieneFoto: true,
            fotoNombre: "old.jpg",
            fotoDataUrl: "data:image/jpeg;base64,/9j/OLD",
          },
        ],
      },
      { stripHistoryPhotos: false },
    );

    expect(res.ok).toBe(true);
    expect(res.quotaExceeded).toBe(true);
    expect(res.strippedHistoryPhotos).toBe(true);
    expect(res.strippedDraftPhoto).toBe(true);
    expect(JSON.parse(window.localStorage.getItem("appcc_draft") ?? "{}").fotoNombre).toBe("incidencia.jpg");
    expect(JSON.parse(window.localStorage.getItem("appcc_draft") ?? "{}").fotoDataUrl).toBe("");
  });

  it("formats nested error causes cleanly and expires captured console errors after TTL", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));

    const root = new Error("Connection refused");
    const outer = Object.assign(new Error("DB query failed", { cause: root }), { status: 503 });
    const desc = describeError(outer);
    expect(desc).toContain("DB query failed");
    expect(desc).toContain("(status 503)");
    expect(desc).toContain("caused by: ");
    expect(desc).toContain("Connection refused");

    // Safe handling of circular plain objects
    const circular: Record<string, unknown> = { code: "E_LOOP" };
    circular["self"] = circular;
    expect(describeError(circular)).toBe("[object Object]");

    // Invoke console.error directly so error-capture.ts's installed wrapper captures it
    console.error(outer);
    expect(consumeLastCapturedError()).toBe(outer);
    expect(consumeLastCapturedError()).toBeUndefined();

    // Expires after 5_000ms TTL
    console.error(root);
    vi.advanceTimersByTime(6_000);
    expect(consumeLastCapturedError()).toBeUndefined();
  });

  it("evaluates overnight alert windows and timeline block ranges across midnight accurately", () => {
    // Alert starting at 23:30 for 90 minutes (until 01:00)
    expect(isMinutesInsideWindow(23 * 60 + 45, 23 * 60 + 30, 90)).toBe(true);
    expect(isMinutesInsideWindow(0 * 60 + 30, 23 * 60 + 30, 90)).toBe(true);
    expect(isMinutesInsideWindow(1 * 60 + 5, 23 * 60 + 30, 90)).toBe(false);

    // Overnight block range 20:00 -> 06:00
    expect(isMinutesInBlockRange(23 * 60 + 59, 20 * 60, 6 * 60)).toBe(true);
    expect(isMinutesInBlockRange(4 * 60, 20 * 60, 6 * 60)).toBe(true);
    expect(isMinutesInBlockRange(6 * 60, 20 * 60, 6 * 60)).toBe(false);
    expect(isMinutesInBlockRange(12 * 60, 20 * 60, 6 * 60)).toBe(false);
  });
});
