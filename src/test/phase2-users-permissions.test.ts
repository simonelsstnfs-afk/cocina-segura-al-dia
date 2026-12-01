import { describe, expect, it } from "vitest";
import { createDefaultKitchenConfig, createEmptyDraft } from "@/lib/appcc-data";
import {
  isKitchenMainAdmin,
  reconcileNonAdminDraftUpdate,
  sanitizeDraftForNonAdminRead,
  type KitchenInfo,
} from "@/lib/kitchen-sync";
import {
  mergeSuppliersStateForNonAdmin,
  redactSuppliersStateForNonAdmin,
  type SuppliersWorkspaceState,
} from "@/lib/suppliers-data";
import { generateRecoveryCodes, hashRecoveryCode } from "@/server/auth";

function makeSuppliersFixture(): SuppliersWorkspaceState {
  return {
    version: 1,
    monthlyBudgetEur: 2400,
    suppliers: [
      {
        id: "sup-frutas",
        name: "Frutas García",
        category: "frutas_verduras",
        active: true,
        weekdays: [1, 3, 5],
        deadlineTime: "10:00",
        whatsappPhone: "600111222",
        email: "pedidos@frutas.example",
        channel: "WhatsApp",
        notes: "Entregar en muelle",
        products: [
          { id: "p-tomate", name: "Tomate rama", unit: "kg", defaultQty: 10, unitPriceEur: 2.5 },
          { id: "p-cebolla", name: "Cebolla", unit: "kg", defaultQty: 5, unitPriceEur: 1.4 },
        ],
      },
    ],
    purchaseLog: [
      {
        id: "ord-1",
        dateKey: "2026-12-01",
        createdAt: "2026-12-01T09:00:00.000Z",
        createdBy: "Norman (Admin)",
        supplierId: "sup-frutas",
        supplierName: "Frutas García",
        items: [{ productId: "p-tomate", name: "Tomate rama", qty: 10, unit: "kg", unitPriceEur: 2.5 }],
        estimatedTotalEur: 25,
        actualTotalEur: 26.5,
        invoiceRef: "FAC-1001",
        sentVia: "whatsapp",
      },
    ],
  };
}

