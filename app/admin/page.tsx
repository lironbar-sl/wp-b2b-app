'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardCheck, LogOut, MapPin, MessageCircle, Phone, RefreshCw } from 'lucide-react';
import type { StoredOrder, StoredOrderStatus } from '@/lib/orderStore';

interface DayData {
  date: string;
  orders: StoredOrder[];
  summary: { productId: string; name: string; barcode: string; quantity: number; total: number }[];
  stockDoneAt: string | null;
}

const STATUS: Record<StoredOrderStatus, { label: string; cls: string }> = {
  pending_payment: { label: 'לא שולם', cls: 'bg-slate-100 text-slate-500' },
  paid: { label: 'שולם · מחכה לשליח', cls: 'bg-amber-100 text-amber-700' },
  courier_assigned: { label: 'שליח בדרך למחסן', cls: 'bg-blue-100 text-blue-700' },
  picked_up: { label: 'בדרך ללקוח', cls: 'bg-indigo-100 text-indigo-700' },
  delivered: { label: 'נמסר', cls: 'bg-emerald-100 text-emerald-700' },
};

const ils = (n: number) =>
  new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 2 }).format(n);
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
const shiftDate = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const todayIL = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const prettyDate = (date: string) => date.split('-').reverse().join('/');

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (res.ok) onDone();
    else setError((await res.json().catch(() => null))?.error ?? 'שגיאה');
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-2xl shadow-sm p-6 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">ניהול הזמנות</h1>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="סיסמת ניהול"
          autoComplete="current-password"
          className="w-full h-11 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-400"
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={busy || !password}
          className="w-full h-11 rounded-xl bg-slate-900 text-white font-semibold disabled:opacity-50"
        >
          {busy ? '...' : 'כניסה'}
        </button>
      </form>
    </div>
  );
}

