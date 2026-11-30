import { describe, expect, it } from "vitest";
import { getOrdersForDate, getOrdersSummaryForDate } from "@/lib/kitchen-orders";

describe("Kitchen supplier orders schedule", () => {
  it("schedules all four suppliers on Monday with Monday-to-Friday pastry detail", () => {
    // 2026-11-30 is Monday
    const orders = getOrdersForDate("2026-11-30");
    expect(orders.map((o) => o.id)).toEqual(["frutas_verduras", "panesa", "pasteleria", "economato"]);
    expect(orders.find((o) => o.id === "pasteleria")?.detail).toBe("Pedido del lunes hasta el viernes");
    expect(orders.find((o) => o.id === "frutas_verduras")?.deadline).toContain("10:00");
    expect(orders.find((o) => o.id === "economato")?.deadline).toContain("10:00");
  });

  it("schedules Frutas y verduras and Panesa on Tuesday and Thursday", () => {
    // 2026-12-01 Tuesday, 2026-12-03 Thursday
    expect(getOrdersForDate("2026-12-01").map((o) => o.id)).toEqual(["frutas_verduras", "panesa"]);
    expect(getOrdersForDate("2026-12-03").map((o) => o.id)).toEqual(["frutas_verduras", "panesa"]);
  });

  it("schedules Panesa and Economato on Wednesday and Friday", () => {
    // 2026-12-02 Wednesday, 2026-12-04 Friday
    expect(getOrdersForDate("2026-12-02").map((o) => o.id)).toEqual(["panesa", "economato"]);
    expect(getOrdersForDate("2026-12-04").map((o) => o.id)).toEqual(["panesa", "economato"]);
    const panesa = getOrdersForDate("2026-12-04").find((o) => o.id === "panesa");
    expect(panesa?.deadline).toBe("De 06:00 a 15:00");
    expect(panesa?.channel).toContain("WhatsApp");
    expect(panesa?.channel).toContain("correo electrónico");
  });

  it("schedules only Pastelería on Saturday (until Monday) and no orders on Sunday", () => {
    // 2026-11-28 Saturday, 2026-11-29 Sunday
    const sat = getOrdersForDate("2026-11-28");
    expect(sat.map((o) => o.id)).toEqual(["pasteleria"]);
    expect(sat[0]?.detail).toBe("Pedido del sábado hasta el lunes");
    expect(sat[0]?.deadline).toContain("10:00");
    expect(getOrdersForDate("2026-11-29")).toEqual([]);
  });

  it("counts completed and pending orders for the day", () => {
    expect(getOrdersSummaryForDate("2026-12-04", { panesa: true })).toEqual({ total: 2, completed: 1, pending: 1 });
  });
});