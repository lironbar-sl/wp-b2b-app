import { NextRequest, NextResponse } from 'next/server';
import twilio from 'twilio';
import { nanoid } from 'nanoid';
import { createJob } from '@/lib/jobStore';
import { getPaymentResult } from '../payment/store';
import { TRANZILA_TERMINAL } from '@/config/payment';
import { COURIERS, WAREHOUSE_ADDRESS, BASE_ETA_MINUTES } from '@/config/couriers';

function cityOf(address: string) {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export async function POST(req: NextRequest) {
  const { orderId, orderNumber, itemCount, totalAmount, customerName, customerPhone, deliveryAddress } =
    (await req.json()) as {
      orderId: string;
      orderNumber: string;
      itemCount: number;
      totalAmount: number;
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
    };

  // Only paid orders go out to couriers (skipped in demo mode, when no terminal is set).
  if (TRANZILA_TERMINAL && !(await getPaymentResult(orderId))) {
    return NextResponse.json({ status: 'unpaid' }, { status: 402 });
  }

  if (COURIERS.length === 0) {
    console.warn('[dispatch] No couriers configured (set COURIER_1_PHONE in Vercel)');
    return NextResponse.json({ status: 'no_couriers' }, { status: 503 });
  }

  // Idempotent — don't create duplicate jobs
  const token = nanoid(16);
  const couriers = COURIERS.map((c) => ({ ...c, key: nanoid(12) }));
  const created = await createJob(token, {
    orderId,
    orderNumber,
    itemCount,
    totalAmount,
    customerName: customerName ?? '',
    customerPhone: customerPhone ?? '',
    deliveryAddress: deliveryAddress ?? '',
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

  // Send Twilio messages
  const sid  = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER; // e.g. "whatsapp:+14155238886" or "+972XXXXXXXXX"

  if (sid && auth && from) {
    const client = twilio(sid, auth);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wp-b2b.vercel.app';
    const useWhatsApp = from.startsWith('whatsapp:');
    const city = cityOf(deliveryAddress ?? '');

    const results = await Promise.allSettled(
      couriers.map(courier => {
        // Opening the link only shows the job — taking it needs a tap on the page,
        // so WhatsApp link previews can't grab the delivery.
        const jobUrl = `${appUrl}/dispatch/job?t=${token}&k=${courier.key}`;
        const to = useWhatsApp ? `whatsapp:${courier.phone}` : courier.phone;

        const body = [
          `🚚 משלוח חדש מ-WP Wholesale`,
          `📋 מספר: ${orderNumber}`,
          `📦 ${itemCount} פריטים | ₪${totalAmount.toLocaleString('he-IL')}`,
          `📍 איסוף: ${WAREHOUSE_ADDRESS}`,
          ...(city ? [`🏁 יעד: ${city}`] : []),
          `⏱ ETA משוער: ~${BASE_ETA_MINUTES} דקות`,
          ``,
          `👇 לפרטים ולקיחה (ראשון לוקח!):`,
          jobUrl,
        ].join('\n');

        return client.messages.create({ from, to, body });
      })
    );

    const sent = results.filter(r => r.status === 'fulfilled').length;
    console.log(`[dispatch] Sent to ${sent}/${couriers.length} couriers — order ${orderNumber}`);
  } else {
    // Without WhatsApp, log each courier's personal link so the flow can still be run by hand.
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wp-b2b.vercel.app';
    console.warn(`[dispatch] Twilio not configured — skipping WhatsApp send for ${orderNumber}. Courier links:`);
    for (const courier of couriers) {
      console.warn(`[dispatch]   ${courier.name}: ${appUrl}/dispatch/job?t=${token}&k=${courier.key}`);
    }
  }

  return NextResponse.json({ status: 'dispatched', courierCount: couriers.length });
}
