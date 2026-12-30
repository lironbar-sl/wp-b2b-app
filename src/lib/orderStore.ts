import { kvGet, kvSet, kvZAdd, kvZRevRangeByScore } from '@/lib/kv';

export type StoredOrderStatus = 'pending_payment' | 'paid' | 'courier_assigned' | 'picked_up' | 'delivered';

export interface StoredOrderItem {
  productId: string;
  name: string;
  barcode: string;
  quantity: number;
  unitPrice: number; // ₪, computed on the server from NewOrder
}

export interface StoredOrder {
  id: string;
  orderNumber: string;
  status: StoredOrderStatus;
  items: StoredOrderItem[];
  total: number;
  customer: { company: string; contact: string; phone: string; email: string; businessId: string };
  shippingAddress: string;
  createdAt: string;
  paidAt: string | null;
  paymentMode: 'live' | 'demo' | null;
  courierName: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
}

const ORDER_TTL = 60 * 60 * 24 * 365; // keep a year of orders
const orderKey = (id: string) => `order:${id}`;
const INDEX = 'orders:byTime';

export const getOrder = (id: string) => kvGet<StoredOrder>(orderKey(id));

export async function saveOrder(order: StoredOrder): Promise<void> {
  await kvSet(orderKey(order.id), order, ORDER_TTL);
  await kvZAdd(INDEX, new Date(order.createdAt).getTime(), order.id);
}

export async function updateOrder(id: string, patch: Partial<StoredOrder>): Promise<StoredOrder | null> {
  const order = await getOrder(id);
  if (!order) return null;
  const next = { ...order, ...patch };
  await kvSet(orderKey(id), next, ORDER_TTL);
  return next;
}

/** Marks the order paid once. Returns the order only on the first call, so callers notify once. */
export async function markOrderPaid(id: string, mode: 'live' | 'demo'): Promise<StoredOrder | null> {
  const order = await getOrder(id);
  if (!order || order.paidAt) return null;
  return updateOrder(id, { status: 'paid', paidAt: new Date().toISOString(), paymentMode: mode });
}

export async function listOrders(fromMs: number, toMs: number): Promise<StoredOrder[]> {
  const ids = await kvZRevRangeByScore(INDEX, fromMs, toMs);
  const orders = await Promise.all(ids.map(getOrder));
  return orders.filter((o): o is StoredOrder => o !== null);
}

/** Start/end (ms) of a calendar day in Israel time. date = 'YYYY-MM-DD'. */
export function israelDayRange(date: string): [number, number] {
  // Find Israel's UTC offset on that day (+2 winter / +3 summer).
  const noonUtc = new Date(`${date}T12:00:00Z`);
  const ilHour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false }).format(noonUtc),
  );
  const offsetH = ilHour - 12;
  const start = Date.parse(`${date}T00:00:00Z`) - offsetH * 3600_000;
  return [start, start + 24 * 3600_000 - 1];
}

export function israelToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}

/** Paid items of the given orders, summed per product — the list to deduct from stock. */
export function summarizeItems(orders: StoredOrder[]) {
  const byProduct = new Map<string, { productId: string; name: string; barcode: string; quantity: number; total: number }>();
  for (const o of orders) {
    if (!o.paidAt) continue;
    for (const it of o.items) {
      const row = byProduct.get(it.productId) ?? { productId: it.productId, name: it.name, barcode: it.barcode, quantity: 0, total: 0 };
      row.quantity += it.quantity;
      row.total += it.quantity * it.unitPrice;
      byProduct.set(it.productId, row);
    }
  }
  return [...byProduct.values()].sort((a, b) => b.quantity - a.quantity);
}
