import type { StoredOrder } from '@/lib/orderStore';
import { orderAlertPhones, sendWhatsApp } from '@/lib/whatsapp';

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? 'https://wp-b2b.vercel.app';
const ils = (n: number) => `₪${n.toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;

/** WhatsApp to the owner for every paid order. */
export async function notifyOrderPaid(order: StoredOrder): Promise<void> {
  const lines = order.items.map((it) => `• ${it.quantity} × ${it.name}`);
  const who = [order.customer.company, order.customer.contact].filter(Boolean).join(' · ');
  const text = [
    `🛒 *הזמנה חדשה שולמה* — ${order.orderNumber}`,
    `💰 ${ils(order.total)}${order.paymentMode === 'demo' ? ' (מצב הדגמה)' : ''}`,
    who && `👤 ${who}${order.customer.phone ? ` · ${order.customer.phone}` : ''}`,
    order.shippingAddress && `📍 ${order.shippingAddress}`,
    '',
    ...lines,
    '',
    `${appUrl()}/admin`,
  ].filter((l) => typeof l === 'string').join('\n');

  await Promise.all(
    orderAlertPhones().map((phone) =>
      sendWhatsApp(phone, text, {
        contentSid: process.env.ORDER_ALERT_TEMPLATE_SID,
        variables: { '1': order.orderNumber, '2': ils(order.total), '3': order.shippingAddress || '—' },
      }),
    ),
  );
}
