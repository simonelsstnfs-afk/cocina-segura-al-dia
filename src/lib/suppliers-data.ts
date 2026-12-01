import {
  addDaysToDateKeyStrict as shiftDateKeyLocal,
  isValidDateKey,
} from "./date-keys";
import { KITCHEN_ORDERS, type KitchenOrderRule } from "./kitchen-orders";

export type SupplierCategory =
  | "frutas_verduras"
  | "carniceria"
  | "pescaderia"
  | "panaderia"
  | "economato"
  | "bebidas"
  | "limpieza"
  | "otro";

export const SUPPLIER_CATEGORY_LABELS: Record<SupplierCategory, string> = {
  frutas_verduras: "Frutas y verduras",
  carniceria: "Carnicería",
  pescaderia: "Pescadería",
  panaderia: "Panadería / Pastelería",
  economato: "Economato / Secos",
  bebidas: "Bebidas",
  limpieza: "Limpieza / Químicos",
  otro: "Otros",
};

export const PRODUCT_UNIT_OPTIONS = [
  "kg",
  "ud",
  "caja",
  "L",
  "pack",
  "bandeja",
  "garrafa",
  "saco",
] as const;

export interface SupplierProduct {
  id: string;
  name: string;
  unit: string;
  defaultQty: number;
  unitPriceEur?: number | undefined;
  notes?: string | undefined;
}

export interface SupplierProfile {
  id: string;
  name: string;
  category: SupplierCategory;
  active: boolean;
  weekdays: number[];
  deadlineTime: string;
  whatsappPhone: string;
  email: string;
  channel: string;
  notes: string;
  detailByWeekday?: Partial<Record<number, string>> | undefined;
  products: SupplierProduct[];
}

export interface OrderLineItem {
  productId?: string | undefined;
  name: string;
  qty: number;
  unit: string;
  unitPriceEur?: number | undefined;
}

export interface PurchaseRecord {
  id: string;
  dateKey: string;
  createdAt: string;
  createdBy: string;
  supplierId: string;
  supplierName: string;
  items: OrderLineItem[];
  estimatedTotalEur: number;
  actualTotalEur?: number | undefined;
  invoiceRef?: string | undefined;
  sentVia: "whatsapp" | "copiado" | "manual";
  notes?: string | undefined;
}

export interface SuppliersWorkspaceState {
  version: 1;
  suppliers: SupplierProfile[];
  monthlyBudgetEur: number | null;
  purchaseLog: PurchaseRecord[];
}

const MAX_PURCHASE_LOG_ENTRIES = 300;

const WEEKDAY_NAMES_FULL: Record<number, string> = {
  0: "domingo",
  1: "lunes",
  2: "martes",
  3: "miércoles",
  4: "jueves",
  5: "viernes",
  6: "sábado",
};

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const BUILT_IN_CATEGORIES: Record<string, SupplierCategory> = {
  frutas_verduras: "frutas_verduras",
  panesa: "panaderia",
  pasteleria: "panaderia",
  economato: "economato",
};

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function parsePositiveNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const num = typeof raw === "string" ? Number(raw.trim().replace(",", ".")) : Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 1_000_000) return undefined;
  return roundCurrency(num);
}

