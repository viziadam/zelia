'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/server/admin-guard';
import { deleteCoupon, saveCoupon } from '@/server/admin/coupons';
import type { CouponType } from '@/domain/coupon';
import type { CouponFormInput } from '@/domain/coupon-form';

const area = { area: 'marketing' } as const;

export type CouponSaveState =
  { ok: true; id: string } | { ok: false; errors: Record<string, string>; code?: string };

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

const TYPES: readonly string[] = ['PERCENT', 'FIXED', 'FREE_SHIPPING'];

export async function saveCouponAction(fd: FormData): Promise<CouponSaveState> {
  const admin = await requireAdmin(area);
  const type = str(fd, 'type');
  const input: CouponFormInput = {
    code: str(fd, 'code'),
    type: (TYPES.includes(type) ? type : 'PERCENT') as CouponType,
    value: str(fd, 'value'),
    minCart: str(fd, 'minCart'),
    startsAt: str(fd, 'startsAt'),
    endsAt: str(fd, 'endsAt'),
    maxRedemptions: str(fd, 'maxRedemptions'),
    maxPerCustomer: str(fd, 'maxPerCustomer'),
    combinable: fd.get('combinable') === 'on',
    enabled: fd.get('enabled') === 'on',
    descriptionRo: str(fd, 'descriptionRo'),
    descriptionHu: str(fd, 'descriptionHu'),
    descriptionEn: str(fd, 'descriptionEn'),
    skus: str(fd, 'skus'),
    categories: fd.getAll('categories').filter((x): x is string => typeof x === 'string'),
  };
  const id = str(fd, 'id') || null;
  const r = await saveCoupon(admin.id, id, input);
  if (r.ok) {
    revalidatePath('/admin/coupons');
    redirect('/admin/coupons?saved=1');
  }
  return { ok: false, errors: r.errors as Record<string, string>, code: r.code };
}

export async function deleteCouponAction(
  id: string,
): Promise<{ ok: boolean; reason?: 'has_redemptions' | 'not_found' }> {
  const admin = await requireAdmin(area);
  const r = await deleteCoupon(admin.id, String(id));
  revalidatePath('/admin/coupons');
  return r === 'deleted' ? { ok: true } : { ok: false, reason: r };
}
