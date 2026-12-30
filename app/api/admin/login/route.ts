import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE, checkPassword, isAdminConfigured } from '@/lib/adminAuth';

export async function POST(req: NextRequest) {
  if (!isAdminConfigured()) {
    return NextResponse.json({ error: 'לא הוגדרה סיסמת ניהול (ADMIN_PASSWORD ב-Vercel)' }, { status: 503 });
  }
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  // Slow down guessing.
  await new Promise((r) => setTimeout(r, 600));
  const session = checkPassword(password ?? '');
  if (!session) return NextResponse.json({ error: 'סיסמה שגויה' }, { status: 401 });

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_COOKIE);
  return res;
}