function sanitizeHHMM(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const match = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallback;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function isValidCategory(raw: unknown): raw is SupplierCategory {
  return typeof raw === "string" && raw in SUPPLIER_CATEGORY_LABELS;
}

function isValidSentVia(raw: unknown): raw is PurchaseRecord["sentVia"] {
  return raw === "whatsapp" || raw === "copiado" || raw === "manual";
}

/** Formats a list of weekday indices (0..6) into a readable Spanish summary. */
export function formatWeekdaysSummary(weekdays: ReadonlyArray<number>): string {
  const unique = Array.from(
    new Set(weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  ).sort((a, b) => WEEKDAY_ORDER.indexOf(a as (typeof WEEKDAY_ORDER)[number]) - WEEKDAY_ORDER.indexOf(b as (typeof WEEKDAY_ORDER)[number]));

  if (unique.length === 0) return "Sin días fijos (bajo demanda)";
  if (unique.length === 7) return "Todos los días";
  if (unique.length === 5 && unique.join(",") === "1,2,3,4,5") return "Lunes a viernes";

  const names = unique.map((d) => WEEKDAY_NAMES_FULL[d] ?? "");
  const first = names[0] ?? "";
  const capitalizedFirst = first.charAt(0).toUpperCase() + first.slice(1);
  if (names.length === 1) return capitalizedFirst;
  const last = names[names.length - 1] ?? "";
  const middle = names.slice(1, -1);
  return [capitalizedFirst, ...middle].join(", ") + ` y ${last}`;
}

/** Builds the initial supplier catalog preserving the 4 default kitchen suppliers. */
export function createDefaultSuppliersState(): SuppliersWorkspaceState {
  const suppliers: SupplierProfile[] = KITCHEN_ORDERS.map((rule) => ({
    id: rule.id,
    name: rule.name,
    category: BUILT_IN_CATEGORIES[rule.id] ?? "otro",
    active: true,
    weekdays: [...rule.weekdays],
    deadlineTime: rule.deadlineTime ?? "10:00",
    whatsappPhone: "",
    email: "",
    channel: rule.channel,
    notes: "",
    ...(rule.detailByWeekday ? { detailByWeekday: { ...rule.detailByWeekday } } : {}),
    products: [],
  }));

  return {
    version: 1,
    suppliers,
    monthlyBudgetEur: null,
    purchaseLog: [],
  };
}

function normalizeProductsList(raw: unknown): SupplierProduct[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const products: SupplierProduct[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item["id"] === "string" ? item["id"].trim() : "";
    const name = typeof item["name"] === "string" ? item["name"].trim() : "";
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const unit =
      typeof item["unit"] === "string" && item["unit"].trim() ? item["unit"].trim() : "ud";
    const qty = parsePositiveNumber(item["defaultQty"]);
    const unitPriceEur = parsePositiveNumber(item["unitPriceEur"]);
    const notes = typeof item["notes"] === "string" ? item["notes"].trim() : "";
    const prod: SupplierProduct = {
      id,
      name,
      unit,
      defaultQty: qty !== undefined && qty > 0 ? qty : 1,
    };
    if (unitPriceEur !== undefined) prod.unitPriceEur = unitPriceEur;
    if (notes) prod.notes = notes;
    products.push(prod);
  }
  return products;
}

function normalizeOrderItems(raw: unknown): OrderLineItem[] {
  if (!Array.isArray(raw)) return [];
  const items: OrderLineItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    const name = typeof row["name"] === "string" ? row["name"].trim() : "";
    if (!name) continue;
    const qty = parsePositiveNumber(row["qty"]);
    const unit = typeof row["unit"] === "string" && row["unit"].trim() ? row["unit"].trim() : "ud";
    const unitPriceEur = parsePositiveNumber(row["unitPriceEur"]);
    const line: OrderLineItem = {
      name,
      qty: qty !== undefined && qty > 0 ? qty : 1,
      unit,
    };
    if (typeof row["productId"] === "string" && row["productId"].trim()) {
      line.productId = row["productId"].trim();
    }
    if (unitPriceEur !== undefined) line.unitPriceEur = unitPriceEur;
    items.push(line);
  }
  return items;
}

/** Normalizes persisted supplier workspace data, discarding malformed entries. */
export function normalizeSuppliersState(raw: unknown): SuppliersWorkspaceState {
  const fallback = createDefaultSuppliersState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fallback;
  const row = raw as Record<string, unknown>;

  let suppliers: SupplierProfile[];
  if (Array.isArray(row["suppliers"])) {
    const seenIds = new Set<string>();
    suppliers = [];
    for (const entry of row["suppliers"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const id = typeof item["id"] === "string" ? item["id"].trim() : "";
      const name = typeof item["name"] === "string" ? item["name"].trim() : "";
      if (!id || !name || seenIds.has(id)) continue;
      seenIds.add(id);

      const weekdays = Array.isArray(item["weekdays"])
        ? Array.from(
            new Set(
              item["weekdays"].filter(
                (d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6,
              ),
            ),
          )
        : [];

      const rawDetails = item["detailByWeekday"];
      let detailByWeekday: Partial<Record<number, string>> | undefined;
      if (rawDetails && typeof rawDetails === "object" && !Array.isArray(rawDetails)) {
        const parsedDetails: Partial<Record<number, string>> = {};
        for (const [k, v] of Object.entries(rawDetails as Record<string, unknown>)) {
          const dayNum = Number(k);
          if (Number.isInteger(dayNum) && dayNum >= 0 && dayNum <= 6 && typeof v === "string" && v.trim()) {
            parsedDetails[dayNum] = v.trim();
          }
        }
        if (Object.keys(parsedDetails).length > 0) detailByWeekday = parsedDetails;
      }

      suppliers.push({
        id,
        name,
        category: isValidCategory(item["category"]) ? item["category"] : "otro",
        active: item["active"] !== false,
        weekdays,
        deadlineTime: sanitizeHHMM(item["deadlineTime"], "10:00"),
        whatsappPhone: typeof item["whatsappPhone"] === "string" ? item["whatsappPhone"].trim() : "",
        email: typeof item["email"] === "string" ? item["email"].trim() : "",
        channel:
          typeof item["channel"] === "string" && item["channel"].trim()
            ? item["channel"].trim()
            : "WhatsApp",
        notes: typeof item["notes"] === "string" ? item["notes"].trim() : "",
        ...(detailByWeekday ? { detailByWeekday } : {}),
        products: normalizeProductsList(item["products"]),
      });
    }
  } else {
    suppliers = fallback.suppliers;
  }

  const rawBudget = parsePositiveNumber(row["monthlyBudgetEur"]);
  const monthlyBudgetEur = rawBudget !== undefined && rawBudget > 0 ? rawBudget : null;

  const purchaseLog: PurchaseRecord[] = [];
  const seenPurchaseIds = new Set<string>();
  if (Array.isArray(row["purchaseLog"])) {
    for (const entry of row["purchaseLog"]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const id = typeof item["id"] === "string" ? item["id"].trim() : "";
      const dateKey = isValidDateKey(item["dateKey"]) ? item["dateKey"].trim() : "";
      const supplierId = typeof item["supplierId"] === "string" ? item["supplierId"].trim() : "";
      const supplierName =
        typeof item["supplierName"] === "string" ? item["supplierName"].trim() : "";
      if (!id || !dateKey || !supplierId || !supplierName || seenPurchaseIds.has(id)) continue;
      seenPurchaseIds.add(id);

      const items = normalizeOrderItems(item["items"]);
      const estimated =
        parsePositiveNumber(item["estimatedTotalEur"]) ?? calculateOrderEstimatedTotal(items);
      const actual = parsePositiveNumber(item["actualTotalEur"]);
      const invoiceRef =
        typeof item["invoiceRef"] === "string" ? item["invoiceRef"].trim() : "";
      const notes = typeof item["notes"] === "string" ? item["notes"].trim() : "";

      const record: PurchaseRecord = {
        id,
        dateKey,
        createdAt: typeof item["createdAt"] === "string" ? item["createdAt"] : "",
        createdBy:
          typeof item["createdBy"] === "string" && item["createdBy"].trim()
            ? item["createdBy"].trim()
            : "Cocina",
        supplierId,
        supplierName,
        items,
        estimatedTotalEur: estimated,
        sentVia: isValidSentVia(item["sentVia"]) ? item["sentVia"] : "manual",
      };
      if (actual !== undefined) record.actualTotalEur = actual;
      if (invoiceRef) record.invoiceRef = invoiceRef;
      if (notes) record.notes = notes;
      purchaseLog.push(record);
    }
  }

  return {
    version: 1,
    suppliers,
    monthlyBudgetEur,
    purchaseLog: purchaseLog.slice(0, MAX_PURCHASE_LOG_ENTRIES),
  };
}

/** Converts active supplier profiles into daily order rules used by Mi Turno and Alerts. */
export function supplierProfilesToOrderRules(
  suppliers: ReadonlyArray<SupplierProfile>,
): KitchenOrderRule[] {
  return suppliers
    .filter((s) => s.active)
    .map((s) => {
      const builtIn = KITCHEN_ORDERS.find((k) => k.id === s.id);
      const daysSummary = formatWeekdaysSummary(s.weekdays);
      const deadlineSummary =
        builtIn && builtIn.deadlineTime === s.deadlineTime
          ? builtIn.deadlineSummary
          : `Enviar antes de las ${s.deadlineTime}`;
      return {
        id: s.id,
        name: s.name,
        weekdays: [...s.weekdays],
        daysSummary,
        deadlineSummary,
        deadlineTime: s.deadlineTime,
        channel: s.channel || (s.whatsappPhone ? `WhatsApp (${s.whatsappPhone})` : "Pedido habitual"),
        ...(s.detailByWeekday ? { detailByWeekday: s.detailByWeekday } : {}),
      };
    });
}

/** Sanitizes a WhatsApp phone number, automatically adding Spanish prefix `34` for 9-digit local mobile/landline numbers. */
export function sanitizeWhatsAppPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    digits = `34${digits}`;
  }
  return digits.length >= 8 ? digits : "";
}

/** Calculates estimated total in EUR for an order line item list. */
export function calculateOrderEstimatedTotal(items: ReadonlyArray<OrderLineItem>): number {
  let total = 0;
  for (const item of items) {
    if (item.qty > 0 && item.unitPriceEur !== undefined && item.unitPriceEur > 0) {
      total += item.qty * item.unitPriceEur;
    }
  }
  return roundCurrency(total);
}

/** Formats a clean Spanish order message ready for WhatsApp or email. */
export function buildWhatsAppOrderMessage(params: {
  kitchenName: string;
  supplierName: string;
  dateKey: string;
  items: ReadonlyArray<OrderLineItem>;
  note?: string | undefined;
  senderName?: string | undefined;
}): string {
  const { kitchenName, supplierName, dateKey, items, note, senderName } = params;
  const header = `Hola ${supplierName}, pedido de *${kitchenName}* (${dateKey || "Hoy"}):`;
  const lines = items
    .filter((i) => i.name.trim() && i.qty > 0)
    .map((i) => `- ${i.qty} ${i.unit} · ${i.name.trim()}`);
  const parts = [header, "", ...lines];
  if (note && note.trim()) {
    parts.push("", `Nota: ${note.trim()}`);
  }
  if (senderName && senderName.trim()) {
    parts.push("", `Gracias, ${senderName.trim()}.`);
  } else {
    parts.push("", "Gracias.");
  }
  return parts.join("\n");
}

/** Builds a `https://wa.me/...` deep link for opening WhatsApp with a pre-filled order message. */
export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const cleanDigits = sanitizeWhatsAppPhone(phone);
  if (!cleanDigits) return null;
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
}

