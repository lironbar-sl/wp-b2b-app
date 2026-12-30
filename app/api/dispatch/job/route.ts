import { NextRequest, NextResponse } from 'next/server';
import { acceptJob, advanceJob, findCourier, getJob, type DispatchJob } from '@/lib/jobStore';
import { BASE_ETA_MINUTES, WAREHOUSE_ADDRESS } from '@/config/couriers';

type CourierView = 'open' | 'mine' | 'taken';

// What a courier sees through their personal link. Customer details are only
// revealed to the courier who took the job.
function viewFor(job: DispatchJob, courierKey: string) {
  const state: CourierView = !job.courierKey ? 'open' : job.courierKey === courierKey ? 'mine' : 'taken';
  const city = job.deliveryAddress.split(',').map((p) => p.trim()).filter(Boolean).at(-1) ?? '';
  return {
    state,
    courierName: findCourier(job, courierKey)?.name ?? '',
    orderNumber: job.orderNumber,
    itemCount: job.itemCount,
    totalAmount: job.totalAmount,
    warehouseAddress: WAREHOUSE_ADDRESS,
    city,
    ...(state === 'mine'
      ? {
          customerName: job.customerName,
          customerPhone: job.customerPhone,
          deliveryAddress: job.deliveryAddress,
          acceptedAt: job.acceptedAt,
          pickedUpAt: job.pickedUpAt,
          deliveredAt: job.deliveredAt,
        }
      : {}),
  };
}

async function load(token: string | null, key: string | null) {
  if (!token || !key) return null;
  const job = await getJob(token);
  if (!job) return null;
  const courier = findCourier(job, key);
  return courier ? { job, courier } : null;
}

export async function GET(req: NextRequest) {
  const params = new URL(req.url).searchParams;
  const found = await load(params.get('t'), params.get('k'));
  if (!found) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json(viewFor(found.job, found.courier.key));
}

export async function POST(req: NextRequest) {
  const { t, k, action } = (await req.json()) as { t?: string; k?: string; action?: string };
  const found = await load(t ?? null, k ?? null);
  if (!found) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const { courier } = found;

  let job: DispatchJob | null = null;
  if (action === 'accept') job = await acceptJob(t!, courier, BASE_ETA_MINUTES);
  else if (action === 'pickup' || action === 'deliver') job = await advanceJob(t!, courier.key, action);
  else return NextResponse.json({ error: 'bad_action' }, { status: 400 });

  // Lost the race or not this courier's job — return the current view so the page can show it.
  const current = job ?? (await getJob(t!));
  return NextResponse.json(viewFor(current!, courier.key), { status: job ? 200 : 409 });
}
