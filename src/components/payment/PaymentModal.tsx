'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { X, CreditCard, CheckCircle } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import type { Order } from '@/types';

interface IframeRequest {
  action: string;
  fields: Record<string, string>;
}

interface Props {
  order: Order;
  amount: number;
  onSuccess: () => void;
  onClose: () => void;
}

function formatCurrency(n: number) {
  return new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' }).format(n);
}

export function PaymentModal({ order, amount, onSuccess, onClose }: Props) {
  const orderId = order.id;
  const user = useAuthStore((s) => s.user);
  const [iframeRequest, setIframeRequest] = useState<IframeRequest | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef(false);

  // Success can arrive from both the iframe message and the status poll — handle it once.
  const completePayment = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (pollRef.current) clearInterval(pollRef.current);
    setPaid(true);
    setTimeout(onSuccess, 1200);
  }, [onSuccess]);

  useEffect(() => {
    const customer = user
      ? {
          company: user.companyName,
          contact: `${user.firstName} ${user.lastName}`.trim(),
          email: user.email,
          phone: user.phone,
          address: user.deliveryAddress,
          city: user.deliveryCity,
          businessId: user.businessId,
        }
      : {};

    fetch('/api/payment/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId,
        orderNumber: order.orderNumber,
        amount,
        customer,
        shippingAddress: order.shippingAddress,
        items: order.items.map((it) => ({
          productId: it.productId,
          name: it.productName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        })),
      }),
    })
      .then(async r => {
        const data = await r.json();
        if (!r.ok) throw new Error(data?.error ?? `שגיאת שרת ${r.status}`);
        if (data.mode === 'demo') {
          setIsDemo(true);
        } else if (data.action && data.fields) {
          setIframeRequest({ action: data.action, fields: data.fields });
        } else {
          throw new Error('לא התקבלה כתובת תשלום מהשרת');
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        setFetchError(err instanceof Error ? err.message : 'שגיאה לא ידועה');
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, amount]);

  useEffect(() => {
    if (iframeRequest) formRef.current?.submit();
  }, [iframeRequest]);

  // Listen for postMessage from Tranzila success/fail page inside the iframe
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'TRANZILA_SUCCESS' && e.data?.orderId === orderId) {
        completePayment();
      }
      if (e.data?.type === 'TRANZILA_FAIL') {
        onClose();
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [orderId, completePayment, onClose]);

  // Poll for payment confirmation (fallback for webhook flow)
  useEffect(() => {
    if (isDemo) return;
    pollRef.current = setInterval(async () => {
      const res = await fetch(`/api/payment/status?orderId=${orderId}`).catch(() => null);
      if (!res?.ok) return;
      const data = await res.json();
      if (data.paid) completePayment();
    }, 3000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [orderId, isDemo, completePayment]);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col" style={{ background: 'rgba(0,0,0,0.7)' }}>
      {/* Backdrop tap to close */}
      <div className="flex-1" onClick={onClose} />

      {/* Bottom sheet */}
      <div className="bg-white rounded-t-3xl overflow-y-auto" style={{ maxHeight: '90vh', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-500" />
            <span className="font-bold text-slate-800">תשלום בכרטיס אשראי</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Amount strip */}
        <div className="bg-blue-50 px-5 py-3 flex items-center justify-between">
          <span className="text-sm text-slate-500">לתשלום</span>
          <span className="text-xl font-black text-blue-600 tabular-nums">{formatCurrency(amount)}</span>
        </div>

        {/* Content */}
        <div className="flex flex-col items-center justify-center" style={{ minHeight: 320 }}>
          {paid ? (
            <div className="flex flex-col items-center gap-3 py-10">
              <CheckCircle className="w-16 h-16 text-emerald-500" />
              <p className="text-lg font-bold text-slate-800">התשלום התקבל!</p>
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center gap-3 py-10">
              <span className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-slate-500">טוען טופס תשלום...</p>
            </div>
          ) : isDemo ? (
            <div className="flex flex-col items-center gap-4 px-6 py-8 text-center">
              <div className="w-14 h-14 bg-amber-100 rounded-full flex items-center justify-center">
                <CreditCard className="w-7 h-7 text-amber-600" />
              </div>
              <div>
                <p className="font-bold text-slate-800 mb-1">מצב הדגמה</p>
                <p className="text-sm text-slate-500">
                  הוסף <code className="bg-slate-100 px-1 rounded text-xs">TRANZILA_TERMINAL</code> ב-Vercel
                  כדי לעבור לחיוב אמיתי
                </p>
              </div>
              <button
                type="button"
                onClick={completePayment}
                className="w-full py-3.5 bg-blue-500 hover:bg-blue-600 text-white font-bold rounded-2xl"
              >
                סמלץ תשלום מוצלח
              </button>
            </div>
          ) : iframeRequest ? (
            <>
              <form
                ref={formRef}
                action={iframeRequest.action}
                method="POST"
                target="tranzila-iframe"
                className="hidden"
              >
                {Object.entries(iframeRequest.fields).map(([name, value]) => (
                  <input key={name} type="hidden" name={name} value={value} />
                ))}
              </form>
              <iframe
                name="tranzila-iframe"
                title="טופס תשלום מאובטח"
                className="w-full border-0"
                style={{ height: 520 }}
                allow="payment"
              />
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <p className="text-sm font-semibold text-red-500">שגיאה בטעינת טופס תשלום</p>
              {fetchError && <p className="text-xs text-slate-400">{fetchError}</p>}
              <button
                type="button"
                onClick={onClose}
                className="mt-2 text-sm text-blue-500 underline"
              >
                סגור ונסה שוב
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
