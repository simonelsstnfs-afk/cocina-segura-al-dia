import { CalendarClock, ChevronDown, ChevronUp, ShoppingBasket, Truck } from "lucide-react";
import { useState } from "react";
import {
  KITCHEN_ORDERS,
  getOrdersForDate,
  type KitchenOrderId,
  type KitchenOrderRule,
} from "@/lib/kitchen-orders";

interface AppccKitchenOrdersProps {
  dateKey: string;
  ordersDone: Record<string, boolean>;
  rules?: ReadonlyArray<KitchenOrderRule> | undefined;
  onToggleOrder: (orderId: KitchenOrderId, done: boolean) => void;
  onOpenSuppliers?: (() => void) | undefined;
}

export function AppccKitchenOrders({
  dateKey,
  ordersDone,
  rules,
  onToggleOrder,
  onOpenSuppliers,
}: AppccKitchenOrdersProps) {
  const [showFullSchedule, setShowFullSchedule] = useState(false);
  const effectiveRules = rules ?? KITCHEN_ORDERS;
  const todayOrders = getOrdersForDate(dateKey, effectiveRules);

  return (
    <section id="pedidos-cocina" className="appcc-card space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="appcc-section-title m-0 flex items-center gap-2">
          <ShoppingBasket className="size-4 shrink-0" />
          PEDIDOS DE COCINA — HOY
        </h2>
        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenSuppliers && (
            <button
              type="button"
              onClick={onOpenSuppliers}
              className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-extrabold text-secondary-foreground hover:bg-accent"
            >
              <Truck className="size-3.5" />
              Abrir Proveedores
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFullSchedule((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
          >
            <CalendarClock className="size-3.5" />
            {showFullSchedule ? "Ocultar calendario" : "Ver calendario semanal"}
            {showFullSchedule ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>

      {todayOrders.length === 0 ? (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          Hoy no toca ningún pedido programado. Puedes consultar el calendario semanal arriba.
        </p>
      ) : (
        <div className="divide-y divide-border">
          {todayOrders.map((order) => {
            const checked = Boolean(ordersDone[order.id]);
            return (
              <label key={order.id} className="appcc-row cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => onToggleOrder(order.id, e.target.checked)}
                  className="size-5 shrink-0 rounded accent-primary"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-sm font-bold ${checked ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {order.name}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                        checked ? "bg-status-ok/15 text-status-ok" : "bg-warning/25 text-foreground"
                      }`}
                    >
                      {checked ? "Hecho ✓" : order.deadline}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {order.detail} · {order.channel}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      )}

      {showFullSchedule && (
        <div className="space-y-1.5 rounded-xl border border-border bg-muted/35 p-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
            Calendario semanal de pedidos
          </p>
          <ul className="divide-y divide-border text-xs">
            {effectiveRules.map((rule) => (
              <li key={rule.id} className="py-2 first:pt-0 last:pb-0">
                <span className="font-bold text-foreground">{rule.name}:</span>{" "}
                <span className="text-foreground">{rule.daysSummary}</span>
                <span className="block text-muted-foreground">
                  {rule.deadlineSummary} · {rule.channel}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}