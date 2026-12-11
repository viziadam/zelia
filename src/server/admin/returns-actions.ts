'use server';

import { revalidatePath } from 'next/cache';
import { parseBani } from '@/domain/product-form';
import { isReturnStatus } from '@/domain/rma';
import { requireAdmin } from '@/server/admin-guard';
import {
  changeReturnStatus,
  createReturn,
  refundReturn,
  type ReturnFailure,
} from '@/server/admin/returns';

export type ReturnActionResult =
  | { ok: true; id?: string; pointsReverted?: number }
  | { ok: false; code: ReturnFailure['code'] | 'invalid_input'; fields?: Record<string, string> };

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};

const refresh = (orderId?: string, returnId?: string) => {
  revalidatePath('/admin/returns');
  if (returnId) revalidatePath(`/admin/returns/${returnId}`);
  if (orderId) revalidatePath(`/admin/orders/${orderId}`);
};

export async function createReturnAction(
  orderId: string,
  formData: FormData,
): Promise<ReturnActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const quantities: Record<string, number> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith('qty:') || typeof value !== 'string') continue;
    quantities[key.slice(4)] = value.trim() === '' ? 0 : Number(value);
  }
  const r = await createReturn(admin.id, orderId, {
    reason: text(formData, 'reason'),
    note: text(formData, 'note'),
    quantities,
  });
  if (!r.ok)
    return {
      ok: false,
      code: r.code,
      fields: r.code === 'invalid' ? (r.errors as Record<string, string>) : undefined,
    };
  refresh(orderId);
  return { ok: true, id: r.id };
}

export async function changeReturnStatusAction(
  id: string,
  to: string,
): Promise<ReturnActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  if (!isReturnStatus(to)) return { ok: false, code: 'invalid_input' };
  const r = await changeReturnStatus(admin.id, id, to);
  if (!r.ok) return { ok: false, code: r.code };
  refresh(undefined, id);
  return { ok: true };
}

export async function refundReturnAction(
  id: string,
  formData: FormData,
): Promise<ReturnActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const bani = parseBani(text(formData, 'amount'));
  if (bani === null)
    return { ok: false, code: 'invalid_input', fields: { amount: 'invalid_amount' } };
  const r = await refundReturn(admin.id, id, bani);
  if (!r.ok)
    return {
      ok: false,
      code: r.code,
      fields: r.code === 'refund_invalid' ? { amount: r.reason } : undefined,
    };
  refresh(undefined, id);
  return { ok: true, pointsReverted: r.pointsReverted };
}