export interface SupplierSpendRow {
  supplierId: string;
  supplierName: string;
  totalEur: number;
  orderCount: number;
}

export interface EconomicSummary {
  monthKey: string;
  monthTotalEur: number;
  monthOrderCount: number;
  last7DaysTotalEur: number;
  monthlyBudgetEur: number | null;
  budgetUsedPercent: number | null;
  bySupplier: SupplierSpendRow[];
}

/** Computes monthly/weekly purchase totals and per-supplier breakdown (uses actual invoice amount when set, else estimate). */
export function computeEconomicSummary(
  log: ReadonlyArray<PurchaseRecord>,
  referenceDateKey: string,
  monthlyBudgetEur: number | null,
): EconomicSummary {
  const monthKey = isValidDateKey(referenceDateKey) ? referenceDateKey.slice(0, 7) : "";
  const weekStartKey = isValidDateKey(referenceDateKey)
    ? shiftDateKeyLocal(referenceDateKey, -6)
    : "";

  let monthTotalEur = 0;
  let monthOrderCount = 0;
  let last7DaysTotalEur = 0;
  const supplierMap = new Map<string, SupplierSpendRow>();

  for (const record of log) {
    const effectiveAmount = record.actualTotalEur ?? record.estimatedTotalEur;
    if (monthKey && record.dateKey.startsWith(monthKey)) {
      monthTotalEur += effectiveAmount;
      monthOrderCount += 1;

      const existing = supplierMap.get(record.supplierId);
      if (existing) {
        existing.totalEur = roundCurrency(existing.totalEur + effectiveAmount);
        existing.orderCount += 1;
      } else {
        supplierMap.set(record.supplierId, {
          supplierId: record.supplierId,
          supplierName: record.supplierName,
          totalEur: roundCurrency(effectiveAmount),
          orderCount: 1,
        });
      }
    }
    if (weekStartKey && record.dateKey >= weekStartKey && record.dateKey <= referenceDateKey) {
      last7DaysTotalEur += effectiveAmount;
    }
  }

  monthTotalEur = roundCurrency(monthTotalEur);
  last7DaysTotalEur = roundCurrency(last7DaysTotalEur);
  const bySupplier = Array.from(supplierMap.values()).sort((a, b) => b.totalEur - a.totalEur);
  const budgetUsedPercent =
    monthlyBudgetEur !== null && monthlyBudgetEur > 0
      ? Math.round((monthTotalEur / monthlyBudgetEur) * 100)
      : null;

  return {
    monthKey,
    monthTotalEur,
    monthOrderCount,
    last7DaysTotalEur,
    monthlyBudgetEur,
    budgetUsedPercent,
    bySupplier,
  };
}

