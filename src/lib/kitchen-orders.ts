import { getWeekdayFromDateKey } from "./kitchen-schedule";

export type KitchenOrderId = string;

export interface KitchenOrderRule {
  id: KitchenOrderId;
  name: string;
  weekdays: number[];
  daysSummary: string;
  deadlineSummary: string;
  deadlineTime?: string | undefined;
  channel: string;
  detailByWeekday?: Partial<Record<number, string>> | undefined;
}

export interface ActiveKitchenOrder {
  id: KitchenOrderId;
  name: string;
  deadline: string;
  deadlineTime?: string | undefined;
  channel: string;
  detail: string;
}

export const KITCHEN_ORDERS: KitchenOrderRule[] = [
  {
    id: "frutas_verduras",
    name: "Frutas y verduras",
    weekdays: [1, 2, 4],
    daysSummary: "Lunes, martes y jueves",
    deadlineSummary: "Tener listo antes de las 10:00",
    deadlineTime: "10:00",
    channel: "Pedido habitual",
  },
  {
    id: "panesa",
    name: "Panesa",
    weekdays: [1, 2, 3, 4, 5],
    daysSummary: "Lunes a viernes",
    deadlineSummary: "De 06:00 a 15:00",
    deadlineTime: "15:00",
    channel: "WhatsApp (06:00–15:00) y correo electrónico (06:00–15:00)",
  },
  {
    id: "pasteleria",
    name: "Pastelería",
    weekdays: [1, 6],
    daysSummary: "Lunes (para lun–vie) y sábado (hasta lunes)",
    deadlineSummary: "Enviar antes de las 10:00",
    deadlineTime: "10:00",
    channel: "Envío de pedido",
    detailByWeekday: {
      1: "Pedido del lunes hasta el viernes",
      6: "Pedido del sábado hasta el lunes",
    },
  },
  {
    id: "economato",
    name: "Economato",
    weekdays: [1, 3, 5],
    daysSummary: "Lunes, miércoles y viernes",
    deadlineSummary: "Enviar antes de las 10:00",
    deadlineTime: "10:00",
    channel: "Pedido de economato",
  },
];

export function normalizeOrdersDone(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const clean = key.trim();
    if (clean && value === true) result[clean] = true;
  }
  return result;
}

export function getOrdersForDate(
  dateKey: string,
  rules: ReadonlyArray<KitchenOrderRule> = KITCHEN_ORDERS,
): ActiveKitchenOrder[] {
  const weekday = getWeekdayFromDateKey(dateKey);
  if (weekday === null) return [];
  return rules
    .filter((rule) => rule.weekdays.includes(weekday))
    .map((rule) => ({
      id: rule.id,
      name: rule.name,
      deadline: rule.deadlineSummary,
      ...(rule.deadlineTime ? { deadlineTime: rule.deadlineTime } : {}),
      channel: rule.channel,
      detail: rule.detailByWeekday?.[weekday] ?? rule.daysSummary,
    }));
}

export function getOrdersSummaryForDate(
  dateKey: string,
  doneMap: Record<string, boolean> | undefined,
  rules: ReadonlyArray<KitchenOrderRule> = KITCHEN_ORDERS,
): { total: number; completed: number; pending: number } {
  const todayOrders = getOrdersForDate(dateKey, rules);
  const completed = todayOrders.filter((o) => doneMap?.[o.id] === true).length;
  return { total: todayOrders.length, completed, pending: todayOrders.length - completed };
}