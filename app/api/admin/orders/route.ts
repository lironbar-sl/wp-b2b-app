import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { israelDayRange, israelToday, listOrders, summarizeItems } from '@/lib/orderStore';
import { kvGet, kvSet } from '@/lib/kv';

export const dynamic = 'force-dynamic';

const stockDoneKey = (date: string) => `stock:done:${date}`;
const validDate = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : israelToday());

export async function GET(req: NextRequest) {
  if (!isAdminRequest()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const date = validDate(new URL(req.url).searchParams.get('date'));
  const [from, to] = israelDayRange(date);
  const orders = await listOrders(from, to);
  return NextResponse.json({
    date,
    orders,
    summary: summarizeItems(orders),
    stockDoneAt: await kvGet<string>(stockDoneKey(date)),
  });
}

/** Marks the day's stock as deducted by hand (or clears the mark). */
export async function POST(req: NextRequest) {
  if (!isAdminRequest()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { date, done } = (await req.json()) as { date?: string; done?: boolean };
  const day = validDate(date ?? null);
  const value = done ? new Date().toISOString() : null;
  await kvSet(stockDoneKey(day), value);
  return NextResponse.json({ date: day, stockDoneAt: value });
}
