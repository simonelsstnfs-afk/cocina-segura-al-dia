import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Euro,
  MessageCircle,
  Minus,
  PackagePlus,
  Pencil,
  Phone,
  Plus,
  Receipt,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { getWeekdayFromDateKey } from "@/lib/kitchen-schedule";
import {
  PRODUCT_UNIT_OPTIONS,
  SUPPLIER_CATEGORY_LABELS,
  buildPurchasesCsv,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  calculateOrderEstimatedTotal,
  computeEconomicSummary,
  formatWeekdaysSummary,
  sanitizeWhatsAppPhone,
  type OrderLineItem,
  type PurchaseRecord,
  type SupplierCategory,
  type SupplierProduct,
  type SupplierProfile,
  type SuppliersWorkspaceState,
} from "@/lib/suppliers-data";

interface SuppliersWorkspaceProps {
  state: SuppliersWorkspaceState;
  dateKey: string;
  ordersDone: Record<string, boolean>;
  kitchenName: string;
  senderName: string;
  isMainAdmin: boolean;
  onStateChange: (next: SuppliersWorkspaceState) => void;
  onRecordPurchase: (record: PurchaseRecord, markTodayDone: boolean) => void;
  onToggleOrderDone: (orderId: string, done: boolean) => void;
}

type SuppliersTabId = "pedido" | "catalogo" | "economia";

const WEEKDAY_CHIPS: Array<{ day: number; short: string }> = [
  { day: 1, short: "L" },
  { day: 2, short: "M" },
  { day: 3, short: "X" },
  { day: 4, short: "J" },
  { day: 5, short: "V" },
  { day: 6, short: "S" },
  { day: 0, short: "D" },
];

function parseOptionalEuro(raw: string): number | undefined {
  const clean = raw.trim().replace(",", ".");
  if (!clean) return undefined;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num * 100) / 100;
}

function buildInitialLinesForSupplier(supplier: SupplierProfile | undefined): OrderLineItem[] {
  if (!supplier) return [];
  return supplier.products.map((p) => ({
    productId: p.id,
    name: p.name,
    qty: p.defaultQty,
    unit: p.unit,
    ...(p.unitPriceEur !== undefined ? { unitPriceEur: p.unitPriceEur } : {}),
  }));
}

