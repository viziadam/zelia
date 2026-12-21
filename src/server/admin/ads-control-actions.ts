'use server';

import { revalidatePath } from 'next/cache';
import { isOpKind, isAdPlatformId, type OpParams } from '@/domain/growth/ads-control';
import { parseRon } from '@/domain/growth/segments';
import { requireAdmin } from '@/server/admin-guard';
import {
  saveAdsConnection,
  testAdsConnection,
  type TestAdsResult,
} from '@/server/admin/ads-connection';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { startGoogleConnect } from '@/server/connectors/google/connection';
import {
  approveOperation,
  collectPerformance,
  emergencyStop,
  liftStop,
  liveControlDeps,
  proposeOperation,
  rejectOperation,
} from '@/server/growth/ads-control';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const fail = (code: string): SettingsState => ({ ok: false, errors: {}, code });
const PAGE = '/admin/growth/ads/control';

/** Ids and tokens of the ad accounts: the owner's (integrations area); tokens are write-only. */
export async function saveAdsConnectionAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveAdsConnection(admin.id, {
    googleDeveloperToken: str(fd, 'googleDeveloperToken'),
    clearGoogleToken: fd.get('clearGoogleToken') === 'on',
    googleCustomerId: str(fd, 'googleCustomerId'),
    googleLoginCustomerId: str(fd, 'googleLoginCustomerId'),
    metaAccessToken: str(fd, 'metaAccessToken'),
    clearMetaToken: fd.get('clearMetaToken') === 'on',
    metaAdAccountId: str(fd, 'metaAdAccountId'),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath(PAGE);
  return { ok: true };
}

export async function testAdsAction(): Promise<TestAdsResult> {
  await requireAdmin({ area: 'integrations' });
  const r = await testAdsConnection();
  revalidatePath(PAGE);
  return r;
}

/** Sends the owner to Google's consent screen with Google Ads access added. */
export async function connectGoogleAdsAction(): Promise<{ url: string | null }> {
  const admin = await requireAdmin({ area: 'integrations' });
  return { url: await startGoogleConnect(admin.id, { ads: true }) };
}

/** The monthly cap is the owner's (settings area), audited. 0 switches the cap off (and so every raise). */
export async function saveCapAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const raw = str(fd, 'cap').trim();
  const ron = raw === '' ? 0 : parseRon(raw);
  if (ron === 'bad' || ron === null) return { ok: false, errors: { cap: 'invalid' } };
  if (ron > 100_000_000) return { ok: false, errors: { cap: 'out_of_range' } };
  const deps = liveControlDeps();
  const before = await deps.settings.capBani();
  await deps.settings.setCapBani(ron);
  await writeAudit({
    adminUserId: admin.id,
    action: 'ads.cap',
    entityType: 'AdsSettings',
    entityId: 'growth.ads.capBani',
    before: { capBani: before },
    after: { capBani: ron },
  });
  revalidatePath(PAGE);
  return { ok: true };
}

/** One click: pauses every enabled campaign and blocks everything that could raise spend. Owner only, audited. */
export async function emergencyStopAction(): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const r = await emergencyStop(admin.id, liveControlDeps());
  await writeAudit({
    adminUserId: admin.id,
    action: 'ads.emergency_stop',
    entityType: 'AdsSettings',
    entityId: 'growth.ads.stopped',
    after: { paused: r.paused, failed: r.failed },
  });
  revalidatePath(PAGE);
  return r.failed > 0 ? fail('ads_stop_partial') : { ok: true };
}

export async function liftStopAction(): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  await liftStop(liveControlDeps());
  await writeAudit({
    adminUserId: admin.id,
    action: 'ads.stop_lifted',
    entityType: 'AdsSettings',
    entityId: 'growth.ads.stopped',
  });
  revalidatePath(PAGE);
  return { ok: true };
}

const PROBLEMS: Record<string, string> = {
  unsupported: 'ads_op_unsupported',
  bad_keyword: 'ads_op_bad_keyword',
  bad_ad_group: 'ads_op_bad_ad_group',
  already_paused: 'ads_op_already_paused',
  already_enabled: 'ads_op_already_enabled',
  no_budget: 'ads_op_no_budget',
  invalid: 'ads_op_budget_invalid',
  step_too_large: 'ads_op_step_too_large',
  cap_not_set: 'ads_op_cap_not_set',
  cap_reached: 'ads_op_cap_reached',
  cap_exceeded: 'ads_op_cap_exceeded',
  account_unavailable: 'ads_op_account_unavailable',
  stopped: 'ads_op_stopped',
};

/** Anyone in the growth area may propose a change; nothing runs until the owner approves it. */
export async function proposeOperationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const platform = str(fd, 'platform');
  const kind = str(fd, 'kind');
  if (!isAdPlatformId(platform) || !isOpKind(kind)) return fail('ads_op_unsupported');
  const params: OpParams = {};
  if (kind === 'set_budget') {
    const ron = parseRon(str(fd, 'budget'));
    if (ron === null || ron === 'bad') return { ok: false, errors: { budget: 'invalid' } };
    params.dailyBudgetBani = ron;
  }
  if (kind === 'add_keyword' || kind === 'add_negative') {
    const keyword = str(fd, 'keyword');
    params.keyword = keyword
      .replace(/[!@%^()={};~`<>?\\|,"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (kind === 'add_keyword') params.adGroupId = str(fd, 'adGroupId').trim();
  }
  const r = await proposeOperation(
    {
      platform,
      externalCampaignId: str(fd, 'campaignId'),
      kind,
      params,
      note: str(fd, 'note'),
      adminId: admin.id,
    },
    liveControlDeps(),
  );
  revalidatePath(PAGE);
  if (r.status === 'ok') return { ok: true };
  if (r.status === 'problem') return fail(PROBLEMS[r.problem] ?? 'ads_op_unsupported');
  return fail(
    {
      not_connected: 'ads_op_not_connected',
      no_campaign: 'ads_op_no_campaign',
      duplicate: 'ads_op_duplicate',
      bad_kind: 'ads_op_unsupported',
    }[r.status],
  );
}

/** The approval is what lets a change run: the owner's decision (settings area), audited, and it runs right away. */
export async function approveOperationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const id = str(fd, 'id');
  const r = await approveOperation(id, admin.id, liveControlDeps());
  revalidatePath(PAGE);
  if (r.status === 'locked' || r.status === 'not_found') return fail('ads_op_locked');
  await writeAudit({
    adminUserId: admin.id,
    action: 'ads.operation.approve',
    entityType: 'AdOperation',
    entityId: id,
    after: { result: r.status },
  });
  if (r.status === 'applied') return { ok: true };
  return fail('ads_op_failed');
}

export async function rejectOperationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await rejectOperation(id, liveControlDeps());
  revalidatePath(PAGE);
  if (r !== 'ok') return fail('ads_op_locked');
  await writeAudit({
    adminUserId: admin.id,
    action: 'ads.operation.reject',
    entityType: 'AdOperation',
    entityId: id,
  });
  return { ok: true };
}

export async function refreshPerformanceAction(): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const r = await collectPerformance(liveControlDeps());
  revalidatePath(PAGE);
  return r.failed.length ? fail('ads_refresh_partial') : { ok: true };
}
