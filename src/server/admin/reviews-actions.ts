'use server';

import { revalidatePath } from 'next/cache';
import { validateReviewSettings, type ReviewStatus } from '@/domain/review';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { moderateReview, replyToReview, saveReviewSettings } from '@/server/reviews';

const area = { area: 'reviews' } as const;
const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};

export async function moderateReviewAction(
  id: string,
  to: ReviewStatus,
): Promise<{ ok: boolean; bonus?: number; code?: string }> {
  const admin = await requireAdmin(area);
  if (to !== 'APPROVED' && to !== 'REJECTED') return { ok: false, code: 'invalid' };
  const r = await moderateReview(admin.id, String(id), to);
  revalidatePath('/admin/reviews');
  return r.ok ? { ok: true, bonus: r.bonus } : { ok: false, code: r.code };
}

export async function replyToReviewAction(id: string, fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const r = await replyToReview(admin.id, String(id), text(fd, 'reply'));
  if (!r.ok) {
    if (r.code === 'not_found') return { ok: false, errors: {}, code: 'not_found' };
    return { ok: false, errors: { reply: 'too_long' } };
  }
  revalidatePath('/admin/reviews');
  return { ok: true };
}

export async function saveReviewSettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const v = validateReviewSettings({
    requestDelayDays: text(fd, 'requestDelayDays'),
    bonusPoints: text(fd, 'bonusPoints'),
  });
  if (!v.data) return { ok: false, errors: v.errors };
  await saveReviewSettings(admin.id, v.data);
  revalidatePath('/admin/reviews');
  return { ok: true };
}
