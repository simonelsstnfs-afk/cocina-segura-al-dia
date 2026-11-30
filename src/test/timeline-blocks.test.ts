import { describe, expect, it } from "vitest";
import { CAMARAS, CHECKLIST_GROUPS, checkItemKey } from "@/lib/appcc-data";
import {
  TIMELINE_BLOCKS,
  advanceOpenStepsOnCompletion,
  getFirstIncompleteStepId,
  getGreetingForHour,
  getGroupProgress,
  getNextIncompleteStepId,
  getTemperaturesProgress,
  getTimelineBlockForHour,
} from "@/lib/timeline-blocks";

describe("timeline-blocks", () => {
  it("returns time-appropriate greetings across day boundaries", () => {
    expect(getGreetingForHour(6)).toBe("Buenos días");
    expect(getGreetingForHour(12)).toBe("Buenos días");
    expect(getGreetingForHour(13)).toBe("Buenas tardes");
    expect(getGreetingForHour(19)).toBe("Buenas tardes");
    expect(getGreetingForHour(20)).toBe("Buenas noches");
    expect(getGreetingForHour(2)).toBe("Buenas noches");
  });

  it("maps hours to the expected timeline block", () => {
    expect(getTimelineBlockForHour(6).id).toBe("apertura");
    expect(getTimelineBlockForHour(9).id).toBe("apertura");
    expect(getTimelineBlockForHour(13).id).toBe("servicio_mediodia");
    expect(getTimelineBlockForHour(17).id).toBe("tarde_revision");
    expect(getTimelineBlockForHour(22).id).toBe("cierre_noche");
    expect(getTimelineBlockForHour(2).id).toBe("cierre_noche");
  });

  it("covers every non-personal checklist group across TIMELINE_BLOCKS", () => {
    const coveredGroupIds = new Set(TIMELINE_BLOCKS.flatMap((block) => block.groupIds));
    const nonPersonalGroups = CHECKLIST_GROUPS.filter((g) => g.shift !== "personal");
    for (const group of nonPersonalGroups) {
      expect(coveredGroupIds.has(group.id)).toBe(true);
    }
  });

  it("computes checklist group progress and Inbox-Zero completion state", () => {
    const quimGroup = CHECKLIST_GROUPS.find((g) => g.id === "checkQuim");
    expect(quimGroup).toBeDefined();
    if (!quimGroup) return;

    const emptyProgress = getGroupProgress(quimGroup, {});
    expect(emptyProgress).toEqual({ completed: 0, total: 3, isComplete: false });

    const partialProgress = getGroupProgress(quimGroup, {
      [checkItemKey("checkQuim", 0)]: true,
    });
    expect(partialProgress).toEqual({ completed: 1, total: 3, isComplete: false });

    const fullProgress = getGroupProgress(quimGroup, {
      [checkItemKey("checkQuim", 0)]: true,
      [checkItemKey("checkQuim", 1)]: true,
      [checkItemKey("checkQuim", 2)]: true,
    });
    expect(fullProgress).toEqual({ completed: 3, total: 3, isComplete: true });
  });

  it("computes temperature progress and detects out-of-range readings", () => {
    const allOk: Record<string, string> = {};
    for (const cam of CAMARAS) {
      allOk[cam.id] = String(cam.min);
    }
    expect(getTemperaturesProgress(allOk)).toEqual({
      completed: CAMARAS.length,
      total: CAMARAS.length,
      outOfRangeCount: 0,
      isComplete: true,
    });

    const withAlert = { ...allOk, t0: "99" };
    expect(getTemperaturesProgress(withAlert)).toEqual({
      completed: CAMARAS.length,
      total: CAMARAS.length,
      outOfRangeCount: 1,
      isComplete: false,
    });
  });

  it("advances sequential open accordions step-by-step and preserves manual overrides", () => {
    const steps = [
      { id: "orders", isComplete: false },
      { id: "temperatures", isComplete: false },
      { id: "checkManana", isComplete: true },
      { id: "checkQuim", isComplete: false },
    ];

    expect(getFirstIncompleteStepId(steps)).toBe("orders");
    expect(getNextIncompleteStepId(steps, "orders")).toBe("temperatures");

    // Completing temperatures skips already-complete checkManana and lands on checkQuim
    const afterTemps = [
      { id: "orders", isComplete: true },
      { id: "temperatures", isComplete: true },
      { id: "checkManana", isComplete: true },
      { id: "checkQuim", isComplete: false },
    ];
    expect(getNextIncompleteStepId(afterTemps, "temperatures")).toBe("checkQuim");

    // Completing an out-of-order later step wraps back to an earlier incomplete step
    const outOfOrder = [
      { id: "orders", isComplete: false },
      { id: "temperatures", isComplete: true },
      { id: "checkManana", isComplete: true },
      { id: "checkQuim", isComplete: true },
    ];
    expect(getNextIncompleteStepId(outOfOrder, "checkQuim")).toBe("orders");

    // advanceOpenStepsOnCompletion collapses completed step, opens next, keeps manual opens
    expect(advanceOpenStepsOnCompletion(["orders", "checkQuim"], afterTemps, ["temperatures"])).toEqual([
      "orders",
      "checkQuim",
    ]);
    expect(advanceOpenStepsOnCompletion(["temperatures"], afterTemps, ["temperatures"])).toEqual([
      "checkQuim",
    ]);

    // Inbox Zero: all complete returns null and empties completed step
    const allDone = steps.map((s) => ({ ...s, isComplete: true }));
    expect(getFirstIncompleteStepId(allDone)).toBeNull();
    expect(getNextIncompleteStepId(allDone, "checkQuim")).toBeNull();
    expect(advanceOpenStepsOnCompletion(["checkQuim"], allDone, ["checkQuim"])).toEqual([]);
  });
});
