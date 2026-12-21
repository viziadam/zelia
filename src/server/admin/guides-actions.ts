'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { GUIDE_LOCALES, emptyGuideForm, validateGuideForm } from '@/domain/guides';
import { requireAdmin } from '@/server/admin-guard';
import { deleteGuide, saveGuide } from '@/server/admin/guides';
import { saveAirlinePages } from '@/server/admin/settings';
import type { SettingsState } from '@/server/admin/settings-actions';
import { pingGuide } from '@/server/seo/indexnow';

const area = { area: 'growth' } as const;

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v.replace(/\r\n/g, '\n') : '';
};

/** Form fields: `published`, `author`, `coverImageUrl`, `relatedSkus`, `relatedCategoryIds` (repeated), `<locale>.<field>`. */
export async function saveGuideAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const id = text(fd, 'id') || null;
  const form = emptyGuideForm();
  form.published = fd.get('published') === 'on';
  form.author = text(fd, 'author');
  form.coverImageUrl = text(fd, 'coverImageUrl');
  form.relatedSkus = text(fd, 'relatedSkus');
  form.relatedCategoryIds = fd
    .getAll('relatedCategoryIds')
    .filter((v): v is string => typeof v === 'string');
  for (const l of GUIDE_LOCALES) {
    for (const field of Object.keys(form.translations[l]) as (keyof typeof form.translations.ro)[])
      form.translations[l][field] = text(fd, `${l}.${field}`);
  }
  const { errors, data } = validateGuideForm(form);
  if (!data) return { ok: false, errors };
  const r = await saveGuide(admin.id, id, data);
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/guides');
  revalidatePath('/', 'layout');
  void pingGuide(r.id);
  if (!id) redirect(`/admin/guides/${r.id}?created=1`);
  return { ok: true };
}

export async function deleteGuideAction(id: string): Promise<void> {
  const admin = await requireAdmin(area);
  await deleteGuide(admin.id, String(id));
  revalidatePath('/admin/guides');
  revalidatePath('/', 'layout');
  redirect('/admin/guides');
}

/** The airline pages switch on the guides list (a plain form post). */
export async function setAirlinePagesAction(fd: FormData): Promise<void> {
  const admin = await requireAdmin(area);
  await saveAirlinePages(admin.id, fd.get('enabled') === 'on');
  revalidatePath('/admin/guides');
  revalidatePath('/', 'layout');
}
