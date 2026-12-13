import { PRODUCT_LOCALES, type ProductFormInput } from '@/domain/product-form';
import { emptyProductForm } from '@/server/admin/products';

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};

/**
 * Reads the admin product form. Field names: plain scalars, `tr.<locale>.<field>`, `categoryIds` (repeated),
 * `packaging.<n>.material|grams`, `attr.<attributeId>.opt` (repeated) / `.text` / `.number`.
 * Everything stays a string here; validation lives in the domain.
 */
export function parseProductFormData(fd: FormData): ProductFormInput {
  const form = emptyProductForm();
  const scalars = [
    'sku',
    'manufacturerSku',
    'brand',
    'variantGroupCode',
    'primaryCategoryId',
    'price',
    'compareAtPrice',
    'marginPercentOverride',
    'minMarginPercentOverride',
    'supplierId',
    'supplierSku',
    'supplierProductId',
    'supplierUrl',
    'supplierPriceNetHuf',
    'supplierPriceGrossHuf',
    'stockBuffer',
    'heightCm',
    'widthCm',
    'depthCm',
    'weightKg',
    'volumeL',
    'gpsrManufacturerName',
    'gpsrManufacturerAddress',
    'gpsrManufacturerEmail',
    'seoCanonical',
  ] as const;
  for (const key of scalars) form[key] = str(fd, key);
  form.status = str(fd, 'status') as ProductFormInput['status'];
  form.outOfStockBehavior = str(fd, 'outOfStockBehavior') as ProductFormInput['outOfStockBehavior'];
  form.categoryIds = fd.getAll('categoryIds').filter((v): v is string => typeof v === 'string');
  for (const locale of PRODUCT_LOCALES) {
    for (const field of Object.keys(
      form.translations[locale],
    ) as (keyof typeof form.translations.ro)[]) {
      form.translations[locale][field] = str(fd, `tr.${locale}.${field}`);
    }
  }
  const rows = new Map<number, { material: string; grams: string }>();
  for (const key of fd.keys()) {
    const m = /^packaging\.(\d{1,3})\.(material|grams)$/.exec(key);
    if (!m) continue;
    const i = Number(m[1]);
    const row = rows.get(i) ?? { material: '', grams: '' };
    row[m[2] as 'material' | 'grams'] = str(fd, key);
    rows.set(i, row);
  }
  form.packaging = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  // A Map, never a plain object keyed by user input (prototype pollution).
  const attributes = new Map<string, ProductFormInput['attributes'][string]>();
  for (const key of new Set(fd.keys())) {
    const m = /^attr\.([A-Za-z0-9]{1,40})\.(opt|text|number)$/.exec(key);
    if (!m) continue;
    const id = m[1]!;
    const a = attributes.get(id) ?? { optionIds: [], text: '', number: '' };
    attributes.set(id, a);
    if (m[2] === 'opt')
      a.optionIds = fd.getAll(key).filter((v): v is string => typeof v === 'string');
    else if (m[2] === 'text') a.text = str(fd, key);
    else a.number = str(fd, key);
  }
  form.attributes = Object.fromEntries(attributes);
  return form;
}
