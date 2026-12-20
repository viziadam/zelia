'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import {
  collectGa4Now,
  collectMerchantNow,
  type CollectMerchantResult,
  collectSpeedNow,
  type CollectSpeedResult,
  saveGoogleApiKeyFromAdmin,
  type CollectGa4Result,
  collectSearchNow,
  type CollectNowResult,
  saveGoogleClientFromAdmin,
  saveGoogleSelectionFromAdmin,
  testGoogleConnection,
} from '@/server/admin/google';
import { disconnectGoogle, startGoogleConnect } from '@/server/connectors/google/connection';
import { writeAudit } from '@/server/audit';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

export async function saveGoogleClientAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveGoogleClientFromAdmin(admin.id, {
    clientId: str(fd, 'clientId'),
    clientSecret: str(fd, 'clientSecret'),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

/** The address of Google's consent screen (the mock sends straight back); the page navigates to it. */
export async function connectGoogleAction(): Promise<{ url: string | null }> {
  const admin = await requireAdmin({ area: 'integrations' });
  return { url: await startGoogleConnect(admin.id) };
}

export async function saveGoogleSelectionAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveGoogleSelectionFromAdmin(admin.id, {
    gscSite: str(fd, 'gscSite'),
    ga4Property: str(fd, 'ga4Property'),
    merchantId: str(fd, 'merchantId'),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

export async function testGoogleAction(): Promise<{ ok: boolean; detail: string }> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await testGoogleConnection(admin.id);
  revalidatePath('/admin/integrations');
  return r;
}

export async function disconnectGoogleAction(): Promise<void> {
  const admin = await requireAdmin({ area: 'integrations' });
  await disconnectGoogle();
  await writeAudit({
    adminUserId: admin.id,
    action: 'integration.google.disconnect',
    entityType: 'IntegrationConnection',
  });
  revalidatePath('/admin/integrations');
}

/** "Collect now" for Search Console: the next days of data (the first runs are the 16-month backfill). */
export async function collectSearchNowAction(): Promise<CollectNowResult> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await collectSearchNow(admin.id);
  revalidatePath('/admin/integrations');
  return r;
}

/** "Collect now" for GA4: the last 90 days on the first run, then the newest days. */
export async function collectGa4NowAction(): Promise<CollectGa4Result> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await collectGa4Now(admin.id);
  revalidatePath('/admin/integrations');
  return r;
}

/** The API key is write-only: an empty field keeps the stored one, the checkbox removes it. */
export async function saveGoogleApiKeyAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveGoogleApiKeyFromAdmin(admin.id, {
    apiKey: str(fd, 'apiKey'),
    clear: fd.get('clear') === 'on',
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

/** "Collect now" for the Chrome UX Report or PageSpeed Insights. */
export async function collectSpeedNowAction(kind: 'crux' | 'psi'): Promise<CollectSpeedResult> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await collectSpeedNow(admin.id, kind === 'psi' ? 'psi' : 'crux');
  revalidatePath('/admin/integrations');
  revalidatePath('/admin/seo/speed');
  return r;
}

/** "Collect now" for Merchant Center: the status of every listed product. */
export async function collectMerchantNowAction(): Promise<CollectMerchantResult> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await collectMerchantNow(admin.id);
  revalidatePath('/admin/integrations');
  revalidatePath('/admin/seo/merchant');
  return r;
}
