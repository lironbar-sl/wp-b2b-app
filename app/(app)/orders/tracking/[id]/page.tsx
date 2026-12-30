'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, MapPin, CheckCircle, Phone } from 'lucide-react';
import { useOrder } from '@/features/orders/useOrders';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { PixelCourierSearch } from '@/components/tracking/PixelCourierSearch';
import { ETA_BUFFER_MINUTES } from '@/config/couriers';
import { useAuthStore } from '@/store/authStore';

interface PageProps {
  params: { id: string };
}

interface DispatchStatus {
  found: boolean;
  courierName?: string;
  courierPhone?: string;
  etaMinutes?: number;
  acceptedAt?: string;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
}

function formatTime(d: Date) {
  return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
}

function getEtaWindow(acceptedAt: string, etaMinutes: number) {
  const base = new Date(acceptedAt).getTime() + etaMinutes * 60 * 1000;
  return {
    early: formatTime(new Date(base)),
    late: formatTime(new Date(base + ETA_BUFFER_MINUTES * 60 * 1000)),
    // Count down to the start of the arrival window, matching the "between X and Y" text.
    etaMs: base,
  };
}

function CourierInitials({ name }: { name: string }) {
  const initials = name.split(' ').map(p => p[0]).join('').slice(0, 2);
  return (
    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-400 to-cyan-400 flex items-center justify-center shadow-lg shadow-blue-500/30">
      <span className="text-white font-bold text-base">{initials}</span>
    </div>
  );
}

function CircularCountdown({ remainingMs, totalMs, delivered }: {
  remainingMs: number;
  totalMs: number;
  delivered: boolean;
}) {
  const R = 88;
  const circumference = 2 * Math.PI * R;
  const progress = delivered ? 1 : Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
  const dashOffset = circumference * (1 - progress);
  const mins = Math.max(0, Math.floor(remainingMs / 60000));
  const secs = Math.max(0, Math.floor((remainingMs % 60000) / 1000));

  return (
    <div className="relative flex items-center justify-center" style={{ width: 220, height: 220 }}>
      {!delivered && (
        <>
          <div className="absolute inset-0 rounded-full border border-cyan-500/10 animate-ping" style={{ animationDuration: '3s' }} />
          <div className="absolute inset-4 rounded-full border border-cyan-500/10 animate-ping" style={{ animationDuration: '2.5s', animationDelay: '0.5s' }} />
        </>
      )}
      <svg width="220" height="220" className="absolute" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="110" cy="110" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle
          cx="110" cy="110" r={R}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 0.8s ease' }}
        />
        <defs>
          <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
      </svg>
      <div className="flex flex-col items-center justify-center z-10">
        {delivered ? (
          <>
            <CheckCircle className="w-14 h-14 text-emerald-400 mb-1" />
            <span className="text-white text-sm font-semibold">נמסר!</span>
          </>
        ) : remainingMs <= 0 ? (
          <>
            <span className="text-white text-4xl font-black">הגיע</span>
            <span className="text-cyan-300 text-sm mt-1">בדקות הקרובות</span>
          </>
        ) : (
          <>
            <span className="text-white text-5xl font-black tabular-nums leading-none">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
            <span className="text-slate-400 text-xs mt-1 tracking-wide">דקות עד הגעה</span>
          </>
        )}
      </div>
    </div>
  );
}