export function SuppliersWorkspace({
  state,
  dateKey,
  ordersDone,
  kitchenName,
  senderName,
  isMainAdmin,
  onStateChange,
  onRecordPurchase,
  onToggleOrderDone,
}: SuppliersWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<SuppliersTabId>("pedido");

  const todayWeekday = useMemo(
    () => (dateKey ? getWeekdayFromDateKey(dateKey) : null) ?? new Date().getDay(),
    [dateKey],
  );

  const orderedSuppliers = useMemo(() => {
    const active = state.suppliers.filter((s) => s.active);
    const dueToday = active.filter((s) => s.weekdays.includes(todayWeekday));
    const others = active.filter((s) => !s.weekdays.includes(todayWeekday));
    return [...dueToday, ...others];
  }, [state.suppliers, todayWeekday]);

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    () =>
      orderedSuppliers.find((s) => s.weekdays.includes(todayWeekday) && !ordersDone[s.id])?.id ??
      orderedSuppliers[0]?.id ??
      "",
  );

  useEffect(() => {
    if (!orderedSuppliers.some((s) => s.id === selectedSupplierId)) {
      setSelectedSupplierId(orderedSuppliers[0]?.id ?? "");
    }
  }, [orderedSuppliers, selectedSupplierId]);

  const selectedSupplier = useMemo(
    () => state.suppliers.find((s) => s.id === selectedSupplierId),
    [selectedSupplierId, state.suppliers],
  );

  // Per-supplier draft order lines in session
  const [draftLinesBySupplier, setDraftLinesBySupplier] = useState<
    Record<string, OrderLineItem[]>
  >({});
  const [orderNotesBySupplier, setOrderNotesBySupplier] = useState<Record<string, string>>({});

  // Quick ad-hoc item inside order builder
  const [quickItemName, setQuickItemName] = useState("");
  const [quickItemQty, setQuickItemQty] = useState("1");
  const [quickItemUnit, setQuickItemUnit] = useState("kg");
  const [quickItemPrice, setQuickItemPrice] = useState("");
  const [quickSaveToCatalog, setQuickSaveToCatalog] = useState(true);

  const currentLines = useMemo(() => {
    if (!selectedSupplier) return [];
    return (
      draftLinesBySupplier[selectedSupplier.id] ?? buildInitialLinesForSupplier(selectedSupplier)
    );
  }, [draftLinesBySupplier, selectedSupplier]);

  const setLinesForSelected = (nextLines: OrderLineItem[]) => {
    if (!selectedSupplier) return;
    setDraftLinesBySupplier((prev) => ({ ...prev, [selectedSupplier.id]: nextLines }));
  };

  const activeOrderLines = useMemo(
    () => currentLines.filter((l) => l.name.trim() && l.qty > 0),
    [currentLines],
  );
  const estimatedOrderTotal = useMemo(
    () => calculateOrderEstimatedTotal(activeOrderLines),
    [activeOrderLines],
  );

  // Tab 2: Supplier & product catalog management
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supName, setSupName] = useState("");
  const [supCategory, setSupCategory] = useState<SupplierCategory>("frutas_verduras");
  const [supPhone, setSupPhone] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supWeekdays, setSupWeekdays] = useState<number[]>([1, 4]);
  const [supDeadline, setSupDeadline] = useState("10:00");
  const [supChannel, setSupChannel] = useState("WhatsApp");
  const [supNotes, setSupNotes] = useState("");
  const [expandedCatalogId, setExpandedCatalogId] = useState<string | null>(null);

  const [newProdName, setNewProdName] = useState("");
  const [newProdUnit, setNewProdUnit] = useState("kg");
  const [newProdQty, setNewProdQty] = useState("1");
  const [newProdPrice, setNewProdPrice] = useState("");

  // Tab 3: Economic management
  const [budgetInput, setBudgetInput] = useState(() =>
    state.monthlyBudgetEur !== null ? String(state.monthlyBudgetEur) : "",
  );
  const [showManualInvoice, setShowManualInvoice] = useState(false);
  const [invSupplierId, setInvSupplierId] = useState(() => state.suppliers[0]?.id ?? "");
  const [invDate, setInvDate] = useState(() => dateKey);
  const [invAmount, setInvAmount] = useState("");
  const [invRef, setInvRef] = useState("");
  const [invNotes, setInvNotes] = useState("");
  const [filterSupplierId, setFilterSupplierId] = useState("todos");
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editActualAmount, setEditActualAmount] = useState("");
  const [editInvoiceRef, setEditInvoiceRef] = useState("");

  useEffect(() => {
    setBudgetInput(state.monthlyBudgetEur !== null ? String(state.monthlyBudgetEur) : "");
  }, [state.monthlyBudgetEur]);

  const economicSummary = useMemo(
    () => computeEconomicSummary(state.purchaseLog, dateKey, state.monthlyBudgetEur),
    [dateKey, state.monthlyBudgetEur, state.purchaseLog],
  );

  const handleAddQuickItemToOrder = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    const cleanName = quickItemName.trim();
    if (!cleanName) return;
    const parsedQty = parseOptionalEuro(quickItemQty);
    const qty = parsedQty !== undefined && parsedQty > 0 ? parsedQty : 1;
    const price = parseOptionalEuro(quickItemPrice);

    let productId: string | undefined;
    if (quickSaveToCatalog && isMainAdmin) {
      productId = `prod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const newProd: SupplierProduct = {
        id: productId,
        name: cleanName,
        unit: quickItemUnit,
        defaultQty: qty,
        ...(price !== undefined ? { unitPriceEur: price } : {}),
      };
      onStateChange({
        ...state,
        suppliers: state.suppliers.map((s) =>
          s.id === selectedSupplier.id ? { ...s, products: [...s.products, newProd] } : s,
        ),
      });
    }

    const newLine: OrderLineItem = {
      ...(productId ? { productId } : {}),
      name: cleanName,
      qty,
      unit: quickItemUnit,
      ...(price !== undefined ? { unitPriceEur: price } : {}),
    };
    setLinesForSelected([...currentLines, newLine]);
    setQuickItemName("");
    setQuickItemQty("1");
    setQuickItemPrice("");
  };

  const handleFinalizeOrder = async (via: PurchaseRecord["sentVia"]) => {
    if (!selectedSupplier) return;
    const message = buildWhatsAppOrderMessage({
      kitchenName,
      supplierName: selectedSupplier.name,
      dateKey,
      items: activeOrderLines,
      note: orderNotesBySupplier[selectedSupplier.id],
      senderName,
    });

    if (via === "whatsapp") {
      if (activeOrderLines.length === 0) {
        toast.info("Añade o sube al menos 1 artículo con cantidad antes de enviarlo por WhatsApp.");
        return;
      }
      const url = buildWhatsAppUrl(selectedSupplier.whatsappPhone, message);
      if (!url) {
        toast.info(
          `Añade el número de WhatsApp de ${selectedSupplier.name} en la pestaña «Proveedores» (o usa «Copiar pedido»).`,
        );
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    } else if (via === "copiado") {
      if (activeOrderLines.length === 0) {
        toast.info("Añade al menos 1 artículo al pedido para copiar la lista.");
        return;
      }
      try {
        await navigator.clipboard.writeText(message);
      } catch {
        toast.info("No se pudo acceder al portapapeles, pero el pedido quedó guardado.");
      }
    }

    const shouldRecordLog = activeOrderLines.length > 0 || via === "manual";
    if (shouldRecordLog) {
      const record: PurchaseRecord = {
        id: `pur_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        dateKey: dateKey || new Date().toISOString().slice(0, 10),
        createdAt: new Date().toISOString(),
        createdBy: senderName || "Cocina",
        supplierId: selectedSupplier.id,
        supplierName: selectedSupplier.name,
        items: activeOrderLines.map((i) => ({ ...i })),
        estimatedTotalEur: estimatedOrderTotal,
        sentVia: via,
        ...(orderNotesBySupplier[selectedSupplier.id]?.trim()
          ? { notes: orderNotesBySupplier[selectedSupplier.id]?.trim() }
          : {}),
      };
      onRecordPurchase(record, true);
    } else {
      onToggleOrderDone(selectedSupplier.id, true);
    }

    toast.success(
      via === "whatsapp"
        ? `Pedido de ${selectedSupplier.name} abierto en WhatsApp y registrado ✓`
        : via === "copiado"
          ? `Pedido de ${selectedSupplier.name} copiado y marcado como hecho ✓`
          : `Pedido de ${selectedSupplier.name} registrado ✓`,
    );
  };

  const openNewSupplierForm = () => {
    setEditingSupplierId(null);
    setSupName("");
    setSupCategory("carniceria");
    setSupPhone("");
    setSupEmail("");
    setSupWeekdays([1, 4]);
    setSupDeadline("10:00");
    setSupChannel("WhatsApp");
    setSupNotes("");
    setShowSupplierForm(true);
  };

  const startEditSupplier = (s: SupplierProfile) => {
    setEditingSupplierId(s.id);
    setSupName(s.name);
    setSupCategory(s.category);
    setSupPhone(s.whatsappPhone);
    setSupEmail(s.email);
    setSupWeekdays(s.weekdays);
    setSupDeadline(s.deadlineTime);
    setSupChannel(s.channel);
    setSupNotes(s.notes);
    setShowSupplierForm(true);
  };

  const handleSaveSupplier = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = supName.trim();
    if (!cleanName) return;

    if (editingSupplierId) {
      onStateChange({
        ...state,
        suppliers: state.suppliers.map((s) =>
          s.id === editingSupplierId
            ? {
                ...s,
                name: cleanName,
                category: supCategory,
                whatsappPhone: supPhone.trim(),
                email: supEmail.trim(),
                weekdays: [...supWeekdays],
                deadlineTime: supDeadline || "10:00",
                channel: supChannel.trim() || "WhatsApp",
                notes: supNotes.trim(),
              }
            : s,
        ),
      });
      toast.success("Proveedor actualizado ✓");
    } else {
      const id = `sup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const created: SupplierProfile = {
        id,
        name: cleanName,
        category: supCategory,
        active: true,
        weekdays: [...supWeekdays],
        deadlineTime: supDeadline || "10:00",
        whatsappPhone: supPhone.trim(),
        email: supEmail.trim(),
        channel: supChannel.trim() || "WhatsApp",
        notes: supNotes.trim(),
        products: [],
      };
      onStateChange({
        ...state,
        suppliers: [...state.suppliers, created],
      });
      setSelectedSupplierId(id);
      setExpandedCatalogId(id);
      toast.success("Proveedor añadido ✓");
    }
    setShowSupplierForm(false);
    setEditingSupplierId(null);
  };

  const handleAddProductToSupplier = (e: FormEvent, supplierId: string) => {
    e.preventDefault();
    const cleanName = newProdName.trim();
    if (!cleanName) return;
    const qty = parseOptionalEuro(newProdQty);
    const price = parseOptionalEuro(newProdPrice);
    const prod: SupplierProduct = {
      id: `prod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      unit: newProdUnit,
      defaultQty: qty !== undefined && qty > 0 ? qty : 1,
      ...(price !== undefined ? { unitPriceEur: price } : {}),
    };
    onStateChange({
      ...state,
      suppliers: state.suppliers.map((s) =>
        s.id === supplierId ? { ...s, products: [...s.products, prod] } : s,
      ),
    });
    // Reset cached lines for this supplier so catalog updates immediately
    setDraftLinesBySupplier((prev) => {
      const copy = { ...prev };
      delete copy[supplierId];
      return copy;
    });
    setNewProdName("");
    setNewProdQty("1");
    setNewProdPrice("");
    toast.success("Artículo añadido al catálogo ✓");
  };

  const handleSaveManualInvoice = (e: FormEvent) => {
    e.preventDefault();
    const targetSupplier = state.suppliers.find((s) => s.id === invSupplierId) ?? state.suppliers[0];
    if (!targetSupplier) return;
    const amount = parseOptionalEuro(invAmount);
    if (amount === undefined) {
      toast.error("Indica un importe válido en euros.");
      return;
    }
    const record: PurchaseRecord = {
      id: `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      dateKey: invDate || dateKey,
      createdAt: new Date().toISOString(),
      createdBy: senderName || "Admin",
      supplierId: targetSupplier.id,
      supplierName: targetSupplier.name,
      items: [],
      estimatedTotalEur: amount,
      actualTotalEur: amount,
      sentVia: "manual",
      ...(invRef.trim() ? { invoiceRef: invRef.trim() } : {}),
      ...(invNotes.trim() ? { notes: invNotes.trim() } : {}),
    };
    onRecordPurchase(record, false);
    setInvAmount("");
    setInvRef("");
    setInvNotes("");
    setShowManualInvoice(false);
    toast.success("Albarán / compra registrado ✓");
  };

  const handleExportCsv = () => {
    const csv = buildPurchasesCsv(state.purchaseLog);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compras-proveedores-${dateKey || "cocina"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Excel (.csv) de compras descargado ✓");
  };

  const filteredLog = useMemo(
    () =>
      filterSupplierId === "todos"
        ? state.purchaseLog
        : state.purchaseLog.filter((r) => r.supplierId === filterSupplierId),
    [filterSupplierId, state.purchaseLog],
  );

  return (
    <div className="space-y-3">
      {/* Cabecera */}
      <section className="appcc-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="appcc-section-title m-0 flex items-center gap-2">
              <Truck className="size-4 shrink-0" />
              PROVEEDORES, PEDIDOS Y COMPRAS (360°)
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Uso interno del equipo y compras · No se incluye en los informes de Sanidad.
            </p>
          </div>
          <span className="appcc-badge font-mono">
            {state.suppliers.filter((s) => s.active).length} activos
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Secciones de proveedores"
          className={`grid gap-1.5 rounded-xl bg-muted p-1 ${
            isMainAdmin ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pedido"}
            onClick={() => setActiveTab("pedido")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
              activeTab === "pedido"
                ? "bg-card text-primary shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ShoppingCart className="size-3.5" />
            <span>Hacer Pedido</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "catalogo"}
            onClick={() => setActiveTab("catalogo")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
              activeTab === "catalogo"
                ? "bg-card text-primary shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <PackagePlus className="size-3.5" />
            <span>Proveedores</span>
          </button>
          {isMainAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "economia"}
              onClick={() => setActiveTab("economia")}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
                activeTab === "economia"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Euro className="size-3.5" />
              <span>Economía</span>
            </button>
          )}
        </div>
      </section>

      {/* PESTAÑA 1: HACER PEDIDO */}
      {activeTab === "pedido" && (
        <div className="space-y-3">
          <section className="appcc-card space-y-2.5">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Elige proveedor para preparar o enviar hoy:
            </span>
            {orderedSuppliers.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No hay proveedores activos. Activa o crea uno en la pestaña «Proveedores».
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {orderedSuppliers.map((sup) => {
                  const isDueToday = sup.weekdays.includes(todayWeekday);
                  const isDone = Boolean(ordersDone[sup.id]);
                  const selected = sup.id === selectedSupplierId;
                  return (
                    <button
                      key={sup.id}
                      type="button"
                      onClick={() => setSelectedSupplierId(sup.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:border-primary/50"
                      }`}
                    >
                      <span>{sup.name}</span>
                      {isDone ? (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                            selected
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : "bg-status-ok-bg text-status-ok"
                          }`}
                        >
                          Hecho ✓
                        </span>
                      ) : (
                        isDueToday && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                              selected
                                ? "bg-warning text-warning-foreground"
                                : "bg-warning/25 text-warning-foreground"
                            }`}
                          >
                            Hoy
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {selectedSupplier && (
            <section className="appcc-card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2.5">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-extrabold text-foreground">
                      {selectedSupplier.name}
                    </h3>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                      {SUPPLIER_CATEGORY_LABELS[selectedSupplier.category]}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {formatWeekdaysSummary(selectedSupplier.weekdays)} · Límite{" "}
                    <span className="font-mono font-bold">{selectedSupplier.deadlineTime}</span>
                    {selectedSupplier.whatsappPhone && (
                      <> · WhatsApp: {selectedSupplier.whatsappPhone}</>
                    )}
                  </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={Boolean(ordersDone[selectedSupplier.id])}
                    onChange={(e) => onToggleOrderDone(selectedSupplier.id, e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>Hecho hoy</span>
                </label>
              </div>

              {/* Lista de artículos */}
              <div className="space-y-2">
                {currentLines.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-muted/25 p-3 text-xs text-muted-foreground">
                    Este proveedor aún no tiene artículos guardados. Añade abajo lo que necesites pedir hoy y puedes guardarlo para próximas veces.
                  </p>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                    {currentLines.map((line, idx) => {
                      const lineTotal =
                        line.unitPriceEur !== undefined
                          ? Math.round(line.qty * line.unitPriceEur * 100) / 100
                          : null;
                      return (
                        <div
                          key={`${line.productId ?? line.name}-${idx}`}
                          className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${
                            line.qty === 0 ? "opacity-55" : ""
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-foreground">{line.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Unidad: {line.unit}
                              {line.unitPriceEur !== undefined && (
                                <> · {line.unitPriceEur.toFixed(2)} €/{line.unit}</>
                              )}
                              {lineTotal !== null && line.qty > 0 && (
                                <span className="font-mono font-bold text-foreground">
                                  {" "}
                                  = {lineTotal.toFixed(2)} €
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Restar ${line.name}`}
                              onClick={() => {
                                const next = currentLines.map((item, i) =>
                                  i === idx ? { ...item, qty: Math.max(0, item.qty - 1) } : item,
                                );
                                setLinesForSelected(next);
                              }}
                              className="flex size-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground hover:bg-accent"
                            >
                              <Minus className="size-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`Cantidad ${line.name}`}
                              value={line.qty}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                const next = currentLines.map((item, i) =>
                                  i === idx ? { ...item, qty: val } : item,
                                );
                                setLinesForSelected(next);
                              }}
                              className="w-14 rounded-lg border border-input bg-background px-1.5 py-1 text-center font-mono text-xs font-bold"
                            />
                            <button
                              type="button"
                              aria-label={`Sumar ${line.name}`}
                              onClick={() => {
                                const next = currentLines.map((item, i) =>
                                  i === idx ? { ...item, qty: item.qty + 1 } : item,
                                );
                                setLinesForSelected(next);
                              }}
                              className="flex size-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground hover:bg-accent"
                            >
                              <Plus className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Añadir artículo rápido al pedido */}
                <form
                  onSubmit={handleAddQuickItemToOrder}
                  className="space-y-2 rounded-xl border border-border bg-muted/30 p-2.5"
                >
                  <p className="text-[11px] font-extrabold text-muted-foreground">
                    + Añadir artículo al pedido
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                    <input
                      type="text"
                      value={quickItemName}
                      onChange={(e) => setQuickItemName(e.target.value)}
                      placeholder="Artículo (ej: Tomate rama, Solomillo…)"
                      className="appcc-input text-xs sm:col-span-5"
                    />
                    <input
                      type="number"
                      min={0.1}
                      step="any"
                      value={quickItemQty}
                      onChange={(e) => setQuickItemQty(e.target.value)}
                      placeholder="Cant."
                      className="appcc-input font-mono text-xs sm:col-span-2"
                    />
                    <select
                      value={quickItemUnit}
                      onChange={(e) => setQuickItemUnit(e.target.value)}
                      className="appcc-input text-xs sm:col-span-2"
                    >
                      {PRODUCT_UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={quickItemPrice}
                      onChange={(e) => setQuickItemPrice(e.target.value)}
                      placeholder="€/ud opc."
                      className="appcc-input font-mono text-xs sm:col-span-3"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isMainAdmin ? (
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={quickSaveToCatalog}
                          onChange={(e) => setQuickSaveToCatalog(e.target.checked)}
                          className="size-4 accent-primary"
                        />
                        Guardar también en el catálogo de {selectedSupplier.name}
                      </label>
                    ) : (
                      <span />
                    )}
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg bg-secondary px-3 py-1.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
                    >
                      <Plus className="size-3.5" />
                      Añadir
                    </button>
                  </div>
                </form>

                <input
                  type="text"
                  value={orderNotesBySupplier[selectedSupplier.id] ?? ""}
                  onChange={(e) =>
                    setOrderNotesBySupplier((prev) => ({
                      ...prev,
                      [selectedSupplier.id]: e.target.value,
                    }))
                  }
                  placeholder="Nota opcional para el proveedor (ej: entregar antes de las 09:00)…"
                  className="appcc-input text-xs"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-xs">
                  <span className="font-semibold text-muted-foreground">
                    Artículos en pedido: <strong className="text-foreground">{activeOrderLines.length}</strong>
                  </span>
                  <span className="font-mono font-extrabold text-foreground">
                    Total estimado: {estimatedOrderTotal.toFixed(2)} €
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => void handleFinalizeOrder("whatsapp")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-status-ok px-3 py-2.5 text-xs font-extrabold text-white hover:opacity-95"
                  >
                    <MessageCircle className="size-4" />
                    Enviar WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFinalizeOrder("copiado")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2.5 text-xs font-extrabold text-primary-foreground hover:opacity-95"
                  >
                    <Copy className="size-4" />
                    Copiar pedido
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFinalizeOrder("manual")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-secondary px-3 py-2.5 text-xs font-extrabold text-secondary-foreground hover:bg-accent"
                  >
                    <Check className="size-4" />
                    Marcar hecho
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* PESTAÑA 2: PROVEEDORES Y CATÁLOGOS */}
      {activeTab === "catalogo" && (
        <div className="space-y-3">
          <section className="appcc-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="appcc-section-title m-0">DIRECTORIO DE PROVEEDORES</h3>
                <p className="text-xs text-muted-foreground">
                  Configura WhatsApp, días de pedido, hora de aviso y lista de artículos habituales.
                </p>
              </div>
              {isMainAdmin && (
                <button
                  type="button"
                  onClick={() => (showSupplierForm ? setShowSupplierForm(false) : openNewSupplierForm())}
                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                >
                  {showSupplierForm ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
                  {showSupplierForm ? "Cerrar" : "Nuevo proveedor"}
                </button>
              )}
            </div>

            {showSupplierForm && isMainAdmin && (
              <form
                onSubmit={handleSaveSupplier}
                className="space-y-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3"
              >
                <p className="text-xs font-extrabold text-primary">
                  {editingSupplierId ? "Editar proveedor" : "Alta de nuevo proveedor"}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    placeholder="Nombre del proveedor (ej: Pescados Martín)"
                    className="appcc-input text-xs"
                    required
                  />
                  <select
                    value={supCategory}
                    onChange={(e) => setSupCategory(e.target.value as SupplierCategory)}
                    className="appcc-input text-xs"
                  >
                    {(Object.keys(SUPPLIER_CATEGORY_LABELS) as SupplierCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {SUPPLIER_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                    <span>WhatsApp (móvil):</span>
                    <input
                      type="tel"
                      value={supPhone}
                      onChange={(e) => setSupPhone(e.target.value)}
                      placeholder="Ej: 600 123 456 o +34600123456"
                      className="appcc-input font-mono text-xs text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                    <span>Correo electrónico (opcional):</span>
                    <input
                      type="email"
                      value={supEmail}
                      onChange={(e) => setSupEmail(e.target.value)}
                      placeholder="pedidos@proveedor.com"
                      className="appcc-input text-xs text-foreground"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-muted-foreground">
                    Días de pedido (avisará en Mi Turno y Avisos):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_CHIPS.map((chip) => {
                      const active = supWeekdays.includes(chip.day);
                      return (
                        <button
                          key={chip.day}
                          type="button"
                          onClick={() =>
                            setSupWeekdays((prev) =>
                              prev.includes(chip.day)
                                ? prev.filter((d) => d !== chip.day)
                                : [...prev, chip.day],
                            )
                          }
                          className={`flex size-8 items-center justify-center rounded-lg text-xs font-extrabold ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : "bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {chip.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                    <span>Hora límite de envío:</span>
                    <input
                      type="time"
                      value={supDeadline}
                      onChange={(e) => setSupDeadline(e.target.value)}
                      className="appcc-input font-mono text-xs text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-semibold text-muted-foreground">
                    <span>Canal habitual:</span>
                    <input
                      type="text"
                      value={supChannel}
                      onChange={(e) => setSupChannel(e.target.value)}
                      placeholder="WhatsApp / Teléfono / Email"
                      className="appcc-input text-xs text-foreground"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  placeholder="Notas internas (pedido mínimo, días de reparto…)"
                  className="appcc-input text-xs"
                />

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSupplierForm(false);
                      setEditingSupplierId(null);
                    }}
                    className="rounded-lg bg-secondary px-3 py-1.5 text-xs font-bold text-secondary-foreground"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                  >
                    <Check className="size-3.5" />
                    Guardar proveedor
                  </button>
                </div>
              </form>
            )}
          </section>

          {state.suppliers.map((sup) => {
            const expanded = expandedCatalogId === sup.id;
            const hasValidWa = Boolean(sanitizeWhatsAppPhone(sup.whatsappPhone));
            return (
              <section key={sup.id} className="appcc-card space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4
                        className={`text-sm font-extrabold ${
                          sup.active ? "text-foreground" : "text-muted-foreground line-through"
                        }`}
                      >
                        {sup.name}
                      </h4>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {SUPPLIER_CATEGORY_LABELS[sup.category]}
                      </span>
                      {!sup.active && (
                        <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-bold">
                          Pausado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatWeekdaysSummary(sup.weekdays)} · Límite{" "}
                      <span className="font-mono font-semibold">{sup.deadlineTime}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {sup.whatsappPhone ? (
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-status-ok">
                          <Phone className="size-3" />
                          {sup.whatsappPhone}
                          {!hasValidWa && " (revisar dígitos)"}
                        </span>
                      ) : (
                        <span>Sin WhatsApp guardado</span>
                      )}
                      {sup.email && <span>· {sup.email}</span>}
                    </div>
                  </div>

                  {isMainAdmin && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onStateChange({
                            ...state,
                            suppliers: state.suppliers.map((item) =>
                              item.id === sup.id ? { ...item, active: !item.active } : item,
                            ),
                          })
                        }
                        className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                          sup.active
                            ? "bg-status-ok-bg text-status-ok"
                            : "bg-secondary text-secondary-foreground"
                        }`}
                      >
                        {sup.active ? "Activo" : "Pausado"}
                      </button>
                      <button
                        type="button"
                        aria-label={`Editar proveedor ${sup.name}`}
                        onClick={() => startEditSupplier(sup)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Borrar proveedor ${sup.name}`}
                        onClick={() =>
                          onStateChange({
                            ...state,
                            suppliers: state.suppliers.filter((item) => item.id !== sup.id),
                          })
                        }
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="border-t border-border pt-2">
                  <button
                    type="button"
                    onClick={() => setExpandedCatalogId(expanded ? null : sup.id)}
                    className="flex w-full items-center justify-between text-xs font-extrabold text-primary"
                  >
                    <span>Catálogo habitual ({sup.products.length} artículo(s))</span>
                    {expanded ? (
                      <ChevronUp className="size-4" />
                    ) : (
                      <ChevronDown className="size-4" />
                    )}
                  </button>

                  {expanded && (
                    <div className="mt-2 space-y-2">
                      {sup.products.length > 0 && (
                        <div className="divide-y divide-border rounded-xl border border-border bg-muted/20 px-3">
                          {sup.products.map((prod) => (
                            <div
                              key={prod.id}
                              className="flex items-center justify-between gap-2 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-foreground">{prod.name}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  Habitual: {prod.defaultQty} {prod.unit}
                                  {prod.unitPriceEur !== undefined &&
                                    ` · ${prod.unitPriceEur.toFixed(2)} €/${prod.unit}`}
                                </p>
                              </div>
                              {isMainAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Quitar ${prod.name}`}
                                  onClick={() =>
                                    onStateChange({
                                      ...state,
                                      suppliers: state.suppliers.map((item) =>
                                        item.id === sup.id
                                          ? {
                                              ...item,
                                              products: item.products.filter(
                                                (p) => p.id !== prod.id,
                                              ),
                                            }
                                          : item,
                                      ),
                                    })
                                  }
                                  className="rounded-lg p-1 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {isMainAdmin && (
                        <form
                          onSubmit={(e) => handleAddProductToSupplier(e, sup.id)}
                          className="grid grid-cols-1 gap-1.5 rounded-xl border border-border bg-muted/30 p-2.5 sm:grid-cols-12"
                        >
                          <input
                            type="text"
                            value={newProdName}
                            onChange={(e) => setNewProdName(e.target.value)}
                            placeholder="Nuevo artículo…"
                            className="appcc-input text-xs sm:col-span-4"
                            required
                          />
                          <input
                            type="number"
                            min={0.1}
                            step="any"
                            value={newProdQty}
                            onChange={(e) => setNewProdQty(e.target.value)}
                            placeholder="Cant."
                            className="appcc-input font-mono text-xs sm:col-span-2"
                          />
                          <select
                            value={newProdUnit}
                            onChange={(e) => setNewProdUnit(e.target.value)}
                            className="appcc-input text-xs sm:col-span-2"
                          >
                            {PRODUCT_UNIT_OPTIONS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={newProdPrice}
                            onChange={(e) => setNewProdPrice(e.target.value)}
                            placeholder="€ / ud"
                            className="appcc-input font-mono text-xs sm:col-span-2"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-extrabold text-primary-foreground sm:col-span-2"
                          >
                            + Añadir
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* PESTAÑA 3: GESTIÓN ECONÓMICA (ADMIN) */}
      {activeTab === "economia" && isMainAdmin && (
        <div className="space-y-3">
          <section className="appcc-card space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-border bg-muted/25 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                  Gasto mes ({economicSummary.monthKey || "hoy"})
                </span>
                <span className="mt-0.5 block font-mono text-base font-extrabold text-foreground">
                  {economicSummary.monthTotalEur.toFixed(2)} €
                </span>
              </div>
              <div className="rounded-xl border border-border bg-muted/25 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                  Últimos 7 días
                </span>
                <span className="mt-0.5 block font-mono text-base font-extrabold text-foreground">
                  {economicSummary.last7DaysTotalEur.toFixed(2)} €
                </span>
              </div>
              <div className="rounded-xl border border-border bg-muted/25 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                  Pedidos mes
                </span>
                <span className="mt-0.5 block font-mono text-base font-extrabold text-foreground">
                  {economicSummary.monthOrderCount}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <span>Presupuesto mensual (€):</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    onBlur={() => {
                      const val = parseOptionalEuro(budgetInput);
                      onStateChange({
                        ...state,
                        monthlyBudgetEur: val !== undefined && val > 0 ? val : null,
                      });
                    }}
                    placeholder="Ej: 4500"
                    className="w-24 rounded-md border border-input bg-card px-2 py-1 font-mono text-xs"
                  />
                </label>
                {economicSummary.budgetUsedPercent !== null && (
                  <span
                    className={`appcc-badge font-mono ${
                      economicSummary.budgetUsedPercent >= 95
                        ? "appcc-badge-bad"
                        : "appcc-badge-ok"
                    }`}
                  >
                    {economicSummary.budgetUsedPercent}% usado
                  </span>
                )}
              </div>
              {economicSummary.budgetUsedPercent !== null && (
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${
                      economicSummary.budgetUsedPercent >= 95 ? "bg-destructive" : "bg-primary"
                    }`}
                    style={{ width: `${Math.min(100, economicSummary.budgetUsedPercent)}%` }}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setInvDate(dateKey);
                  setInvSupplierId(state.suppliers[0]?.id ?? "");
                  setShowManualInvoice((v) => !v);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground"
              >
                <Receipt className="size-4" />
                {showManualInvoice ? "Cerrar formulario" : "+ Registrar albarán / factura"}
              </button>
              <button
                type="button"
                disabled={state.purchaseLog.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-secondary px-3 py-2 text-xs font-extrabold text-secondary-foreground hover:bg-accent disabled:opacity-50"
              >
                <Download className="size-4" />
                Exportar Excel (.csv)
              </button>
            </div>

            {showManualInvoice && (
              <form
                onSubmit={handleSaveManualInvoice}
                className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3"
              >
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={invSupplierId}
                    onChange={(e) => setInvSupplierId(e.target.value)}
                    className="appcc-input text-xs"
                  >
                    {state.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    className="appcc-input text-xs"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={invAmount}
                    onChange={(e) => setInvAmount(e.target.value)}
                    placeholder="Importe real (€)"
                    className="appcc-input font-mono text-xs"
                    required
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={invRef}
                    onChange={(e) => setInvRef(e.target.value)}
                    placeholder="Nº albarán / factura (opcional)"
                    className="appcc-input text-xs"
                  />
                  <input
                    type="text"
                    value={invNotes}
                    onChange={(e) => setInvNotes(e.target.value)}
                    placeholder="Nota (opcional)"
                    className="appcc-input text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                  >
                    <Check className="size-3.5" />
                    Guardar compra
                  </button>
                </div>
              </form>
            )}
          </section>

          {economicSummary.bySupplier.length > 0 && (
            <section className="appcc-card space-y-2">
              <h3 className="appcc-section-title m-0">GASTO POR PROVEEDOR (MES ACTUAL)</h3>
              <div className="space-y-2">
                {economicSummary.bySupplier.map((row) => {
                  const pct =
                    economicSummary.monthTotalEur > 0
                      ? Math.round((row.totalEur / economicSummary.monthTotalEur) * 100)
                      : 0;
                  return (
                    <div key={row.supplierId} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground">
                          {row.supplierName}{" "}
                          <span className="font-normal text-muted-foreground">
                            ({row.orderCount} ped.)
                          </span>
                        </span>
                        <span className="font-mono font-extrabold text-foreground">
                          {row.totalEur.toFixed(2)} € ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="appcc-card space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="appcc-section-title m-0">HISTÓRICO DE PEDIDOS Y ALBARANES</h3>
              <select
                value={filterSupplierId}
                onChange={(e) => setFilterSupplierId(e.target.value)}
                className="rounded-lg border border-input bg-card px-2 py-1 text-xs font-semibold"
              >
                <option value="todos">Todos los proveedores</option>
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {filteredLog.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Aún no hay pedidos ni albaranes registrados.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {filteredLog.slice(0, 40).map((entry) => {
                  const isEditing = editingRecordId === entry.id;
                  const effective = entry.actualTotalEur ?? entry.estimatedTotalEur;
                  return (
                    <div key={entry.id} className="space-y-2 py-2.5 first:pt-1 last:pb-1 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-muted-foreground">
                              {entry.dateKey}
                            </span>
                            <span className="font-extrabold text-foreground">
                              {entry.supplierName}
                            </span>
                            {entry.invoiceRef && (
                              <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold">
                                #{entry.invoiceRef}
                              </span>
                            )}
                          </div>
                          {entry.items.length > 0 && (
                            <p className="truncate text-[11px] text-muted-foreground">
                              {entry.items.map((i) => `${i.qty}${i.unit} ${i.name}`).join(" · ")}
                            </p>
                          )}
                          <p className="text-[11px] text-muted-foreground">
                            Por {entry.createdBy} · Estimado {entry.estimatedTotalEur.toFixed(2)} €
                            {entry.actualTotalEur !== undefined && (
                              <strong className="text-foreground">
                                {" "}
                                · Real {entry.actualTotalEur.toFixed(2)} €
                              </strong>
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <span className="font-mono text-xs font-extrabold text-foreground">
                            {effective.toFixed(2)} €
                          </span>
                          <button
                            type="button"
                            aria-label={`Editar albarán ${entry.supplierName}`}
                            onClick={() => {
                              setEditingRecordId(isEditing ? null : entry.id);
                              setEditActualAmount(
                                entry.actualTotalEur !== undefined
                                  ? String(entry.actualTotalEur)
                                  : String(entry.estimatedTotalEur),
                              );
                              setEditInvoiceRef(entry.invoiceRef ?? "");
                            }}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Borrar registro ${entry.supplierName}`}
                            onClick={() =>
                              onStateChange({
                                ...state,
                                purchaseLog: state.purchaseLog.filter((r) => r.id !== entry.id),
                              })
                            }
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/35 p-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editActualAmount}
                            onChange={(e) => setEditActualAmount(e.target.value)}
                            placeholder="Importe real (€)"
                            className="w-28 rounded-md border border-input bg-card px-2 py-1 font-mono text-xs"
                          />
                          <input
                            type="text"
                            value={editInvoiceRef}
                            onChange={(e) => setEditInvoiceRef(e.target.value)}
                            placeholder="Nº albarán / factura"
                            className="flex-1 rounded-md border border-input bg-card px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const parsed = parseOptionalEuro(editActualAmount);
                              onStateChange({
                                ...state,
                                purchaseLog: state.purchaseLog.map((r) => {
                                  if (r.id !== entry.id) return r;
                                  const next: PurchaseRecord = { ...r };
                                  if (parsed !== undefined) next.actualTotalEur = parsed;
                                  else delete next.actualTotalEur;
                                  if (editInvoiceRef.trim()) next.invoiceRef = editInvoiceRef.trim();
                                  else delete next.invoiceRef;
                                  return next;
                                }),
                              });
                              setEditingRecordId(null);
                              toast.success("Importe de albarán actualizado ✓");
                            }}
                            className="rounded-lg bg-primary px-2.5 py-1 text-xs font-extrabold text-primary-foreground"
                          >
                            Guardar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
