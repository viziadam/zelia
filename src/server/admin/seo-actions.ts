'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { parseAuditSettings, resolveAuditBase } from '@/domain/seo-audit';
import { saveAuditSettings } from '@/server/admin/settings';
import { runAudit } from '@/server/seo/audit-run';
import { getStoreInfo } from '@/server/store-settings';
import { requireAdmin } from '@/server/admin-guard';
import { dismissNotFound, redirectNotFound } from '@/server/admin/seo-404';
import type { SettingsState } from '@/server/admin/settings-actions';

const area = { area: 'growth' } as const;

/** One-click 301 from a logged 404 (S5.3); the redirect manager's own validation applies. */
export async function redirectNotFoundAction(id: string, to: string): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const r = await redirectNotFound(admin.id, String(id), String(to));
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/seo/404');
  return { ok: true };
}

export async function dismissNotFoundAction(id: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin(area);
  const ok = await dismissNotFound(admin.id, String(id));
  revalidatePath('/admin/seo/404');
  return { ok };
}

export type RunAuditState = { ok: true } | { ok: false; code: 'already_running' | 'failed' };

/** Starts an audit now; the crawler fetches the shop from the host the admin is using (see `resolveAuditBase`). */
export async function runAuditAction(): Promise<RunAuditState> {
  await requireAdmin(area);
  const h = await headers();
  const baseUrl = resolveAuditBase({
    explicit: process.env.AUDIT_BASE_URL?.trim() || null,
    requestHost: h.get('x-forwarded-host') ?? h.get('host'),
    requestProto: h.get('x-forwarded-proto'),
    siteUrl: (await getStoreInfo()).siteUrl,
  });
  const r = await runAudit({ baseUrl, trigger: 'manual' });
  revalidatePath('/admin/seo/audit');
  return r.ok ? { ok: true } : { ok: false, code: r.code };
}

export async function saveAuditSettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const r = parseAuditSettings({ enabled: fd.get('enabled'), maxPages: fd.get('maxPages') });
  if (!r.ok) return { ok: false, errors: r.errors };
  await saveAuditSettings(admin.id, { enabled: r.enabled, maxPages: r.maxPages });
  revalidatePath('/admin/seo/audit');
  return { ok: true };
}
