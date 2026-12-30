import twilio from 'twilio';

// WhatsApp through Twilio — the same account and sender as the Slothy WhatsApp agent.
// Env (names match that project's .env so its lines can be pasted into Vercel as-is):
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM (TWILIO_FROM_NUMBER also accepted)
//
// WhatsApp only delivers free text inside a 24h window after the recipient last wrote to
// the number. Outside it, an approved template (ContentSid) is required — pass one when set.

const sid = () => process.env.TWILIO_ACCOUNT_SID;
const token = () => process.env.TWILIO_AUTH_TOKEN;
const from = () => process.env.TWILIO_WHATSAPP_FROM ?? process.env.TWILIO_FROM_NUMBER;

export const isWhatsAppConfigured = () => !!(sid() && token() && from());

export function toWhatsAppAddress(phone: string): string {
  if (phone.startsWith('whatsapp:')) return phone;
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('972')) return `whatsapp:+${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `whatsapp:+972${digits.slice(1)}`;
  return `whatsapp:+${digits}`;
}

export interface WhatsAppTemplate {
  contentSid: string | undefined;
  variables: Record<string, string>;
}

/**
 * Sends a WhatsApp message. Uses the approved template when its ContentSid is configured,
 * and falls back to free text (delivered only inside the 24h window).
 * Returns false when WhatsApp isn't configured or sending failed — never throws.
 */
export async function sendWhatsApp(to: string, text: string, template?: WhatsAppTemplate): Promise<boolean> {
  if (!isWhatsAppConfigured()) {
    console.warn(`[whatsapp] not configured — would send to ${to}:\n${text}`);
    return false;
  }
  const client = twilio(sid()!, token()!);
  const base = { from: toWhatsAppAddress(from()!), to: toWhatsAppAddress(to) };
  try {
    if (template?.contentSid) {
      await client.messages.create({
        ...base,
        contentSid: template.contentSid,
        contentVariables: JSON.stringify(template.variables),
      });
    } else {
      await client.messages.create({ ...base, body: text.slice(0, 1500) });
    }
    return true;
  } catch (err) {
    console.error(`[whatsapp] send to ${to} failed:`, (err as Error).message);
    return false;
  }
}

/** Owner / staff phones that get order alerts (comma-separated). Falls back to courier 1. */
export function orderAlertPhones(): string[] {
  const raw = process.env.ORDER_ALERT_PHONE || process.env.COURIER_1_PHONE || '';
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/** Sends a free-text test message and reports what Twilio says a few seconds later. */
export async function sendWhatsAppTest(to: string, text: string) {
  if (!isWhatsAppConfigured()) return { to, ok: false, error: 'Twilio לא מוגדר ב-Vercel' };
  const client = twilio(sid()!, token()!);
  try {
    const msg = await client.messages.create({ from: toWhatsAppAddress(from()!), to: toWhatsAppAddress(to), body: text });
    await new Promise((r) => setTimeout(r, 5000));
    const after = await client.messages(msg.sid).fetch();
    return { to, ok: !['failed', 'undelivered'].includes(after.status), status: after.status, errorCode: after.errorCode ?? null };
  } catch (err) {
    const e = err as { code?: number; message?: string };
    return { to, ok: false, error: e.message ?? 'שגיאה', errorCode: e.code ?? null };
  }
}
