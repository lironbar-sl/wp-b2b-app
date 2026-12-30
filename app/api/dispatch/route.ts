import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { createJob } from '@/lib/jobStore';
import { getOrder, markOrderPaid } from '@/lib/orderStore';
import { notifyOrderPaid } from '@/lib/orderNotify';
import { sendWhatsApp } from '@/lib/whatsapp';
import { getPaymentResult } from '../payment/store';
import { TRANZILA_TERMINAL } from '@/config/payment';
import { COURIERS, WAREHOUSE_ADDRESS, BASE_ETA_MINUTES } from '@/config/couriers';

function cityOf(address: string) {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    orderId: string;
    orderNumber: string;
    itemCount: number;
    totalAmount: number;
    customerName?: string;
    customerPhone?: string;
    deliveryAddress?: string;
  };
  const { orderId } = body;

  // Only paid orders go out to couriers (skipped in demo mode, when no terminal is set).
  if (TRANZILA_TERMINAL && !(await getPaymentResult(orderId))) {
    return NextResponse.json({ status: 'unpaid' }, { status: 402 });
  }

  // The order saved at checkout is the source of truth; the request body is a fallback
  // for orders created before orders were stored on the server.
  const stored = await getOrder(orderId);
  if (!TRANZILA_TERMINAL) {
    const paid = await markOrderPaid(orderId, 'demo');
    if (paid) await notifyOrderPaid(paid);
  }

  if (COURIERS.length === 0) {
    console.warn('[dispatch] No couriers configured (set COURIER_1_PHONE in Vercel)');
    return NextResponse.json({ status: 'no_couriers' }, { status: 503 });
  }

  const orderNumber = stored?.orderNumber ?? body.orderNumber;
  const itemCount = stored ? stored.items.reduce((s, it) => s + it.quantity, 0) : body.itemCount;
  const totalAmount = stored?.total ?? body.totalAmount;
  const deliveryAddress = stored?.shippingAddress || body.deliveryAddress || '';
  const customerName = stored
    ? [stored.customer.company, stored.customer.contact].filter(Boolean).join(' · ')
    : body.customerName ?? '';
  const customerPhone = stored?.customer.phone || body.customerPhone || '';

  // Idempotent — don't create duplicate jobs
  const token = nanoid(16);
  const couriers = COURIERS.map((c) => ({ ...c, key: nanoid(12) }));
  const created = await createJob(token, {
    orderId,
    orderNumber,
    itemCount,
    totalAmount,
    customerName,
    customerPhone,
    deliveryAddress,
    couriers,
    courierKey: null,
    courierName: null,
    courierPhone: null,
    etaMinutes: null,
    acceptedAt: null,
    pickedUpAt: null,
    deliveredAt: null,
    createdAt: new Date().toISOString(),
  });
  if (!created) {
    return NextResponse.json({ status: 'already_dispatched' });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wp-b2b.vercel.app';
  const city = cityOf(deliveryAddress);

  const results = await Promise.all(
    couriers.map((courier) => {
      // Opening the link only shows the job — taking it needs a tap on the page,
      // so WhatsApp link previews can't grab the delivery.
      const jobPath = `dispatch/job?t=${token}&k=${courier.key}`;
      const text = [
        `🚚 משלוח חדש מ-WP Wholesale`,
        `📋 מספר: ${orderNumber}`,
        `📦 ${itemCount} פריטים | ₪${totalAmount.toLocaleString('he-IL')}`,
        `📍 איסוף: ${WAREHOUSE_ADDRESS}`,
        ...(city ? [`🏁 יעד: ${city}`] : []),
        `⏱ ETA משוער: ~${BASE_ETA_MINUTES} דקות`,
        ``,
        `👇 לפרטים ולקיחה (ראשון לוקח!):`,
        `${appUrl}/${jobPath}`,
      ].join('\n');

      if (process.env.NODE_ENV !== 'production') console.warn(`[dispatch] ${courier.name}: ${appUrl}/${jobPath}`);

      return sendWhatsApp(courier.phone, text, {
        contentSid: process.env.COURIER_JOB_TEMPLATE_SID,
        variables: { '1': orderNumber, '2': city || '—', '3': jobPath },
      });
    }),
  );

  const sent = results.filter(Boolean).length;
  console.log(`[dispatch] Sent to ${sent}/${couriers.length} couriers — order ${orderNumber}`);

  return NextResponse.json({ status: 'dispatched', courierCount: couriers.length, sent });
}
