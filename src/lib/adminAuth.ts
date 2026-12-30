import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';

// The orders screen is protected by ADMIN_PASSWORD (set by the owner in Vercel).
// After login the browser keeps a cookie derived from the password, so changing
// the password logs everyone out.
export const ADMIN_COOKIE = 'wp_admin';

const sessionValue = (password: string) =>
  createHmac('sha256', password).update('wp-b2b-admin-v1').digest('hex');

export const isAdminConfigured = () => !!process.env.ADMIN_PASSWORD;

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(attempt: string): string | null {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || !safeEqual(attempt, password)) return null;
  return sessionValue(password);
}

export function isAdminRequest(): boolean {
  const password = process.env.ADMIN_PASSWORD;
  const cookie = cookies().get(ADMIN_COOKIE)?.value;
  return !!password && !!cookie && safeEqual(cookie, sessionValue(password));
}
