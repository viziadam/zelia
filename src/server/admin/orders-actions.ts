'use server';

import { isOrderEmailKind } from '@/domain/order-email';
import { isOrderStatus } from '@/domain/order-state';
import { parseBani } from '@/domain/product-form';
import {
  changeOrderStatus,
  refundOrder,
  resendOrderEmail,
  saveInternalNote,
  updateTracking,
  type OrderFailure,
} from '@/server/admin/orders';
import { requireAdmin } from '@/server/admin-guard';

export type OrderActionResult =
  | { ok: true; email?: 'sent' | 'skipped' | 'failed' }
  | { ok: false; code: OrderFailure['code'] | 'invalid_input'; fields?: Record<string, string> };

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};
const tracking = (fd: FormData) => ({
  trackingNumber: text(fd, 'trackingNumber'),
  carrier: text(fd, 'carrier'),
  trackingUrl: text(fd, 'trackingUrl'),
});
const fail = (r: { ok: false } & OrderFailure): OrderActionResult => ({
  ok: false,
  code: r.code,
  fields: r.code === 'tracking_invalid' ? (r.errors as Record<string, string>) : undefined,
});

export async function changeStatusAction(
  id: string,
  to: string,
  formData: FormData,
): Promise<OrderActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  if (!isOrderStatus(to)) return { ok: false, code: 'invalid_input' };
  const r = await changeOrderStatus(admin.id, id, to, tracking(formData));
  return r.ok ? { ok: true, email: r.email } : fail(r);
}

export async function updateTrackingAction(
  id: string,
  formData: FormData,
): Promise<OrderActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const r = await updateTracking(admin.id, id, tracking(formData));
  return r.ok ? { ok: true, email: r.email } : fail(r);
}

export async function saveNoteAction(id: string, formData: FormData): Promise<OrderActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const r = await saveInternalNote(admin.id, id, text(formData, 'note'));
  return r.ok ? { ok: true } : fail(r);
}

export async function refundAction(id: string, formData: FormData): Promise<OrderActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const amount = parseBani(text(formData, 'amount'));
  if (amount === null) return { ok: false, code: 'refund_invalid', fields: { amount: 'invalid' } };
  const r = await refundOrder(admin.id, id, amount);
  return r.ok ? { ok: true } : fail(r);
}

export async function resendEmailAction(id: string, kind: string): Promise<OrderActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  if (!isOrderEmailKind(kind)) return { ok: false, code: 'invalid_input' };
  const r = await resendOrderEmail(admin.id, id, kind);
  return r.ok ? { ok: true, email: r.email } : fail(r);
}
