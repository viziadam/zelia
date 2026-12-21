'use server';

import { revalidatePath } from 'next/cache';
import { isAdPlatform, fromLines, type AdEdits } from '@/domain/growth/ads';
import { isVoiceLocale } from '@/domain/growth/brand-voice';
import { parseRon } from '@/domain/growth/segments';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import {
  approveProposal,
  generateProposal,
  getProposal,
  liveAdDeps,
  rejectProposal,
  saveProposal,
} from '@/server/growth/ads';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const fail = (code: string): SettingsState => ({ ok: false, errors: {}, code });
const PAGE = '/admin/growth/ads';

export async function generateProposalAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const platform = str(fd, 'platform');
  const locale = str(fd, 'locale');
  if (!isAdPlatform(platform)) return { ok: false, errors: { platform: 'invalid' } };
  if (!isVoiceLocale(locale)) return { ok: false, errors: { locale: 'invalid' } };
  const categoryIds = fd.getAll('categoryIds').filter((v): v is string => typeof v === 'string');
  if (!categoryIds.length) return { ok: false, errors: { categoryIds: 'required' } };
  const ron = parseRon(str(fd, 'budget'));
  if (ron === null || ron === 'bad') return { ok: false, errors: { budget: 'invalid' } };
  const r = await generateProposal(
    {
      platform,
      locale,
      campaignId: str(fd, 'campaignId') || null,
      categoryIds,
      dailyBudgetBani: ron,
      createdBy: admin.id,
    },
    await liveAdDeps(),
  );
  revalidatePath(PAGE);
  if (r.status === 'ok') return { ok: true };
  if (r.status === 'bad_budget') return { ok: false, errors: { budget: 'invalid' } };
  return fail(
    {
      no_campaign: 'ads_no_campaign',
      no_category: 'ads_no_category',
      not_connected: 'ads_ai_not_connected',
      budget: 'ads_ai_budget',
      failed: 'ads_ai_failed',
    }[r.status],
  );
}

const lines = (fd: FormData, k: string) => fromLines(str(fd, k));
const int = (fd: FormData, k: string) => {
  const n = Number(str(fd, k));
  return Number.isInteger(n) ? n : undefined;
};

export async function saveProposalAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const row = await getProposal(id);
  if (!row) return fail('ads_not_found');
  const s = row.structure;

  const edits: AdEdits = { campaignName: str(fd, 'name') };
  const ron = parseRon(str(fd, 'budget'));
  if (ron === 'bad' || ron === null) return { ok: false, errors: { budget: 'invalid' } };
  edits.dailyBudgetBani = ron;
  if (s.kind === 'google_search') {
    edits.negatives = lines(fd, 'negatives');
    edits.groups = s.groups.map((_, i) => ({
      name: str(fd, `g${i}.name`),
      keywords: lines(fd, `g${i}.keywords`),
      headlines: lines(fd, `g${i}.headlines`),
      descriptions: lines(fd, `g${i}.descriptions`),
    }));
  } else if (s.kind === 'google_pmax') {
    edits.businessName = str(fd, 'businessName');
    edits.headlines = lines(fd, 'headlines');
    edits.longHeadlines = lines(fd, 'longHeadlines');
    edits.descriptions = lines(fd, 'descriptions');
    edits.searchThemes = lines(fd, 'themes');
  } else {
    const objective = str(fd, 'objective');
    if (objective === 'sales' || objective === 'traffic') edits.objective = objective;
    edits.ageMin = int(fd, 'ageMin');
    edits.ageMax = int(fd, 'ageMax');
    edits.ads = s.ads.map((_, i) => ({
      primaryText: str(fd, `a${i}.primaryText`),
      headline: str(fd, `a${i}.headline`),
      description: str(fd, `a${i}.description`),
    }));
  }
  const r = await saveProposal(id, edits, await liveAdDeps());
  revalidatePath(PAGE);
  revalidatePath(`${PAGE}/${id}`);
  if (r.status === 'ok') return { ok: true };
  return fail(r.status === 'locked' ? 'ads_locked' : 'ads_not_found');
}

/** The approval releases the export; it is the owner's decision (settings area) and audited. Nothing spends yet. */
export async function approveProposalAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const id = str(fd, 'id');
  const r = await approveProposal(id, admin.id, await liveAdDeps());
  revalidatePath(PAGE);
  revalidatePath(`${PAGE}/${id}`);
  if (r.status === 'ok') {
    await writeAudit({
      adminUserId: admin.id,
      action: 'ad_proposal.approve',
      entityType: 'AdProposal',
      entityId: id,
    });
    return { ok: true };
  }
  return fail(
    { has_issues: 'ads_has_issues', locked: 'ads_locked', not_found: 'ads_not_found' }[r.status],
  );
}

export async function rejectProposalAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await rejectProposal(id, await liveAdDeps());
  revalidatePath(PAGE);
  revalidatePath(`${PAGE}/${id}`);
  if (r.status === 'ok') {
    await writeAudit({
      adminUserId: admin.id,
      action: 'ad_proposal.reject',
      entityType: 'AdProposal',
      entityId: id,
    });
    return { ok: true };
  }
  return fail(r.status === 'locked' ? 'ads_locked' : 'ads_not_found');
}