function OrderCard({ order }: { order: StoredOrder }) {
  const [open, setOpen] = useState(false);
  const status = STATUS[order.status];
  const units = order.items.reduce((s, it) => s + it.quantity, 0);
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} className="w-full text-right p-4 flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm font-semibold text-slate-900">{order.orderNumber}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${status.cls}`}>{status.label}</span>
            {order.paymentMode === 'demo' && <span className="text-xs text-slate-400">הדגמה</span>}
          </div>
          <p className="text-sm text-slate-600 mt-1 truncate">
            {[order.customer.company, order.customer.contact].filter(Boolean).join(' · ') || 'לקוח'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            {time(order.createdAt)} · {units} יח׳{order.courierName ? ` · שליח: ${order.courierName}` : ''}
          </p>
        </div>
        <span className="font-bold text-slate-900 tabular-nums">{ils(order.total)}</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 px-4 py-3 space-y-3 text-sm">
          {order.shippingAddress && (
            <p className="flex items-center gap-2 text-slate-600">
              <MapPin className="w-4 h-4 text-slate-400" />
              {order.shippingAddress}
            </p>
          )}
          {order.customer.phone && (
            <a href={`tel:${order.customer.phone}`} className="flex items-center gap-2 text-blue-600" dir="ltr">
              <Phone className="w-4 h-4" />
              {order.customer.phone}
            </a>
          )}
          <ul className="space-y-1">
            {order.items.map((it) => (
              <li key={it.productId} className="flex justify-between gap-3">
                <span className="text-slate-700">
                  {it.quantity} × {it.name}
                </span>
                <span className="text-slate-500 tabular-nums whitespace-nowrap">{ils(it.quantity * it.unitPrice)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  const [date, setDate] = useState(todayIL);
  const [data, setData] = useState<DayData | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/admin/orders?date=${date}`, { cache: 'no-store' });
    setLoading(false);
    if (res.status === 401) return setNeedLogin(true);
    setNeedLogin(false);
    if (res.ok) setData(await res.json());
  }, [date]);

  useEffect(() => {
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

  async function toggleStockDone() {
    if (!data) return;
    const res = await fetch('/api/admin/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, done: !data.stockDoneAt }),
    });
    if (res.ok) setData({ ...data, ...(await res.json()) });
  }

  const [testResult, setTestResult] = useState<string | null>(null);
  async function sendTest() {
    setTestResult('שולח…');
    const res = await fetch('/api/admin/test-whatsapp', { method: 'POST' });
    const data = await res.json().catch(() => null);
    const r = data?.results?.[0];
    if (!r) return setTestResult(data?.error ?? 'שגיאה');
    if (r.ok) return setTestResult(`נשלח (סטטוס: ${r.status}). בדוק בוואטסאפ.`);
    if (r.errorCode === 63016)
      return setTestResult('וואטסאפ חסם: עברו יותר מ-24 שעות מאז שכתבת למספר העסקי. שלח לו "היי" מהטלפון ונסה שוב.');
    setTestResult(`נכשל${r.errorCode ? ` (קוד ${r.errorCode})` : ''}: ${r.error ?? r.status}`);
  }

  async function logout() {
    await fetch('/api/admin/login', { method: 'DELETE' });
    setNeedLogin(true);
  }

  if (needLogin) return <Login onDone={load} />;

  const paid = data?.orders.filter((o) => o.paidAt) ?? [];
  const dayTotal = paid.reduce((s, o) => s + o.total, 0);
  const isToday = date === todayIL();

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white px-4 pt-6 pb-4 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <h1 className="text-lg font-bold">הזמנות</h1>
          <div className="flex items-center gap-1">
            <button type="button" onClick={load} aria-label="רענון" className="p-2 rounded-lg hover:bg-white/10">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={sendTest} aria-label="שלח הודעת בדיקה" className="p-2 rounded-lg hover:bg-white/10">
              <MessageCircle className="w-4 h-4" />
            </button>
            <button type="button" onClick={logout} aria-label="יציאה" className="p-2 rounded-lg hover:bg-white/10">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="max-w-2xl mx-auto flex items-center justify-between mt-3">
          <button type="button" onClick={() => setDate(shiftDate(date, -1))} className="p-2 rounded-lg hover:bg-white/10" aria-label="יום קודם">
            <ChevronRight className="w-5 h-5" />
          </button>
          <div className="text-center">
            <p className="font-semibold">{isToday ? 'היום' : prettyDate(date)}</p>
            <p className="text-xs text-slate-400 tabular-nums">
              {paid.length} הזמנות ששולמו · {ils(dayTotal)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDate(shiftDate(date, 1))}
            disabled={isToday}
            className="p-2 rounded-lg hover:bg-white/10 disabled:opacity-30"
            aria-label="יום הבא"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-4 space-y-4">
        {testResult && (
          <div className="bg-white rounded-2xl border border-slate-100 p-3 text-sm text-slate-700 flex items-start justify-between gap-3">
            <span>{testResult}</span>
            <button type="button" onClick={() => setTestResult(null)} className="text-slate-400">✕</button>
          </div>
        )}
        {/* End-of-day list for deducting stock by hand in NewOrder */}
        <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-slate-900">להוריד מהמלאי</h2>
            {data && data.summary.length > 0 && (
              <button
                type="button"
                onClick={toggleStockDone}
                className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full ${
                  data.stockDoneAt ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-900 text-white'
                }`}
              >
                <ClipboardCheck className="w-4 h-4" />
                {data.stockDoneAt ? `הורד ב-${time(data.stockDoneAt)}` : 'סמן שהורדתי'}
              </button>
            )}
          </div>
          {!data || data.summary.length === 0 ? (
            <p className="text-sm text-slate-400">אין מכירות ששולמו ביום הזה.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 text-right">
                  <th className="font-medium pb-2">מוצר</th>
                  <th className="font-medium pb-2">ברקוד</th>
                  <th className="font-medium pb-2 text-left">כמות</th>
                </tr>
              </thead>
              <tbody className={data.stockDoneAt ? 'opacity-50' : ''}>
                {data.summary.map((r) => (
                  <tr key={r.productId} className="border-t border-slate-100">
                    <td className="py-2 pe-2 text-slate-800">{r.name}</td>
                    <td className="py-2 pe-2 font-mono text-xs text-slate-500" dir="ltr">{r.barcode || '—'}</td>
                    <td className="py-2 text-left font-bold tabular-nums">{r.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="space-y-2">
          {data?.orders.length === 0 && <p className="text-center text-sm text-slate-400 py-8">אין הזמנות ביום הזה.</p>}
          {data?.orders.map((o) => <OrderCard key={o.id} order={o} />)}
        </section>
      </main>
    </div>
  );
}
