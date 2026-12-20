'use server';

import { pingProduct } from '@/server/seo/indexnow';
import { redirect } from 'next/navigation';
import { isRounding } from '@/domain/margin';
import { validateProductForm, type ProductFormErrors } from '@/domain/product-form';
import {
  bulkUpdateProducts,
  removeProductImage,
  reorderProductImages,
  saveProduct,
  setImageAlt,
} from '@/server/admin/products';
import {
  MAX_IMPORT_BYTES,
  previewCsv,
  runImport,
  type ImportReport,
} from '@/server/admin/product-import';
import { parseProductFormData } from '@/server/admin/product-form-data';
import { requireAdmin } from '@/server/admin-guard';

export type SaveProductState =
  | { ok: true }
  | {
      ok: false;
      errors: ProductFormErrors;
      failure?: 'sku_taken' | 'slug_taken' | 'not_found' | 'bad_reference';
      slugLocale?: string;
    };

/** Creates (productId empty) or updates a product. A new product redirects to its edit page. */
export async function saveProductAction(
  productId: string | null,
  formData: FormData,
): Promise<SaveProductState> {
  const admin = await requireAdmin({ area: 'products' });
  const { errors, data } = validateProductForm(parseProductFormData(formData));
  if (!data) return { ok: false, errors };
  const result = await saveProduct(admin.id, productId, data);
  if (!result.ok) {
    return {
      ok: false,
      errors: {},
      failure: result.code,
      slugLocale: result.code === 'slug_taken' ? result.locale : undefined,
    };
  }
  void pingProduct(result.id);
  if (!productId) redirect(`/admin/products/${result.id}?created=1`);
  return { ok: true };
}

export async function removeImageAction(imageId: string): Promise<boolean> {
  const admin = await requireAdmin({ area: 'products' });
  return removeProductImage(admin.id, imageId);
}

export async function reorderImagesAction(
  productId: string,
  orderedIds: string[],
): Promise<boolean> {
  const admin = await requireAdmin({ area: 'products' });
  return reorderProductImages(admin.id, productId, orderedIds);
}

export async function setImageAltAction(imageId: string, alt: string): Promise<boolean> {
  await requireAdmin({ area: 'products' });
  return setImageAlt(imageId, alt);
}

export type BulkState = { ok: boolean; changed?: number } | null;

export async function bulkAction(_prev: BulkState, formData: FormData): Promise<BulkState> {
  const admin = await requireAdmin({ area: 'products' });
  const ids = formData.getAll('ids').filter((v): v is string => typeof v === 'string');
  const type = String(formData.get('action') ?? '');
  let result;
  if (type === 'status') {
    const status = String(formData.get('status') ?? '');
    if (status !== 'DRAFT' && status !== 'ACTIVE' && status !== 'ARCHIVED') return { ok: false };
    result = await bulkUpdateProducts(admin.id, ids, { type: 'status', status });
  } else if (type === 'price_percent') {
    const rounding = String(formData.get('rounding') ?? '99');
    const percent = Number(String(formData.get('percent') ?? '').replace(',', '.'));
    if (!isRounding(rounding)) return { ok: false };
    result = await bulkUpdateProducts(admin.id, ids, { type: 'price_percent', percent, rounding });
  } else if (type === 'add_category') {
    result = await bulkUpdateProducts(admin.id, ids, {
      type: 'add_category',
      categoryId: String(formData.get('categoryId') ?? ''),
    });
  } else return { ok: false };
  return result.ok ? { ok: true, changed: result.changed } : { ok: false };
}

// ───────────── CSV import ─────────────

export type PreviewState =
  | {
      ok: true;
      headers: string[];
      mapping: (string | null)[];
      sample: string[][];
      rowCount: number;
    }
  | { ok: false; code: string };

async function fileText(formData: FormData): Promise<string | null> {
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX_IMPORT_BYTES) return null;
  return file.text();
}

export async function previewImportAction(formData: FormData): Promise<PreviewState> {
  await requireAdmin({ area: 'products' });
  const text = await fileText(formData);
  if (text == null) {
    const file = formData.get('file');
    return {
      ok: false,
      code: file instanceof File && file.size > MAX_IMPORT_BYTES ? 'too_large' : 'empty',
    };
  }
  return previewCsv(text);
}

export async function runImportAction(formData: FormData): Promise<ImportReport> {
  const admin = await requireAdmin({ area: 'products' });
  const text = await fileText(formData);
  if (text == null) return { ok: false, code: 'empty' };
  let mapping: (string | null)[] = [];
  try {
    const parsed: unknown = JSON.parse(String(formData.get('mapping') ?? '[]'));
    if (Array.isArray(parsed)) mapping = parsed.map((v) => (typeof v === 'string' && v ? v : null));
  } catch {
    /* an unreadable mapping is treated as "nothing mapped" and fails with no_sku_column */
  }
  return runImport(admin.id, text, mapping, formData.get('dryRun') === '1');
}
