'use server';

import { revalidatePath } from 'next/cache';
import { validateLoyaltyForm } from '@/domain/loyalty-form';
import { requireAdmin } from '@/server/admin-guard';
import { saveLoyaltySettings } from '@/server/admin/loyalty';
import type { SettingsState } from '@/server/admin/settings-actions';
import { adjustPoints } from '@/server/loyalty';

const area = { area: 'loyalty' } as const;
const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};

export async function saveLoyaltySettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const v = validateLoyaltyForm({
    enabled: fd.get('enabled') === 'on',
    earnPercent: text(fd, 'earnPercent'),
    pointValue: text(fd, 'pointValue'),
    minRedeemPoints: text(fd, 'minRedeemPoints'),
    maxRedeemPercent: text(fd, 'maxRedeemPercent'),
    holdDays: text(fd, 'holdDays'),
    expiryMonths: text(fd, 'expiryMonths'),
    registrationBonus: text(fd, 'registrationBonus'),
  });
  if (!v.data) return { ok: false, errors: v.errors };
  await saveLoyaltySettings(admin.id, v.data);
  revalidatePath('/admin/loyalty');
  return { ok: true };
}

export async function adjustPointsAction(customerId: string, fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const raw = text(fd, 'points').trim();
  const points = /^[+-]?\d{1,7}$/.test(raw) ? Number(raw) : Number.NaN;
  const r = await adjustPoints(admin.id, String(customerId), points, text(fd, 'reason'));
  if (!r.ok) {
    if (r.code === 'not_found') return { ok: false, errors: {}, code: 'not_found' };
    return {
      ok: false,
      errors: {
        [r.code === 'invalid_points' || r.code === 'exceeds_balance' ? 'points' : 'reason']: r.code,
      },
    };
  }
  revalidatePath(`/admin/loyalty/${customerId}`);
  revalidatePath('/admin/loyalty');
  return { ok: true };
}
