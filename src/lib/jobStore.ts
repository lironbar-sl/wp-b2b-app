import { kvGet, kvSet, kvSetIfAbsent } from '@/lib/kv';
import { updateOrder } from '@/lib/orderStore';

export interface JobCourier {
  key: string; // secret per-courier key, part of the courier's personal link
  name: string;
  phone: string;
}

export interface DispatchJob {
  orderId: string;
  orderNumber: string;
  itemCount: number;
  totalAmount: number;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  couriers: JobCourier[];
  courierKey: string | null; // key of the courier who took the job
  courierName: string | null;
  courierPhone: string | null;
  etaMinutes: number | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

const jobKey = (token: string) => `dispatch:job:${token}`;
const orderKey = (orderId: string) => `dispatch:order:${orderId}`;
const acceptKey = (token: string) => `dispatch:accepted:${token}`;

/** Creates a job for the order. Returns false if the order was already dispatched. */
export async function createJob(token: string, job: DispatchJob): Promise<boolean> {
  const claimed = await kvSetIfAbsent(orderKey(job.orderId), token);
  if (!claimed) return false;
  await kvSet(jobKey(token), job);
  return true;
}

export const getJob = (token: string) => kvGet<DispatchJob>(jobKey(token));

export async function getJobByOrderId(orderId: string): Promise<DispatchJob | null> {
  const token = await kvGet<string>(orderKey(orderId));
  return token ? getJob(token) : null;
}

export function findCourier(job: DispatchJob, key: string): JobCourier | undefined {
  return job.couriers.find((c) => c.key === key);
}

/** First courier to call this wins; later calls return null. */
export async function acceptJob(token: string, courier: JobCourier, etaMinutes: number): Promise<DispatchJob | null> {
  const job = await getJob(token);
  if (!job) return null;
  const won = await kvSetIfAbsent(acceptKey(token), courier.key);
  if (!won) return null;
  const accepted: DispatchJob = {
    ...job,
    courierKey: courier.key,
    courierName: courier.name,
    courierPhone: courier.phone,
    etaMinutes,
    acceptedAt: new Date().toISOString(),
  };
  await kvSet(jobKey(token), accepted);
  await updateOrder(job.orderId, {
    status: 'courier_assigned',
    courierName: courier.name,
    acceptedAt: accepted.acceptedAt,
  });
  return accepted;
}

/** Marks pickup / delivery. Only the courier who took the job may do this. */
export async function advanceJob(
  token: string,
  courierKey: string,
  step: 'pickup' | 'deliver',
): Promise<DispatchJob | null> {
  const job = await getJob(token);
  if (!job || job.courierKey !== courierKey) return null;
  const now = new Date().toISOString();
  const next: DispatchJob =
    step === 'pickup'
      ? { ...job, pickedUpAt: job.pickedUpAt ?? now }
      : { ...job, pickedUpAt: job.pickedUpAt ?? now, deliveredAt: job.deliveredAt ?? now };
  await kvSet(jobKey(token), next);
  await updateOrder(job.orderId, {
    status: next.deliveredAt ? 'delivered' : 'picked_up',
    pickedUpAt: next.pickedUpAt,
    deliveredAt: next.deliveredAt,
  });
  return next;
}
