import { describe, expect, it } from "vitest";
import {
  clearDayOverride,
  createDefaultSchedule,
  formatOnDutySummary,
  normalizeSchedule,
  resolveDaySchedule,
  setDayChefStatus,
  setDayShiftChef,
  swapDayBetweenChefs,
  toggleWeekdayOff,
} from "@/lib/kitchen-schedule";

describe("Kitchen chef schedule (Norman Elie y Juanmi)", () => {
  it("defaults to Norman Elie as head chef and Juanmi as sous chef", () => {
    const schedule = createDefaultSchedule();
    expect(schedule.headChefName).toBe("Norman Elie");
    expect(schedule.sousChefName).toBe("Juanmi");
    const day = resolveDaySchedule(schedule, "2026-11-27");
    expect(day.jefeStatus).toBe("trabajo");
    expect(day.segundoStatus).toBe("trabajo");
    expect(formatOnDutySummary(schedule, "2026-11-27")).toBe("Hoy trabajan: Norman Elie y Juanmi");
  });

  it("assigns shifts automatically to Juanmi on Norman's regular days off", () => {
    // 2026-11-30 is Monday (weekday 1)
    const schedule = toggleWeekdayOff(createDefaultSchedule(), "jefe", 1);
    const day = resolveDaySchedule(schedule, "2026-11-30");
    expect(day.jefeStatus).toBe("libre");
    expect(day.segundoStatus).toBe("trabajo");
    expect(day.shifts).toEqual({ manana: "segundo", tarde: "segundo", cierre: "segundo" });
    expect(formatOnDutySummary(schedule, "2026-11-30")).toBe("Hoy en cocina: Juanmi · Norman Elie libre");
  });

  it("swaps a day off between Norman and Juanmi and restores cleanly", () => {
    const base = toggleWeekdayOff(createDefaultSchedule(), "jefe", 1);
    const swapped = swapDayBetweenChefs(base, "2026-11-30");
    const day = resolveDaySchedule(swapped, "2026-11-30");
    expect(day.jefeStatus).toBe("trabajo");
    expect(day.segundoStatus).toBe("libre");
    expect(day.shifts.manana).toBe("jefe");
    expect(day.isOverridden).toBe(true);

    const restored = clearDayOverride(swapped, "2026-11-30");
    expect(resolveDaySchedule(restored, "2026-11-30").jefeStatus).toBe("libre");
  });

  it("supports per-shift modification and individual day overrides", () => {
    let schedule = setDayChefStatus(createDefaultSchedule(), "2026-11-27", "segundo", "trabajo");
    schedule = setDayShiftChef(schedule, "2026-11-27", "tarde", "segundo");
    const day = resolveDaySchedule(schedule, "2026-11-27");
    expect(day.shifts.manana).toBe("jefe");
    expect(day.shifts.tarde).toBe("segundo");
    expect(day.shifts.cierre).toBe("jefe");
    expect(normalizeSchedule(JSON.parse(JSON.stringify(schedule)))).toEqual(schedule);
  });
});