'use server';

import { revalidatePath } from 'next/cache';
import { isVoiceLocale } from '@/domain/growth/brand-voice';
import { isPlatform } from '@/domain/growth/social';
import { parseBucharestLocal } from '@/domain/growth/email-campaign';
import { requireAdmin } from '@/server/admin-guard';
import { saveMetaFromAdmin, testMeta, type TestMetaResult } from '@/server/admin/meta';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import {
  approvePost,
  generatePostDrafts,
  liveSocialDeps,
  refreshPostMetrics,
  savePostCaption,
} from '@/server/growth/social';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const fail = (code: string): SettingsState => ({ ok: false, errors: {}, code });
const PAGE = '/admin/growth/social';

export async function generatePostDraftsAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const locale = str(fd, 'locale');
  const platforms = fd
    .getAll('platforms')
    .filter((p): p is string => typeof p === 'string')
    .filter(isPlatform);
  const sku = str(fd, 'sku').trim();
  if (!isVoiceLocale(locale)) return { ok: false, errors: { locale: 'invalid' } };
  if (!platforms.length) return { ok: false, errors: { platforms: 'required' } };
  if (!sku) return { ok: false, errors: { sku: 'required' } };
  const r = await generatePostDrafts(
    { campaignId: str(fd, 'campaignId') || null, platforms, locale, sku },
    await liveSocialDeps(),
  );
  revalidatePath(PAGE);
  if (r.status === 'ok') return { ok: true };
  return fail(
    {
      no_product: 'social_no_product',
      no_photo: 'social_no_photo',
      no_campaign: 'social_no_campaign',
      not_connected: 'social_ai_not_connected',
      budget: 'social_ai_budget',
      failed: 'social_ai_failed',
    }[r.status],
  );
}

export async function savePostCaptionAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const r = await savePostCaption(
    { id: str(fd, 'id'), caption: str(fd, 'caption') },
    await liveSocialDeps(),
  );
  revalidatePath(PAGE);
  if (r.ok) return { ok: true };
  if (r.code === 'invalid') return { ok: false, errors: { caption: r.error } };
  return fail(r.code === 'locked' ? 'social_locked' : 'social_not_found');
}

/** The approval reaches the public and fixes the time: the owner's decision (settings area), audited. */
export async function approvePostAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const at = parseBucharestLocal(str(fd, 'at'));
  if (!at) return { ok: false, errors: { at: 'invalid' } };
  const id = str(fd, 'id');
  const r = await approvePost({ id, at, adminId: admin.id }, await liveSocialDeps());
  revalidatePath(PAGE);
  if (r.ok) {
    await writeAudit({
      adminUserId: admin.id,
      action: 'social_post.approve',
      entityType: 'SocialPost',
      entityId: id,
      after: { scheduledAt: at.toISOString() },
    });
    return { ok: true };
  }
  if (r.code === 'too_soon' || r.code === 'too_far') return { ok: false, errors: { at: r.code } };
  return fail(`social_${r.code}`);
}

export async function refreshMetricsAction(): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  await refreshPostMetrics(await liveSocialDeps());
  revalidatePath(PAGE);
  return { ok: true };
}

/** Only a draft or a failed post may go: what was published stays on record. */
export async function deletePostAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const r = await prisma.socialPost.deleteMany({
    where: { id: str(fd, 'id'), status: { in: ['draft', 'failed'] } },
  });
  revalidatePath(PAGE);
  return r.count > 0 ? { ok: true } : fail('social_locked');
}

/** Token and ids are the owner's (integrations area); the token is write-only. */
export async function saveMetaAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveMetaFromAdmin(admin.id, {
    accessToken: str(fd, 'accessToken'),
    clear: fd.get('clear') === 'on',
    pageId: str(fd, 'pageId'),
    igUserId: str(fd, 'igUserId'),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

export async function testMetaAction(): Promise<TestMetaResult> {
  await requireAdmin({ area: 'integrations' });
  const r = await testMeta();
  revalidatePath('/admin/integrations');
  return r;
}