describe("Phase 2 — Role resolution, price redaction & non-admin reconciliation", () => {
  it("resolves admin role via memberRole first and falls back to createdBy", () => {
    const promoted: KitchenInfo = {
      id: "k1",
      name: "Cocina",
      inviteCode: "ABC12345",
      createdBy: "owner-id",
      memberRole: "admin",
    };
    expect(isKitchenMainAdmin(promoted, "other-member")).toBe(true);

    const demotedOwner: KitchenInfo = {
      ...promoted,
      memberRole: "segundo",
    };
    expect(isKitchenMainAdmin(demotedOwner, "owner-id")).toBe(false);

    const legacyCached: KitchenInfo = {
      id: "k1",
      name: "Cocina",
      inviteCode: "ABC12345",
      createdBy: "owner-id",
    };
    expect(isKitchenMainAdmin(legacyCached, "owner-id")).toBe(true);
    expect(isKitchenMainAdmin(legacyCached, "other-id")).toBe(false);
    expect(isKitchenMainAdmin(null, "owner-id")).toBe(false);
  });

  it("strips prices, monthly budget, and invoices when redacting suppliers state", () => {
    const redacted = redactSuppliersStateForNonAdmin(makeSuppliersFixture());

    expect(redacted.monthlyBudgetEur).toBeNull();
    expect(redacted.suppliers[0]?.products[0]).not.toHaveProperty("unitPriceEur");
    expect(redacted.suppliers[0]?.products[0]?.name).toBe("Tomate rama");
    expect(redacted.purchaseLog[0]?.estimatedTotalEur).toBe(0);
    expect(redacted.purchaseLog[0]).not.toHaveProperty("actualTotalEur");
    expect(redacted.purchaseLog[0]).not.toHaveProperty("invoiceRef");
    expect(redacted.purchaseLog[0]?.items[0]).not.toHaveProperty("unitPriceEur");
  });

  it("allows segundo to edit suppliers, add catalog items & place orders while preserving admin prices", () => {
    const existing = makeSuppliersFixture();

    const incomingFromSegundo: SuppliersWorkspaceState = {
      version: 1,
      monthlyBudgetEur: 999999,
      suppliers: [
        {
          ...existing.suppliers[0]!,
          products: [
            { id: "p-tomate", name: "Tomate rama", unit: "kg", defaultQty: 12, unitPriceEur: 99 },
            { id: "p-ajo", name: "Ajo morado", unit: "kg", defaultQty: 2, unitPriceEur: 50 },
          ],
        },
        {
          id: "sup-pescado",
          name: "Pescados Costa",
          category: "pescaderia",
          active: true,
          weekdays: [2, 4],
          deadlineTime: "09:30",
          whatsappPhone: "600999888",
          email: "",
          channel: "WhatsApp",
          notes: "",
          products: [{ id: "p-merluza", name: "Merluza", unit: "kg", defaultQty: 8, unitPriceEur: 40 }],
        },
      ],
      purchaseLog: [
        // Attempted overwrite of historical order should be ignored
        {
          ...existing.purchaseLog[0]!,
          estimatedTotalEur: 0,
          actualTotalEur: 1,
        },
        // New order placed by Segundo without visible prices
        {
          id: "ord-2-segundo",
          dateKey: "2026-12-01",
          createdAt: "2026-12-01T11:00:00.000Z",
          createdBy: "Segundo",
          supplierId: "sup-frutas",
          supplierName: "Frutas García",
          items: [{ productId: "p-tomate", name: "Tomate rama", qty: 4, unit: "kg" }],
          estimatedTotalEur: 0,
          actualTotalEur: 1234,
          invoiceRef: "FORGED",
          sentVia: "whatsapp",
        },
      ],
    };

    const merged = mergeSuppliersStateForNonAdmin(existing, incomingFromSegundo);

    // Budget and historical order stay intact
    expect(merged.monthlyBudgetEur).toBe(2400);
    expect(merged.purchaseLog).toHaveLength(2);
    const preservedOrder = merged.purchaseLog.find((r) => r.id === "ord-1");
    expect(preservedOrder?.actualTotalEur).toBe(26.5);
    expect(preservedOrder?.invoiceRef).toBe("FAC-1001");

    // Operational supplier & catalog updates are kept, existing price preserved, injected prices stripped
    expect(merged.suppliers).toHaveLength(2);
    expect(merged.suppliers[0]?.products.find((p) => p.id === "p-tomate")?.defaultQty).toBe(12);
    expect(merged.suppliers[0]?.products.find((p) => p.id === "p-tomate")?.unitPriceEur).toBe(2.5);
    expect(merged.suppliers[0]?.products.find((p) => p.id === "p-ajo")).not.toHaveProperty("unitPriceEur");
    expect(merged.suppliers[1]?.products[0]).not.toHaveProperty("unitPriceEur");

    // New order placed by Segundo is enriched server-side with catalog price (4 * 2.5 = 10), no forged invoice
    const newOrder = merged.purchaseLog.find((r) => r.id === "ord-2-segundo");
    expect(newOrder?.estimatedTotalEur).toBe(10);
    expect(newOrder?.items[0]?.unitPriceEur).toBe(2.5);
    expect(newOrder).not.toHaveProperty("actualTotalEur");
    expect(newOrder).not.toHaveProperty("invoiceRef");
  });

  it("locks customization fields in reconcileNonAdminDraftUpdate while keeping daily task progress", () => {
    const existing = createEmptyDraft("2026-12-01");
    existing.fryers = [
      { id: "f1", name: "Freidora Izquierda", filtered: false, polars: "", lastChange: "2026-11-28", nextChange: "" },
    ];
    existing.kitchenConfig = { ...createDefaultKitchenConfig(), hiddenTaskKeys: ["manana::0"] };
    existing.fryerLimit = "20";
    existing.jars.intervalDays = "7";
    existing.buffetOpening.season = "verano";
    existing.suppliersState = makeSuppliersFixture();

    const incomingFromSegundo = createEmptyDraft("2026-12-01");
    incomingFromSegundo.fryers = [
      { id: "f1", name: "HACKEADA", filtered: true, polars: "12", lastChange: "2026-12-01", nextChange: "2026-12-05" },
      { id: "f2", name: "Freidora Nueva", filtered: false, polars: "", lastChange: "", nextChange: "" },
    ];
    incomingFromSegundo.kitchenConfig = { ...createDefaultKitchenConfig(), hiddenTaskKeys: ["tarde::0"] };
    incomingFromSegundo.fryerLimit = "99";
    incomingFromSegundo.jars = { lastChange: "2026-12-01", intervalDays: "90" };
    incomingFromSegundo.buffetOpening = { ...incomingFromSegundo.buffetOpening, season: "invierno", lunchOk: true };
    incomingFromSegundo.checks["manana::0"] = true;

    const reconciled = reconcileNonAdminDraftUpdate(existing, incomingFromSegundo);

    expect(reconciled.kitchenConfig?.hiddenTaskKeys).toEqual(["manana::0"]);
    expect(reconciled.fryerLimit).toBe("20");
    expect(reconciled.fryers).toHaveLength(1);
    expect(reconciled.fryers[0]?.name).toBe("Freidora Izquierda");
    expect(reconciled.fryers[0]?.filtered).toBe(true);
    expect(reconciled.fryers[0]?.polars).toBe("12");
    expect(reconciled.jars.intervalDays).toBe("7");
    expect(reconciled.jars.lastChange).toBe("2026-12-01");
    expect(reconciled.buffetOpening.season).toBe("verano");
    expect(reconciled.buffetOpening.lunchOk).toBe(true);
    expect(reconciled.checks["manana::0"]).toBe(true);

    const sanitized = sanitizeDraftForNonAdminRead(reconciled);
    expect(sanitized.suppliersState?.monthlyBudgetEur).toBeNull();
  });

  it("generates formatted admin recovery codes and hashes case/hyphen insensitively", () => {
    const codes = generateRecoveryCodes(6);
    expect(codes).toHaveLength(6);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    }
    const sample = codes[0]!;
    const stripped = sample.replace(/-/g, "").toLowerCase();
    expect(hashRecoveryCode(sample)).toBe(hashRecoveryCode(`  ${stripped}  `));
  });
});
