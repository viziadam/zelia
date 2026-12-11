import {
  PRODUCT_LOCALES,
  PRODUCT_STATUSES,
  STOCK_BEHAVIORS,
  type ProductFormInput,
  type ProductLocale,
} from './product-form';

/** Product CSV: column names, mapping of file headers onto them, and conversion to/from the admin form. */

export type ImportLookups = {
  categoryIdByKey: ReadonlyMap<string, string>;
  categoryKeyById: ReadonlyMap<string, string>;
  supplierIdByCode: ReadonlyMap<string, string>;
  supplierCodeById: ReadonlyMap<string, string>;
};

export type RowError = { field: string; code: string; detail?: string };
type Row = Record<string, string>;

type FieldDef = {
  key: string;
  /** Writes a non-empty cell into the form; returns an error when the value is not acceptable. */
  apply: (form: ProductFormInput, value: string, l: ImportLookups) => RowError | null;
  read: (form: ProductFormInput, l: ImportLookups) => string;
};

const simple = (key: string, prop: keyof ProductFormInput): FieldDef => ({
  key,
  apply: (f, v) => {
    (f[prop] as string) = v;
    return null;
  },
  read: (f) => String(f[prop] ?? ''),
});

const perLocale = (
  prefix: string,
  prop: keyof ProductFormInput['translations']['ro'],
): FieldDef[] =>
  PRODUCT_LOCALES.map((loc: ProductLocale) => ({
    key: `${prefix}_${loc}`,
    apply: (f: ProductFormInput, v: string) => {
      f.translations[loc][prop] = v;
      return null;
    },
    read: (f: ProductFormInput) => f.translations[loc][prop],
  }));

const oneOf = (key: string, prop: 'status' | 'outOfStockBehavior', allowed: readonly string[]) =>
  ({
    key,
    apply: (f, v) => {
      const up = v
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, '_');
      if (!allowed.includes(up)) return { field: key, code: 'invalid' };
      (f[prop] as string) = up;
      return null;
    },
    read: (f) => f[prop],
  }) satisfies FieldDef;

export const IMPORT_FIELDS: readonly FieldDef[] = [
  simple('sku', 'sku'),
  simple('manufacturer_sku', 'manufacturerSku'),
  simple('brand', 'brand'),
  oneOf('status', 'status', PRODUCT_STATUSES),
  simple('variant_group', 'variantGroupCode'),
  {
    key: 'categories',
    apply: (f, v, l) => {
      const ids: string[] = [];
      for (const k of v
        .split('|')
        .map((x) => x.trim())
        .filter(Boolean)) {
        const id = l.categoryIdByKey.get(k);
        if (!id) return { field: 'categories', code: 'unknown_category', detail: k };
        ids.push(id);
      }
      f.categoryIds = ids;
      f.primaryCategoryId = ids[0] ?? '';
      return null;
    },
    read: (f, l) =>
      f.categoryIds
        .map((id) => l.categoryKeyById.get(id))
        .filter(Boolean)
        .join('|'),
  },
  simple('price', 'price'),
  simple('compare_at_price', 'compareAtPrice'),
  simple('margin_percent', 'marginPercentOverride'),
  simple('min_margin_percent', 'minMarginPercentOverride'),
  ...perLocale('name', 'name'),
  ...perLocale('slug', 'slug'),
  ...perLocale('description_short', 'descriptionShort'),
  ...perLocale('description_long', 'descriptionLong'),
  ...perLocale('seo_title', 'seoTitle'),
  ...perLocale('seo_description', 'seoDescription'),
  ...perLocale('gpsr_warnings', 'gpsrWarnings'),
  {
    key: 'supplier',
    apply: (f, v, l) => {
      const id = l.supplierIdByCode.get(v.trim());
      if (!id) return { field: 'supplier', code: 'unknown_supplier', detail: v.trim() };
      f.supplierId = id;
      return null;
    },
    read: (f, l) => l.supplierCodeById.get(f.supplierId) ?? '',
  },
  simple('supplier_sku', 'supplierSku'),
  simple('supplier_product_id', 'supplierProductId'),
  simple('supplier_url', 'supplierUrl'),
  simple('supplier_price_net_huf', 'supplierPriceNetHuf'),
  simple('supplier_price_gross_huf', 'supplierPriceGrossHuf'),
  simple('stock_buffer', 'stockBuffer'),
  oneOf('out_of_stock', 'outOfStockBehavior', STOCK_BEHAVIORS),
  simple('height_cm', 'heightCm'),
  simple('width_cm', 'widthCm'),
  simple('depth_cm', 'depthCm'),
  simple('weight_kg', 'weightKg'),
  simple('volume_l', 'volumeL'),
  simple('gpsr_name', 'gpsrManufacturerName'),
  simple('gpsr_address', 'gpsrManufacturerAddress'),
  simple('gpsr_email', 'gpsrManufacturerEmail'),
  simple('canonical_url', 'seoCanonical'),
  {
    key: 'packaging',
    apply: (f, v) => {
      const rows: { material: string; grams: string }[] = [];
      for (const part of v
        .split('|')
        .map((x) => x.trim())
        .filter(Boolean)) {
        const i = part.lastIndexOf(':');
        const material = i > 0 ? part.slice(0, i).trim() : '';
        const grams = i > 0 ? part.slice(i + 1).trim() : '';
        if (!material || !grams) return { field: 'packaging', code: 'invalid' };
        rows.push({ material, grams });
      }
      f.packaging = rows;
      return null;
    },
    read: (f) => f.packaging.map((p) => `${p.material}:${p.grams}`).join('|'),
  },
];

export type FieldKey = (typeof IMPORT_FIELDS)[number]['key'];
export const IMPORT_FIELD_KEYS: readonly string[] = IMPORT_FIELDS.map((f) => f.key);
const BY_KEY = new Map(IMPORT_FIELDS.map((f) => [f.key, f]));

const normalizeHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Suggested field per column: exact (normalised) match on the field name; each field is used once. */
export function autoMapping(headers: string[]): (string | null)[] {
  const used = new Set<string>();
  return headers.map((h) => {
    const key = normalizeHeader(h);
    if (!BY_KEY.has(key) || used.has(key)) return null;
    used.add(key);
    return key;
  });
}

/**
 * Applies one CSV row (field → text) onto a base form (blank for a new product, the stored product for an update).
 * Empty cells never change the base, so a partial file can update just the price column.
 */
export function rowToForm(
  base: ProductFormInput,
  row: Row,
  lookups: ImportLookups,
): { form: ProductFormInput; errors: RowError[] } {
  const form: ProductFormInput = structuredClone(base);
  const errors: RowError[] = [];
  for (const [key, raw] of Object.entries(row)) {
    const value = raw.trim();
    if (!value) continue;
    const def = BY_KEY.get(key);
    if (!def) continue;
    const err = def.apply(form, value, lookups);
    if (err) errors.push(err);
  }
  return { form, errors };
}

/** Every importable field of a form as text, for export (same column names as the import). */
export function formToRow(form: ProductFormInput, lookups: ImportLookups): Row {
  return Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, f.read(form, lookups)]));
}
