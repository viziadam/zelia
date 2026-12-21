'use server';

import { revalidatePath } from 'next/cache';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { isEmailLocale, parseBucharestLocal, type EmailCopy } from '@/domain/growth/email-campaign';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import {
  approveEmail,
  generateEmailDraft,
  liveEmailDeps,
  refreshEmail,
  saveEmailCopy,
  sendEmailTest,
} from '@/server/growth/email-campaign';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const skusOf = (raw: string): string[] =>
  [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].slice(0, 6);

const page = (campaignId: string) => `/admin/growth/campaigns/${campaignId}/email`;

function target(fd: FormData) {
  const locale = str(fd, 'locale');
  return { campaignId: str(fd, 'campaignId'), locale: isEmailLocale(locale) ? locale : null };
}

const fail = (code: string): SettingsState => ({ ok: false, errors: {}, code });

export async function generateEmailDraftAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const { campaignId, locale } = target(fd);
  if (!locale) return fail('email_no_campaign');
  const r = await generateEmailDraft(
    { campaignId, locale, skus: skusOf(str(fd, 'skus')) },
    await liveEmailDeps(),
  );
  revalidatePath(page(campaignId));
  if (r.status === 'ok') return { ok: true };
  return fail(
    {
      no_campaign: 'email_no_campaign',
      locked: 'email_locked',
      no_products: 'email_no_products',
      not_connected: 'email_ai_not_connected',
      budget: 'email_ai_budget',
      failed: 'email_ai_failed',
    }[r.status],
  );
}

export async function saveEmailCopyAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const { campaignId, locale } = target(fd);
  if (!locale) return fail('email_no_campaign');
  const subjects = [0, 1, 2].map((i) => str(fd, `subject${i}`)).filter((s) => s.trim());
  const index = Math.min(Math.max(0, Number(str(fd, 'subjectIndex')) || 0), 2);
  // The chosen variant keeps its place when empty variants are dropped.
  const chosen = str(fd, `subject${index}`).trim();
  const copy: EmailCopy = {
    subjects,
    subjectIndex: Math.max(
      0,
      subjects.findIndex((s) => s.trim() === chosen),
    ),
    preheader: str(fd, 'preheader'),
    headline: str(fd, 'headline'),
    intro: str(fd, 'intro'),
    cta: str(fd, 'cta'),
  };
  const r = await saveEmailCopy(
    { campaignId, locale, copy, skus: skusOf(str(fd, 'skus')) },
    await liveEmailDeps(),
  );
  revalidatePath(page(campaignId));
  if (r.ok) return { ok: true };
  if (r.code === 'invalid') return { ok: false, errors: r.errors };
  return fail(r.code === 'locked' ? 'email_locked' : 'email_no_campaign');
}

/** The test mail goes to the admin's own address only. */
export async function sendEmailTestAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const { campaignId, locale } = target(fd);
  if (!locale) return fail('email_no_campaign');
  const r = await sendEmailTest({ campaignId, locale, to: [admin.email] }, await liveEmailDeps());
  revalidatePath(page(campaignId));
  if (r.ok) {
    const t = createTranslator(admin.locale, await loadAdminMessages(admin.locale));
    return { ok: true, message: t('email.testSent') };
  }
  return fail(
    {
      no_campaign: 'email_no_campaign',
      no_draft: 'email_no_draft',
      invalid: 'email_invalid',
      no_transport: 'email_no_transport',
    }[r.code],
  );
}

/**
 * The approval. It spends the shop's sender reputation and reaches customers, so it is the owner's decision
 * (settings area), audited with who, when and how many recipients.
 */
export async function approveEmailAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const { campaignId, locale } = target(fd);
  if (!locale) return fail('email_no_campaign');
  const at = parseBucharestLocal(str(fd, 'at'));
  if (!at) return { ok: false, errors: { at: 'invalid' } };
  const r = await approveEmail(
    { campaignId, locale, at, adminId: admin.id },
    await liveEmailDeps(),
  );
  revalidatePath(page(campaignId));
  if (r.ok) {
    await writeAudit({
      adminUserId: admin.id,
      action: 'email_campaign.approve',
      entityType: 'Campaign',
      entityId: campaignId,
      after: { locale, scheduledAt: at.toISOString(), recipients: r.recipients },
    });
    return { ok: true };
  }
  if (r.code === 'too_soon' || r.code === 'too_far') return { ok: false, errors: { at: r.code } };
  return fail(`email_${r.code}`);
}

export async function refreshEmailAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const { campaignId, locale } = target(fd);
  if (!locale) return fail('email_no_campaign');
  const deps = await liveEmailDeps();
  const row = await deps.store.get(campaignId, locale);
  const r = row ? await refreshEmail(row, deps) : null;
  revalidatePath(page(campaignId));
  return r ? { ok: true } : fail('email_refresh_failed');
}
