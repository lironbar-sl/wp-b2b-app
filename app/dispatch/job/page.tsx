'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle, MapPin, Navigation, Package, Phone, XCircle } from 'lucide-react';

interface CourierJobView {
  state: 'open' | 'mine' | 'taken';
  courierName: string;
  orderNumber: string;
  itemCount: number;
  totalAmount: number;
  warehouseAddress: string;
  city: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  acceptedAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
}

const wazeUrl = (address: string) =>
  `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;

function Screen({ tone, children }: { tone: 'blue' | 'green' | 'orange'; children: React.ReactNode }) {
  const bg = {
    blue: 'linear-gradient(170deg, #0a1628 0%, #1e3a5f 100%)',
    green: 'linear-gradient(170deg, #052e16 0%, #14532d 100%)',
    orange: 'linear-gradient(170deg, #1c0a00 0%, #431407 100%)',
  }[tone];
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-10 text-center" style={{ background: bg }}>
      <div className="w-full max-w-sm flex flex-col items-center gap-5">{children}</div>
    </div>
  );
}

function OrderPill({ job }: { job: CourierJobView }) {
  return (
    <div className="bg-white/10 rounded-full px-4 py-1.5">
      <span className="text-white font-mono text-sm font-semibold">{job.orderNumber}</span>
    </div>
  );
}

function ActionButton({ onClick, busy, children }: { onClick: () => void; busy: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white text-lg font-bold rounded-2xl transition-colors"
    >
      {busy ? '...' : children}
    </button>
  );
}

function JobContent() {
  const params = useSearchParams();
  const t = params.get('t') ?? '';
  const k = params.get('k') ?? '';

  const [job, setJob] = useState<CourierJobView | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/dispatch/job?t=${encodeURIComponent(t)}&k=${encodeURIComponent(k)}`)
      .then(async (r) => (r.ok ? setJob(await r.json()) : setError(true)))
      .catch(() => setError(true));
  }, [t, k]);

  const act = useCallback(
    async (action: 'accept' | 'pickup' | 'deliver') => {
      setBusy(true);
      try {
        const r = await fetch('/api/dispatch/job', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ t, k, action }),
        });
        if (r.status === 404) setError(true);
        else setJob(await r.json());
      } catch {
        setError(true);
      } finally {
        setBusy(false);
      }
    },
    [t, k],
  );

  if (error) {
    return (
      <Screen tone="orange">
        <XCircle className="w-16 h-16 text-orange-400" />
        <h1 className="text-white text-2xl font-black">הקישור לא תקין</h1>
        <p className="text-orange-200 text-sm">ייתכן שהמשלוח בוטל. פנה למחסן.</p>
      </Screen>
    );
  }

  if (!job) {
    return (
      <Screen tone="blue">
        <span className="w-10 h-10 border-4 border-white/30 border-t-white rounded-full animate-spin" />
      </Screen>
    );
  }

  if (job.state === 'taken') {
    return (
      <Screen tone="orange">
        <div className="w-24 h-24 bg-orange-500 rounded-full flex items-center justify-center shadow-xl shadow-orange-900/50">
          <XCircle className="w-12 h-12 text-white" />
        </div>
        <h1 className="text-white text-2xl font-black">אוחרת מדי</h1>
        <p className="text-orange-200">{job.courierName}, המשלוח נלקח כבר על ידי שליח אחר</p>
        <div className="w-full bg-white/10 rounded-2xl p-4">
          <p className="text-white font-semibold text-sm">😔 הפעם לא הצלחת</p>
          <p className="text-orange-200 text-xs mt-1">ההודעה הבאה תגיע בקרוב — היה מוכן!</p>
        </div>
      </Screen>
    );
  }

  if (job.state === 'open') {
    return (
      <Screen tone="blue">
        <div className="w-20 h-20 bg-blue-500 rounded-full flex items-center justify-center shadow-xl shadow-blue-900/50">
          <Package className="w-10 h-10 text-white" />
        </div>
        <h1 className="text-white text-2xl font-black">משלוח חדש</h1>
        <OrderPill job={job} />
        <div className="w-full bg-white/10 rounded-2xl p-5 text-right space-y-3">
          <p className="text-white text-sm">📦 {job.itemCount} פריטים</p>
          <p className="text-white text-sm">📍 איסוף: {job.warehouseAddress}</p>
          {job.city && <p className="text-white text-sm">🏁 יעד: {job.city}</p>}
        </div>
        <ActionButton onClick={() => act('accept')} busy={busy}>אני לוקח!</ActionButton>
        <p className="text-slate-400 text-xs">הראשון שלוחץ מקבל את המשלוח</p>
      </Screen>
    );
  }

  // state === 'mine'
  const delivered = !!job.deliveredAt;
  const pickedUp = !!job.pickedUpAt;

  if (delivered) {
    return (
      <Screen tone="green">
        <div className="w-24 h-24 bg-emerald-500 rounded-full flex items-center justify-center shadow-xl shadow-emerald-900/50">
          <CheckCircle className="w-12 h-12 text-white" />
        </div>
        <h1 className="text-white text-2xl font-black">המשלוח נמסר. תודה!</h1>
        <OrderPill job={job} />
      </Screen>
    );
  }

  const target = pickedUp ? job.deliveryAddress ?? '' : job.warehouseAddress;

  return (
    <Screen tone="green">
      <h1 className="text-white text-2xl font-black">{pickedUp ? 'בדרך ללקוח' : 'המשלוח שלך!'}</h1>
      <OrderPill job={job} />

      <div className="w-full bg-white/10 rounded-2xl p-5 text-right space-y-4">
        <div className="flex items-start gap-3">
          <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${pickedUp ? 'bg-emerald-500' : 'bg-white/20'}`}>
            {pickedUp ? <CheckCircle className="w-4 h-4 text-white" /> : <span className="text-white text-sm font-bold">1</span>}
          </div>
          <div>
            <p className="text-white font-semibold text-sm">איסוף מהמחסן</p>
            <p className="text-emerald-300 text-xs mt-0.5">{job.warehouseAddress}</p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
            <span className="text-white text-sm font-bold">2</span>
          </div>
          <div className="min-w-0">
            <p className="text-white font-semibold text-sm">מסירה ל{job.customerName || 'לקוח'}</p>
            <p className="text-emerald-300 text-xs mt-0.5">{job.deliveryAddress || 'כתובת לא נמסרה — התקשר ללקוח'}</p>
            {job.customerPhone && (
              <p className="text-emerald-300 text-xs mt-0.5" dir="ltr">{job.customerPhone}</p>
            )}
          </div>
        </div>
      </div>

      <div className="w-full flex gap-3">
        {target && (
          <a
            href={wazeUrl(target)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 flex items-center justify-center gap-2 py-3 bg-white/15 hover:bg-white/25 text-white font-semibold rounded-2xl"
          >
            <Navigation className="w-4 h-4" />
            {pickedUp ? 'נווט ללקוח' : 'נווט למחסן'}
          </a>
        )}
        {job.customerPhone && (
          <a
            href={`tel:${job.customerPhone}`}
            className="flex-1 flex items-center justify-center gap-2 py-3 bg-white/15 hover:bg-white/25 text-white font-semibold rounded-2xl"
          >
            <Phone className="w-4 h-4" />
            התקשר ללקוח
          </a>
        )}
      </div>

      {pickedUp ? (
        <ActionButton onClick={() => act('deliver')} busy={busy}>מסרתי ללקוח ✓</ActionButton>
      ) : (
        <ActionButton onClick={() => act('pickup')} busy={busy}>
          <span className="inline-flex items-center gap-2"><MapPin className="w-5 h-5" />אספתי מהמחסן</span>
        </ActionButton>
      )}
    </Screen>
  );
}

export default function CourierJobPage() {
  return (
    <Suspense>
      <JobContent />
    </Suspense>
  );
}
