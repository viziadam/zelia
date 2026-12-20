'use server';

import { pingPage } from '@/server/seo/indexnow';
import { revalidatePath } from 'next/cache';
import { isEmailTemplateKind, type MessageApp } from '@/domain/content';
import { isLocale, LOCALES, type AppLocale } from '@/i18n/routing';
import { requireAdmin } from '@/server/admin-guard';
import { savePage, saveMessages } from '@/server/admin/content';
import { renderEmailPreview, type EmailPreview } from '@/server/admin/email-preview';
import type { SettingsState } from '@/server/admin/settings-actions';

const area = { area: 'content' } as const;

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v.replace(/\r\n/g, '\n') : '';
};

export async function savePageAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const id = text(fd, 'id');
  const input = Object.fromEntries(
    LOCALES.map((l) => [
      l,
      {
        title: text(fd, `${l}.title`),
        body: text(fd, `${l}.body`),
        seoTitle: text(fd, `${l}.seoTitle`),
        seoDescription: text(fd, `${l}.seoDescription`),
      },
    ]),
  ) as Record<AppLocale, { title: string; body: string; seoTitle: string; seoDescription: string }>;
  const r = await savePage(admin.id, id, fd.get('published') === 'on', input);
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/content/pages');
  revalidatePath('/', 'layout');
  void pingPage(id);
  return { ok: true };
}

/** Form fields are named `m:<locale>:<key>`; the app (`shop` | `email`) is a hidden field. */
export async function saveMessagesAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const app = text(fd, 'app');
  if (app !== 'shop' && app !== 'email') return { ok: false, errors: { _: 'unknown' } };
  const entries: { locale: AppLocale; key: string; value: string }[] = [];
  for (const [name, value] of fd.entries()) {
    if (!name.startsWith('m:') || typeof value !== 'string') continue;
    const [, locale, ...rest] = name.split(':');
    if (!isLocale(locale ?? '')) continue;
    entries.push({
      locale: locale as AppLocale,
      key: rest.join(':'),
      value: value.replace(/\r\n/g, '\n'),
    });
  }
  const r = await saveMessages(admin.id, app as MessageApp, entries);
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/content', 'layout');
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Renders an e-mail with sample data and the (unsaved) texts of the form, for the editor's preview. */
export async function previewEmailAction(
  kind: string,
  locale: string,
  draft: Record<string, string>,
): Promise<EmailPreview | null> {
  await requireAdmin(area);
  if (!isEmailTemplateKind(kind) || !isLocale(locale)) return null;
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(draft).slice(0, 200)) {
    if (typeof v === 'string') clean[k] = v.slice(0, 2000);
  }
  return renderEmailPreview(kind, locale, clean);
}