export default function TrackingPage({ params }: PageProps) {
  const router = useRouter();
  const { id } = params;

  const { data: order } = useOrder(id);
  const user = useAuthStore((s) => s.user);
  const dispatchFiredRef = useRef(false);

  const [dispatchStatus, setDispatchStatus] = useState<DispatchStatus>({ found: false });
  const [remainingMs, setRemainingMs] = useState(0);
  const [totalMs, setTotalMs] = useState(1);
  const [isSearching, setIsSearching] = useState(true);

  // Trigger dispatch once when order is ready
  useEffect(() => {
    if (!order || dispatchFiredRef.current) return;
    dispatchFiredRef.current = true;

    const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
    fetch('/api/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: order.id,
        orderNumber: order.orderNumber,
        itemCount,
        totalAmount: order.totalAmount,
        customerName: [user?.companyName, `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim()]
          .filter(Boolean)
          .join(' · '),
        customerPhone: user?.phone ?? '',
        deliveryAddress: order.shippingAddress ?? '',
      }),
    }).catch(console.error);
  }, [order, user]);

  // Poll dispatch status every 4s
  useEffect(() => {
    if (!order?.id) return;

    const poll = async () => {
      const res = await fetch(`/api/dispatch/status?orderId=${order.id}`).catch(() => null);
      if (!res?.ok) return;
      const data: DispatchStatus = await res.json();
      if (data.found) {
        setDispatchStatus(data);
        setIsSearching(false);
        if (data.deliveredAt) clearInterval(interval);
      }
    };

    const interval = setInterval(poll, 4000);
    poll();
    return () => clearInterval(interval);
  }, [order?.id]);

  // Countdown
  useEffect(() => {
    if (!dispatchStatus.found || !dispatchStatus.acceptedAt || !dispatchStatus.etaMinutes) return;

    const { etaMs } = getEtaWindow(dispatchStatus.acceptedAt, dispatchStatus.etaMinutes);
    const total = dispatchStatus.etaMinutes * 60 * 1000;
    setTotalMs(total);

    const tick = () => setRemainingMs(Math.max(0, etaMs - Date.now()));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [dispatchStatus.acceptedAt, dispatchStatus.etaMinutes, dispatchStatus.found]);

  const etaWindow = dispatchStatus.acceptedAt && dispatchStatus.etaMinutes
    ? getEtaWindow(dispatchStatus.acceptedAt, dispatchStatus.etaMinutes)
    : null;

  const isDelivered = order?.status === 'delivered' || !!dispatchStatus.deliveredAt;
  const isPickedUp = !!dispatchStatus.pickedUpAt;
  const STEPS = [
    { key: 'paid', label: 'שולם' },
    { key: 'accepted', label: 'שליח נמצא' },
    { key: 'picked_up', label: 'נאסף' },
    { key: 'delivered', label: 'נמסר' },
  ];
  const stepIndex = isDelivered ? 3 : isPickedUp ? 2 : dispatchStatus.found ? 1 : 0;

  return (
    <div
      className="max-w-md mx-auto min-h-screen flex flex-col"
      style={{ background: 'linear-gradient(170deg, #060e1e 0%, #0a1628 55%, #0f1f3d 100%)' }}
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-12 pb-4">
        <button type="button" onClick={() => router.back()} aria-label="חזרה"
          className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <p className="text-white font-semibold text-sm">{order?.orderNumber ?? 'מעקב הזמנה'}</p>
          <p className="text-slate-500 text-xs">
            <MapPin className="w-3 h-3 inline mb-0.5 me-0.5" />
            {order?.shippingAddress ? `משלוח אל: ${order.shippingAddress}` : 'מעקב משלוח'}
          </p>
        </div>
      </div>

      {/* Main area */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-4">
        {!order ? (
          <LoadingSpinner size="lg" />
        ) : isSearching ? (
          <PixelCourierSearch since={order.submittedAt} />
        ) : (
          <div className="flex flex-col items-center gap-3 w-full">
            <CircularCountdown remainingMs={remainingMs} totalMs={totalMs} delivered={isDelivered} />
            <div className="text-center mt-2">
              {isDelivered ? (
                <p className="text-emerald-400 text-xl font-bold">ההזמנה נמסרה!</p>
              ) : (
                <>
                  <p className="text-white text-lg font-bold">
                    {isPickedUp ? 'השליח בדרך אליך' : 'השליח בדרך לאסוף את ההזמנה'}
                  </p>
                  {etaWindow && (
                    <p className="text-cyan-300 text-sm mt-1">
                      יגיע בין <span className="font-bold">{etaWindow.early}</span> ל-<span className="font-bold">{etaWindow.late}</span>
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom white card */}
      <div className="bg-white rounded-t-3xl px-5 pt-5 pb-8 shadow-2xl">
        {dispatchStatus.courierName && (
          <>
            <div className="flex items-center gap-3 mb-5">
              <CourierInitials name={dispatchStatus.courierName} />
              <div className="flex-1">
                <p className="text-slate-800 font-semibold text-sm">{dispatchStatus.courierName}</p>
                <p className="text-slate-400 text-xs">השליח שלך</p>
              </div>
              {dispatchStatus.courierPhone && !isDelivered && (
                <a
                  href={`tel:${dispatchStatus.courierPhone}`}
                  aria-label={`התקשר ל${dispatchStatus.courierName}`}
                  className="w-10 h-10 rounded-xl bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center"
                >
                  <Phone className="w-5 h-5 text-emerald-600" />
                </a>
              )}
            </div>
            <div className="h-px bg-slate-100 mb-4" />
          </>
        )}

        {/* Progress steps */}
        <div className="flex items-center justify-between px-2">
          {STEPS.map((step, idx) => {
            const done = idx < stepIndex;
            const active = idx === stepIndex;
            return (
              <div key={step.key} className="flex flex-col items-center gap-1.5 flex-1">
                <div className="flex items-center w-full">
                  {idx > 0 && (
                    <div className={`flex-1 h-0.5 -mt-4 ${done ? 'bg-blue-500' : 'bg-slate-200'}`} />
                  )}
                  <div className={[
                    'w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0',
                    done ? 'bg-blue-500' : active ? 'bg-blue-500 ring-4 ring-blue-100' : 'bg-slate-100 border border-slate-200',
                  ].join(' ')}>
                    {done ? (
                      <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : active ? (
                      <div className="w-2.5 h-2.5 bg-white rounded-full" />
                    ) : null}
                  </div>
                  {idx < STEPS.length - 1 && (
                    <div className={`flex-1 h-0.5 -mt-4 ${done ? 'bg-blue-500' : 'bg-slate-200'}`} />
                  )}
                </div>
                <span className={`text-[11px] font-medium text-center ${done || active ? 'text-blue-600' : 'text-slate-400'}`}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <style>{`
        @keyframes bounce {
          0%,100%{transform:translateY(0);opacity:.6}
          50%{transform:translateY(-6px);opacity:1}
        }
        @keyframes spin {
          from{transform:rotate(0deg)} to{transform:rotate(360deg)}
        }
      `}</style>
    </div>
  );
}
