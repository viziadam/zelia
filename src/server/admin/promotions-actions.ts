'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/server/admin-guard';
import { deletePromotion, savePromotion } from '@/server/admin/promotions';
import type { PromotionFormInput } from '@/domain/promotion-form';

const area = { area: 'marketing' } as const;

export type PromotionSaveState =
  { ok: true; id: string } | { ok: false; errors: Record<string, string>; code?: string };

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

export async function savePromotionAction(fd: FormData): Promise<PromotionSaveState> {
  const admin = await requireAdmin(area);
  const input: PromotionFormInput = {
    nameRo: str(fd, 'nameRo'),
    nameHu: str(fd, 'nameHu'),
    nameEn: str(fd, 'nameEn'),
    badgeRo: str(fd, 'badgeRo'),
    badgeHu: str(fd, 'badgeHu'),
    badgeEn: str(fd, 'badgeEn'),
    type: str(fd, 'type') === 'FIXED_PRICE' ? 'FIXED_PRICE' : 'PERCENT',
    value: str(fd, 'value'),
    startsAt: str(fd, 'startsAt'),
    endsAt: str(fd, 'endsAt'),
    showCountdown: fd.get('showCountdown') === 'on',
    enabled: fd.get('enabled') === 'on',
    skus: str(fd, 'skus'),
    categories: fd.getAll('categories').filter((x): x is string => typeof x === 'string'),
    groups: str(fd, 'groups'),
  };
  const id = str(fd, 'id') || null;
  const r = await savePromotion(admin.id, id, input);
  if (r.ok) {
    revalidatePath('/admin/promotions');
    redirect('/admin/promotions?saved=1');
  }
  return { ok: false, errors: r.errors as Record<string, string>, code: r.code };
}

export async function deletePromotionAction(id: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin(area);
  const ok = await deletePromotion(admin.id, String(id));
  revalidatePath('/admin/promotions');
  return { ok };
}
