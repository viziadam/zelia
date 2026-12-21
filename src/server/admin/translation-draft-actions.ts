'use server';

import { revalidatePath } from 'next/cache';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { missingProductTranslations } from '@/server/ai/translation-requests';
import {
  approveDraft,
  liveTranslatorDeps,
  recordDraftFeedback,
  rejectDraft,
  requestProductTranslations,
} from '@/server/ai/translation-drafts';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

/** Most products one click may send: a "now" run is sync (slow, full price), a batch run is one half-price job. */
const LIMIT_NOW = 10;
const LIMIT_BATCH = 200;

/** Operators may ask for translations (it costs little and publishes nothing); only the owner approves them. */
export async function requestTranslationsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'content' });
  const t = createTranslator(admin.locale, await loadAdminMessages(admin.locale));
  const now = str(fd, 'mode') === 'now';
  const requests = await missingProductTranslations(now ? LIMIT_NOW : LIMIT_BATCH);
  const r = await requestProductTranslations(requests, { now });
  if (r.stopped === 'not_connected') return { ok: false, errors: {}, code: 'tr_not_connected' };
  if (r.created === 0 && r.stopped) return { ok: false, errors: {}, code: 'tr_budget' };
  await writeAudit({
    adminUserId: admin.id,
    action: 'translation.request',
    entityType: 'TranslationDraft',
    after: { mode: now ? 'now' : 'batch', created: r.created, stopped: r.stopped },
  });
  revalidatePath('/admin/translations');
  revalidatePath('/admin/translations/drafts');
  return { ok: true, message: t('translations.ai.requested', { count: r.created }) };
}

/** Approving publishes text in a shop language: the owner decides (area `settings`). */
export async function approveTranslationDraftAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const deps = await liveTranslatorDeps();
  const id = str(fd, 'id');
  const draft = await deps.store.get(id);
  const edit = {
    name: str(fd, 'name'),
    descriptionShort: str(fd, 'descriptionShort'),
    descriptionLong: str(fd, 'descriptionLong'),
  };
  const r = await approveDraft(id, edit, admin.id, deps);
  if (!r.ok) return { ok: false, errors: {}, code: `tr_${r.code}` };
  if (draft) await recordDraftFeedback(draft, edit);
  await writeAudit({
    adminUserId: admin.id,
    action: 'translation.approve',
    entityType: 'TranslationDraft',
    entityId: id,
    after: { productId: draft?.entityId, locale: draft?.locale },
  });
  revalidatePath('/', 'layout');
  return { ok: true, message: '' };
}

export async function rejectTranslationDraftAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const id = str(fd, 'id');
  const r = await rejectDraft(id, admin.id, await liveTranslatorDeps());
  if (!r.ok) return { ok: false, errors: {}, code: `tr_${r.code}` };
  await writeAudit({
    adminUserId: admin.id,
    action: 'translation.reject',
    entityType: 'TranslationDraft',
    entityId: id,
  });
  revalidatePath('/admin/translations/drafts');
  return { ok: true, message: '' };
}
