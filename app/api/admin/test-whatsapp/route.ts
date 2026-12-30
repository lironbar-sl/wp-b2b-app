import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { orderAlertPhones, sendWhatsAppTest } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

export async function POST() {
  if (!isAdminRequest()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const phones = orderAlertPhones();
  if (phones.length === 0) return NextResponse.json({ results: [], error: 'לא הוגדר מספר (COURIER_1_PHONE)' });
  const results = await Promise.all(
    phones.map((p) => sendWhatsAppTest(p, '✅ הודעת בדיקה מ-WP B2B — הוואטסאפ מחובר.')),
  );
  return NextResponse.json({ results });
}
