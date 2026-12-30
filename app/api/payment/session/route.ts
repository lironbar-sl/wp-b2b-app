import { NextRequest, NextResponse } from 'next/server';
import { buildTranzilaIframeRequest, TRANZILA_TERMINAL, type TranzilaCustomer } from '@/config/payment';
import { getCatalog, isCatalogConfigured } from '@/lib/catalog';
import { getOrder, saveOrder, type StoredOrderItem } from '@/lib/orderStore';
import { setExpectedAmount } from '../store';

interface SessionBody {
  orderId?: string;
  orderNumber?: string;
  amount?: number;
  items?: { productId: string; name?: string; quantity: number; unitPrice?: number }[];
  shippingAddress?: string;
  customer?: TranzilaCustomer & { businessId?: string };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Prices the cart from NewOrder on the server, so the amount charged never comes
 * from the customer's phone. Returns null with an error message when it can't.
 */
async function priceItems(items: NonNullable<SessionBody['items']>) {
  if (!isCatalogConfigured()) {
    // Local dev without the NewOrder token — trust the cart prices.
    return {
      items: items.map((it) => ({ productId: it.productId, name: it.name ?? '', barcode: '', quantity: it.quantity, unitPrice: it.unitPrice ?? 0 })),
    };
  }
  const catalog = new Map((await getCatalog('0')).map((p) => [p.id, p]));
  const priced: StoredOrderItem[] = [];
  for (const it of items) {
    const p = catalog.get(it.productId);
    if (!p) return { error: `המוצר "${it.name ?? it.productId}" כבר לא זמין` };
    if (!Number.isInteger(it.quantity) || it.quantity < 1) return { error: 'כמות לא תקינה' };
    if (it.quantity > p.stock) return { error: `במלאי נשארו רק ${Math.max(p.stock, 0)} יח׳ של "${p.name}"` };
    priced.push({ productId: p.id, name: p.name, barcode: p.barcode, quantity: it.quantity, unitPrice: p.b2bPrice });
  }
  return { items: priced };
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as SessionBody;
  const { orderId, customer } = body;
  if (!orderId || !body.items?.length) {
    return NextResponse.json({ error: 'Missing orderId or items' }, { status: 400 });
  }

  // Re-opening payment for an order we already priced keeps the same lines.
  let order = await getOrder(orderId);
  if (order?.paidAt) return NextResponse.json({ error: 'ההזמנה כבר שולמה' }, { status: 409 });

  if (!order) {
    const priced = await priceItems(body.items);
    if ('error' in priced) return NextResponse.json({ error: priced.error }, { status: 409 });
    const total = round2(priced.items.reduce((s, it) => s + it.quantity * it.unitPrice, 0));

    // The cart showed the customer a price; if NewOrder now says otherwise, stop and let them refresh.
    if (body.amount !== undefined && Math.abs(total - body.amount) > 0.01) {
      return NextResponse.json(
        { error: `המחירים התעדכנו (סה״כ ₪${total}). חזור לעגלה ונסה שוב.`, total },
        { status: 409 },
      );
    }

    order = {
      id: orderId,
      orderNumber: body.orderNumber ?? orderId,
      status: 'pending_payment',
      items: priced.items,
      total,
      customer: {
        company: customer?.company ?? '',
        contact: customer?.contact ?? '',
        phone: customer?.phone ?? '',
        email: customer?.email ?? '',
        businessId: customer?.businessId ?? '',
      },
      shippingAddress: body.shippingAddress?.trim() ?? '',
      createdAt: new Date().toISOString(),
      paidAt: null,
      paymentMode: null,
      courierName: null,
      acceptedAt: null,
      pickedUpAt: null,
      deliveredAt: null,
    };
    await saveOrder(order);
  }

  if (!TRANZILA_TERMINAL) {
    return NextResponse.json({ mode: 'demo', demoAmount: order.total });
  }

  await setExpectedAmount(orderId, order.total);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const id = encodeURIComponent(orderId);

  const request = buildTranzilaIframeRequest({
    amount: order.total,
    customer: customer ?? {},
    description: `הזמנה ${order.orderNumber}`,
    notifyUrl: `${appUrl}/api/payment/notify?orderId=${id}`,
    successUrl: `${appUrl}/api/payment/return?result=success&orderId=${id}`,
    failUrl: `${appUrl}/api/payment/return?result=fail&orderId=${id}`,
  });

  return NextResponse.json({ mode: 'live', ...request });
}
