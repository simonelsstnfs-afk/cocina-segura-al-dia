import { describe, expect, it } from "vitest";
import { buildSanidadReport, createEmptyDraft } from "@/lib/appcc-data";
import {
  KITCHEN_ORDERS,
  getOrdersForDate,
  getOrdersSummaryForDate,
  normalizeOrdersDone,
} from "@/lib/kitchen-orders";
import { normalizeDraftForDay } from "@/lib/kitchen-sync";
import { buildAutomaticReminders, buildNotificationsSummary } from "@/lib/reminders-engine";
import {
  buildPurchasesCsv,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  calculateOrderEstimatedTotal,
  computeEconomicSummary,
  createDefaultSuppliersState,
  formatWeekdaysSummary,
  normalizeSuppliersState,
  sanitizeWhatsAppPhone,
  supplierProfilesToOrderRules,
  type PurchaseRecord,
} from "@/lib/suppliers-data";

describe("suppliers-data & 360° workspace (Hito 3.6)", () => {
  it("builds default suppliers matching KITCHEN_ORDERS and formats weekday summaries", () => {
    const state = createDefaultSuppliersState();
    const rules = supplierProfilesToOrderRules(state.suppliers);

    expect(rules.map((r) => r.id)).toEqual(KITCHEN_ORDERS.map((k) => k.id));
    expect(getOrdersForDate("2026-11-30", rules).map((o) => o.id)).toEqual(
      getOrdersForDate("2026-11-30").map((o) => o.id),
    );
    expect(formatWeekdaysSummary([1, 2, 4])).toBe("Lunes, martes y jueves");
    expect(formatWeekdaysSummary([1, 2, 3, 4, 5])).toBe("Lunes a viernes");
  });

  it("supports custom suppliers, custom order deadlines, normalized custom keys, and automatic reminders", () => {
    const state = createDefaultSuppliersState();
    state.suppliers.push({
      id: "sup_pescado",
      name: "Pescados Bahía",
      category: "pescaderia",
      active: true,
      weekdays: [6], // Saturday (2026-11-28)
      deadlineTime: "11:00",
      whatsappPhone: "600 112 233",
      email: "",
      channel: "WhatsApp",
      notes: "Fresco del día",
      products: [
        { id: "p1", name: "Merluza fresca", unit: "kg", defaultQty: 8, unitPriceEur: 12.5 },
      ],
    });

    const rules = supplierProfilesToOrderRules(state.suppliers);
    const satOrders = getOrdersForDate("2026-11-28", rules);
    expect(satOrders.map((o) => o.id)).toEqual(["pasteleria", "sup_pescado"]);

    const done = normalizeOrdersDone({ pasteleria: true, sup_pescado: true, empty: false });
    expect(done).toEqual({ pasteleria: true, sup_pescado: true });
    expect(getOrdersSummaryForDate("2026-11-28", { sup_pescado: true }, rules)).toEqual({
      total: 2,
      completed: 1,
      pending: 1,
    });

    const draft = createEmptyDraft("2026-11-28");
    draft.suppliersState = state;
    draft.ordersDone = { pasteleria: true };

    // 10:40 AM -> 20 min before sup_pescado 11:00 deadline => critical alert pointing to proveedores
    const alerts = buildAutomaticReminders({
      draft,
      dateKey: "2026-11-28",
      nowMinutes: 10 * 60 + 40,
      supplierRules: rules,
    });
    const fishAlert = alerts.find((a) => a.id === "auto-order-sup_pescado");
    expect(fishAlert).toBeDefined();
    expect(fishAlert?.priority).toBe("critical");
    expect(fishAlert?.actionTarget).toBe("proveedores");

    const summary = buildNotificationsSummary({
      draft,
      dateKey: "2026-11-28",
      nowMinutes: 10 * 60 + 40,
      currentShift: "manana",
      supplierRules: rules,
    });
    expect(summary.urgentAlerts.some((a) => a.id === "auto-order-sup_pescado")).toBe(true);
  });

  it("formats WhatsApp phones, generates order messages and deep links", () => {
    expect(sanitizeWhatsAppPhone("600 123 456")).toBe("34600123456");
    expect(sanitizeWhatsAppPhone("+34 611-22-33-44")).toBe("34611223344");
    expect(sanitizeWhatsAppPhone("123")).toBe("");

    const message = buildWhatsAppOrderMessage({
      kitchenName: "Cocina Hotel",
      supplierName: "Frutas Pepe",
      dateKey: "2026-11-28",
      items: [
        { name: "Tomate rama", qty: 10, unit: "kg", unitPriceEur: 2.2 },
        { name: "Lechuga iceberg", qty: 2, unit: "caja", unitPriceEur: 9 },
      ],
      note: "Entregar antes de las 09:00",
      senderName: "Norman",
    });

    expect(message).toContain("Cocina Hotel");
    expect(message).toContain("- 10 kg · Tomate rama");
    expect(message).toContain("Entregar antes de las 09:00");
    expect(calculateOrderEstimatedTotal([
      { name: "Tomate rama", qty: 10, unit: "kg", unitPriceEur: 2.2 },
      { name: "Lechuga iceberg", qty: 2, unit: "caja", unitPriceEur: 9 },
    ])).toBe(40);

    const url = buildWhatsAppUrl("600 123 456", message);
    expect(url).toMatch(/^https:\/\/wa\.me\/34600123456\?text=/);
    expect(buildWhatsAppUrl("abc", message)).toBeNull();
  });

  it("computes monthly/weekly economic summary, budget %, CSV export, and keeps Sanidad reports completely isolated", () => {
    const log: PurchaseRecord[] = [
      {
        id: "r1",
        dateKey: "2026-11-28",
        createdAt: "2026-11-28T09:00:00Z",
        createdBy: "Norman",
        supplierId: "frutas_verduras",
        supplierName: "Frutas y verduras",
        items: [{ name: "Tomate", qty: 10, unit: "kg", unitPriceEur: 2 }],
        estimatedTotalEur: 20,
        actualTotalEur: 22.5,
        invoiceRef: "ALB-101",
        sentVia: "whatsapp",
      },
      {
        id: "r2",
        dateKey: "2026-11-05",
        createdAt: "2026-11-05T09:00:00Z",
        createdBy: "Norman",
        supplierId: "economato",
        supplierName: "Economato",
        items: [{ name: "Aceite oliva", qty: 4, unit: "garrafa", unitPriceEur: 25 }],
        estimatedTotalEur: 100,
        sentVia: "copiado",
      },
    ];

    const eco = computeEconomicSummary(log, "2026-11-28", 500);
    expect(eco.monthTotalEur).toBe(122.5); // 22.5 (actual override) + 100 (estimated)
    expect(eco.last7DaysTotalEur).toBe(22.5); // only 2026-11-28 is in last 7 days
    expect(eco.monthOrderCount).toBe(2);
    expect(eco.budgetUsedPercent).toBe(25);
    expect(eco.bySupplier[0]).toEqual({
      supplierId: "economato",
      supplierName: "Economato",
      totalEur: 100,
      orderCount: 1,
    });

    const csv = buildPurchasesCsv(log);
    expect(csv).toContain("ALB-101");
    expect(csv).toContain("22.50");

    // Verify Sanidad report does NOT contain supplier WhatsApp phones, invoice refs, or EUR costs
    const draft = createEmptyDraft("2026-11-28");
    draft.suppliersState = {
      version: 1,
      monthlyBudgetEur: 500,
      suppliers: [
        {
          id: "sup_secret",
          name: "Proveedor Privado Costes",
          category: "carniceria",
          active: true,
          weekdays: [1],
          deadlineTime: "10:00",
          whatsappPhone: "699888777",
          email: "costes@privado.es",
          channel: "WhatsApp",
          notes: "Tarifa confidencial",
          products: [{ id: "p1", name: "Solomillo", unit: "kg", defaultQty: 5, unitPriceEur: 32 }],
        },
      ],
      purchaseLog: log,
    };

    const sanidad = buildSanidadReport([], draft.temps, draft.fryers, draft.fryerLimit, draft.dateKey);
    expect(sanidad).not.toContain("699888777");
    expect(sanidad).not.toContain("ALB-101");
    expect(sanidad).not.toContain("Tarifa confidencial");

    // Midnight rollover keeps suppliers catalog, budget, and purchase log intact
    const rolled = normalizeDraftForDay(draft, "2026-11-29");
    expect(rolled.suppliersState?.monthlyBudgetEur).toBe(500);
    expect(rolled.suppliersState?.purchaseLog).toHaveLength(2);
    expect(rolled.suppliersState?.suppliers[0]?.whatsappPhone).toBe("699888777");
    expect(normalizeSuppliersState(null).suppliers).toHaveLength(4);
  });
});
