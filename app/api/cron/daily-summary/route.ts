import { NextRequest, NextResponse } from 'next/server';
import { israelDayRange, israelToday, listOrders, summarizeItems } from '@/lib/orderStore';
import { kvSetIfAbsent } from '@/lib/kv';
import { orderAlertPhones, sendWhatsApp } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

// Runs once a day (vercel.json crons): WhatsApp to the owner with what was sold today,
// so stock can be deducted by hand in NewOrder.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const date = israelToday();
  // At most one summary a day, even if the URL is called again.
  if (!(await kvSetIfAbsent(`summary:sent:${date}`, true, 60 * 60 * 48))) {
    return NextResponse.json({ status: 'already_sent', date });
  }

  const [from, to] = israelDayRange(date);
  const orders = (await listOrders(from, to)).filter((o) => o.paidAt);
  const rows = summarizeItems(orders);
  const total = orders.reduce((s, o) => s + o.total, 0);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wp-b2b.vercel.app';

  const text = orders.length
    ? [
        `📊 *סיכום יומי ${date.split('-').reverse().join('/')}*`,
        `${orders.length} הזמנות · ₪${total.toLocaleString('he-IL')}`,
        '',
        '*להוריד מהמלאי:*',
        ...rows.map((r) => `• ${r.quantity} × ${r.name}${r.barcode ? ` (${r.barcode})` : ''}`),
        '',
        `${appUrl}/admin`,
      ].join('\n')
    : `📊 סיכום יומי ${date.split('-').reverse().join('/')}: לא היו הזמנות היום.`;

  await Promise.all(
    orderAlertPhones().map((phone) =>
      sendWhatsApp(phone, text, {
        contentSid: process.env.DAILY_SUMMARY_TEMPLATE_SID,
        variables: { '1': date, '2': String(orders.length), '3': `₪${total.toLocaleString('he-IL')}` },
      }),
    ),
  );
  return NextResponse.json({ status: 'sent', date, orders: orders.length });
}
