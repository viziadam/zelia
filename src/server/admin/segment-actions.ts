'use server';

import { revalidatePath } from 'next/cache';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { validateCampaignForm } from '@/domain/growth/campaign';
import { validateSegmentForm } from '@/domain/growth/segments';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import {
  createCampaign,
  deleteCampaign,
  moveCampaign,
} from '@/server/growth/campaigns';
import {
  createSegment,
  deleteSegment,
  previewDefinition,
  saveSoftOptIn,
  snapshotSegment,
} from '@/server/growth/segments';
import { CAMPAIGN_STATUSES, type CampaignStatus } from '@/domain/growth/campaign';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const all = (fd: FormData, k: string) =>
  fd.getAll(k).filter((v): v is string => typeof v === 'string');

const segmentForm = (fd: FormData) =>
  validateSegmentForm({
    name: str(fd, 'name'),
    source: str(fd, 'source'),
    locales: all(fd, 'locales'),
    categoryIds: all(fd, 'categoryIds'),
    lastOrderWithinDays: str(fd, 'lastOrderWithinDays'),
    lastOrderOlderThanDays: str(fd, 'lastOrderOlderThanDays'),
    minOrders: str(fd, 'minOrders'),
    minTotal: str(fd, 'minTotal'),
    rfm: str(fd, 'rfm'),
  });

/** "How many would that be?": counts only, never a list. */
export async function previewSegmentAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const v = segmentForm(fd);
  if (!v.definition) return { ok: false, errors: v.errors };
  const t = createTranslator(admin.locale, await loadAdminMessages(admin.locale));
  const r = await previewDefinition(v.definition);
  return {
    ok: true,
    message: t('seg.preview', {
      matched: r.matched,
      eligible: r.eligible,
      optIn: r.byBasis.opt_in,
      soft: r.byBasis.soft_opt_in,
      unsubscribed: r.excluded.unsubscribed,
      noConsent: r.excluded.no_consent,
      anonymized: r.excluded.anonymized,
    }),
  };
}

export async function createSegmentAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const v = segmentForm(fd);
  if (!v.definition) return { ok: false, errors: v.errors };
  const id = await createSegment(v.name, v.definition, admin.id);
  await writeAudit({
    adminUserId: admin.id,
    action: 'segment.create',
    entityType: 'Segment',
    entityId: id,
    after: { name: v.name },
  });
  revalidatePath('/admin/growth/segments');
  return { ok: true };
}

export async function deleteSegmentAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  if (!(await deleteSegment(id))) return { ok: false, errors: {}, code: 'segment_not_found' };
  await writeAudit({
    adminUserId: admin.id,
    action: 'segment.delete',
    entityType: 'Segment',
    entityId: id,
  });
  revalidatePath('/admin/growth/segments');
  return { ok: true };
}

export async function snapshotSegmentAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const r = await snapshotSegment(str(fd, 'id'));
  revalidatePath('/admin/growth/segments');
  return r ? { ok: true } : { ok: false, errors: {}, code: 'segment_not_found' };
}

/**
 * The existing-customer exception of Legea 506/2004 art. 12(2): off until the owner switches it on. It is the
 * owner's decision (settings area), audited; it can only widen the audience to customers of the last N months.
 */
export async function saveSoftOptInAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const months = Number(str(fd, 'maxMonths'));
  if (!Number.isInteger(months) || months < 1 || months > 36)
    return { ok: false, errors: { maxMonths: 'out_of_range' } };
  const enabled = fd.get('enabled') === 'on';
  await saveSoftOptIn({ enabled, maxMonths: months });
  await writeAudit({
    adminUserId: admin.id,
    action: 'marketing.soft_opt_in',
    entityType: 'Setting',
    entityId: 'marketing.softOptIn',
    after: { enabled, maxMonths: months },
  });
  revalidatePath('/admin/growth/segments');
  return { ok: true };
}

export async function createCampaignAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const v = validateCampaignForm({
    name: str(fd, 'name'),
    goal: str(fd, 'goal'),
    startAt: str(fd, 'startAt'),
    endAt: str(fd, 'endAt'),
    channels: all(fd, 'channels'),
    budget: str(fd, 'budget'),
    segmentId: str(fd, 'segmentId'),
    couponId: str(fd, 'couponId'),
    promotionId: str(fd, 'promotionId'),
  });
  if (!v.data) return { ok: false, errors: v.errors };
  const id = await createCampaign(v.data, admin.id);
  await writeAudit({
    adminUserId: admin.id,
    action: 'campaign.create',
    entityType: 'Campaign',
    entityId: id,
    after: { name: v.data.name, utm: v.data.utmCampaign },
  });
  revalidatePath('/admin/growth/campaigns');
  return { ok: true };
}

export async function moveCampaignAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const to = str(fd, 'to');
  if (!(CAMPAIGN_STATUSES as readonly string[]).includes(to))
    return { ok: false, errors: {}, code: 'campaign_not_allowed' };
  const id = str(fd, 'id');
  const r = await moveCampaign(id, to as CampaignStatus);
  if (r !== 'ok') return { ok: false, errors: {}, code: `campaign_${r}` };
  await writeAudit({
    adminUserId: admin.id,
    action: 'campaign.status',
    entityType: 'Campaign',
    entityId: id,
    after: { status: to },
  });
  revalidatePath('/admin/growth/campaigns');
  return { ok: true };
}

export async function deleteCampaignAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  if (!(await deleteCampaign(id))) return { ok: false, errors: {}, code: 'campaign_not_allowed' };
  await writeAudit({
    adminUserId: admin.id,
    action: 'campaign.delete',
    entityType: 'Campaign',
    entityId: id,
  });
  revalidatePath('/admin/growth/campaigns');
  return { ok: true };
}
