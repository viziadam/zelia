'use server';

import { pingCategory } from '@/server/seo/indexnow';
import { redirect } from 'next/navigation';
import { validateAttributeForm, type AttributeFormErrors } from '@/domain/attribute-form';
import { validateCategoryForm, type CategoryFormErrors } from '@/domain/category-form';
import {
  deleteAttribute,
  moveAttribute,
  saveAttribute,
  type AttributeFailure,
} from '@/server/admin/attributes';
import {
  deleteCategory,
  moveCategory,
  removeCategoryImage,
  saveCategory,
  type CategoryFailure,
} from '@/server/admin/categories';
import { parseAttributeFormData, parseCategoryFormData } from '@/server/admin/taxonomy-form-data';
import { requireAdmin } from '@/server/admin-guard';

export type SaveCategoryState =
  | { ok: true }
  | {
      ok: false;
      errors: CategoryFormErrors;
      failure?: CategoryFailure['code'];
      slugLocale?: string;
    };

export async function saveCategoryAction(
  id: string | null,
  formData: FormData,
): Promise<SaveCategoryState> {
  const admin = await requireAdmin({ area: 'categories' });
  const { errors, data } = validateCategoryForm(parseCategoryFormData(formData));
  if (!data) return { ok: false, errors };
  const r = await saveCategory(admin.id, id, data);
  if (!r.ok) {
    return {
      ok: false,
      errors: {},
      failure: r.code,
      slugLocale: r.code === 'slug_taken' ? r.locale : undefined,
    };
  }
  void pingCategory(r.id);
  if (!id) redirect(`/admin/categories/${r.id}?created=1`);
  return { ok: true };
}

export async function moveCategoryAction(
  id: string,
  parentId: string | null,
  index: number,
): Promise<{ ok: true } | { ok: false; code: string; locale?: string }> {
  const admin = await requireAdmin({ area: 'categories' });
  const r = await moveCategory(admin.id, id, parentId, Math.trunc(index));
  return r.ok ? r : { ok: false, code: r.code, locale: 'locale' in r ? r.locale : undefined };
}

export async function deleteCategoryAction(id: string) {
  const admin = await requireAdmin({ area: 'categories' });
  return deleteCategory(admin.id, id);
}

export async function removeCategoryImageAction(id: string): Promise<boolean> {
  const admin = await requireAdmin({ area: 'categories' });
  return removeCategoryImage(admin.id, id);
}

export type SaveAttributeState =
  { ok: true } | { ok: false; errors: AttributeFormErrors; failure?: AttributeFailure['code'] };

export async function saveAttributeAction(
  id: string | null,
  formData: FormData,
): Promise<SaveAttributeState> {
  const admin = await requireAdmin({ area: 'attributes' });
  const { errors, data } = validateAttributeForm(parseAttributeFormData(formData));
  if (!data) return { ok: false, errors };
  const r = await saveAttribute(admin.id, id, data);
  if (!r.ok) return { ok: false, errors: {}, failure: r.code };
  if (!id) redirect(`/admin/attributes/${r.id}?created=1`);
  return { ok: true };
}

export async function moveAttributeAction(id: string, direction: -1 | 1): Promise<boolean> {
  const admin = await requireAdmin({ area: 'attributes' });
  return moveAttribute(admin.id, id, direction === -1 ? -1 : 1);
}

export async function deleteAttributeAction(id: string) {
  const admin = await requireAdmin({ area: 'attributes' });
  return deleteAttribute(admin.id, id);
}