function escapeCsvCell(value: string): string {
  const clean = value.replace(/"/g, '""');
  return `"${clean}"`;
}

/** Exports purchase and invoice records as a semicolon-separated UTF-8 CSV (Spanish Excel friendly). */
export function buildPurchasesCsv(log: ReadonlyArray<PurchaseRecord>): string {
  const header = [
    "Fecha",
    "Proveedor",
    "Albarán / Factura",
    "Canal",
    "Artículos",
    "Estimado (€)",
    "Importe Real (€)",
    "Importe Efectivo (€)",
    "Responsable",
    "Notas",
  ]
    .map(escapeCsvCell)
    .join(";");

  const rows = log.map((r) => {
    const effective = r.actualTotalEur ?? r.estimatedTotalEur;
    const itemsSummary = r.items.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(" | ");
    return [
      r.dateKey,
      r.supplierName,
      r.invoiceRef ?? "",
      r.sentVia,
      itemsSummary,
      r.estimatedTotalEur.toFixed(2),
      r.actualTotalEur !== undefined ? r.actualTotalEur.toFixed(2) : "",
      effective.toFixed(2),
      r.createdBy,
      r.notes ?? "",
    ]
      .map(escapeCsvCell)
      .join(";");
  });

  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}

/**
 * Strips all pricing, monthly budget, and invoice data from `SuppliersWorkspaceState`
 * before sending it to a non-admin (`segundo`) client.
 */
export function redactSuppliersStateForNonAdmin(
  state: SuppliersWorkspaceState,
): SuppliersWorkspaceState {
  return {
    version: 1,
    suppliers: state.suppliers.map((sup) => ({
      ...sup,
      products: sup.products.map(({ unitPriceEur: _price, ...prod }) => ({ ...prod })),
    })),
    monthlyBudgetEur: null,
    purchaseLog: state.purchaseLog.map((record) => {
      const {
        actualTotalEur: _actual,
        invoiceRef: _inv,
        ...rest
      } = record;
      return {
        ...rest,
        estimatedTotalEur: 0,
        items: record.items.map(({ unitPriceEur: _itemPrice, ...item }) => ({ ...item })),
      };
    }),
  };
}

/**
 * Reconciles a non-admin (`segundo`) update to `SuppliersWorkspaceState`:
 * allows operational supplier/catalog edits and appending new purchase orders while
 * preserving existing product prices, `monthlyBudgetEur`, and historical economic records.
 */
export function mergeSuppliersStateForNonAdmin(
  existing: SuppliersWorkspaceState,
  incoming: SuppliersWorkspaceState,
): SuppliersWorkspaceState {
  const priceByProductId = new Map<string, number>();
  const priceByProductName = new Map<string, number>();

  for (const sup of existing.suppliers) {
    for (const prod of sup.products) {
      if (prod.unitPriceEur !== undefined) {
        priceByProductId.set(`${sup.id}::${prod.id}`, prod.unitPriceEur);
        priceByProductName.set(`${sup.id}::${prod.name.trim().toLowerCase()}`, prod.unitPriceEur);
      }
    }
  }

  const mergedSuppliers: SupplierProfile[] = incoming.suppliers.map((sup) => ({
    ...sup,
    products: sup.products.map(({ unitPriceEur: _clientPrice, ...prod }) => {
      const preservedPrice = priceByProductId.get(`${sup.id}::${prod.id}`);
      return preservedPrice !== undefined
        ? { ...prod, unitPriceEur: preservedPrice }
        : { ...prod };
    }),
  }));

  const existingIds = new Set(existing.purchaseLog.map((r) => r.id));
  const newlyAdded: PurchaseRecord[] = [];
  for (const record of incoming.purchaseLog) {
    if (existingIds.has(record.id)) continue;
    existingIds.add(record.id);
    const enrichedItems: OrderLineItem[] = record.items.map(
      ({ unitPriceEur: _clientItemPrice, ...item }) => {
        const matchedPrice =
          (item.productId
            ? priceByProductId.get(`${record.supplierId}::${item.productId}`)
            : undefined) ??
          priceByProductName.get(`${record.supplierId}::${item.name.trim().toLowerCase()}`);
        return matchedPrice !== undefined ? { ...item, unitPriceEur: matchedPrice } : { ...item };
      },
    );
    const { actualTotalEur: _actual, invoiceRef: _inv, ...rest } = record;
    newlyAdded.push({
      ...rest,
      items: enrichedItems,
      estimatedTotalEur: calculateOrderEstimatedTotal(enrichedItems),
    });
  }

  return {
    version: 1,
    suppliers: mergedSuppliers,
    monthlyBudgetEur: existing.monthlyBudgetEur,
    purchaseLog: [...newlyAdded, ...existing.purchaseLog].slice(0, MAX_PURCHASE_LOG_ENTRIES),
  };
}
