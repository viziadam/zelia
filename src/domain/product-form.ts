import { slugify } from '@/lib/slug';

/** Admin product form (SPEC 5.2): plain strings in, validated and typed data out. Money is parsed into integer bani. */

export const PRODUCT_LOCALES = ['ro', 'hu', 'en'] as const;
export type ProductLocale = (typeof PRODUCT_LOCALES)[number];
export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export type ProductStatusValue = (typeof PRODUCT_STATUSES)[number];
export const STOCK_BEHAVIORS = ['HIDE', 'SHOW_SOLD_OUT', 'PREORDER'] as const;
export type StockBehaviorValue = (typeof STOCK_BEHAVIORS)[number];
export const MAX_PACKAGING_ROWS = 10;

export type TranslationInput = {
  name: string;
  slug: string;
  descriptionShort: string;
  descriptionLong: string;
  seoTitle: string;
  seoDescription: string;
  gpsrWarnings: string;
};

export type AttributeInput = { optionIds: string[]; text: string; number: string };

export type ProductFormInput = {
  sku: string;
  manufacturerSku: string;
  brand: string;
  status: ProductStatusValue;
  variantGroupCode: string;
  categoryIds: string[];
  primaryCategoryId: string;
  translations: Record<ProductLocale, TranslationInput>;
  price: string;
  compareAtPrice: string;
  marginPercentOverride: string;
  minMarginPercentOverride: string;
  supplierId: string;
  supplierSku: string;
  supplierProductId: string;
  supplierUrl: string;
  supplierPriceNetHuf: string;
  supplierPriceGrossHuf: string;
  stockBuffer: string;
  outOfStockBehavior: StockBehaviorValue;
  heightCm: string;
  widthCm: string;
  depthCm: string;
  weightKg: string;
  volumeL: string;
  gpsrManufacturerName: string;
  gpsrManufacturerAddress: string;
  gpsrManufacturerEmail: string;
  seoCanonical: string;
  packaging: { material: string; grams: string }[];
  /** By attribute id. */
  attributes: Record<string, AttributeInput>;
};

export type ProductFormError = 'required' | 'invalid' | 'too_long';
/** Keys are field names or dotted paths such as "translations.ro.name" and "packaging.1.grams". */
export type ProductFormErrors = Record<string, ProductFormError>;

export type TranslationData = {
  name: string;
  slug: string;
  descriptionShort: string | null;
  descriptionLong: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  gpsrWarnings: string | null;
};

export type ProductData = {
  sku: string;
  manufacturerSku: string | null;
  brand: string;
  status: ProductStatusValue;
  variantGroupCode: string | null;
  categoryIds: string[];
  primaryCategoryId: string | null;
  translations: { ro: TranslationData; hu: TranslationData | null; en: TranslationData | null };
  priceBani: number;
  compareAtPriceBani: number | null;
  marginPercentOverride: number | null;
  minMarginPercentOverride: number | null;
  supplierId: string | null;
  supplierSku: string | null;
  supplierProductId: string | null;
  supplierUrl: string | null;
  supplierPriceNetHuf: number | null;
  supplierPriceGrossHuf: number | null;
  stockBuffer: number;
  outOfStockBehavior: StockBehaviorValue;
  heightCm: number | null;
  widthCm: number | null;
  depthCm: number | null;
  weightKg: number | null;
  volumeL: number | null;
  gpsrManufacturerName: string | null;
  gpsrManufacturerAddress: string | null;
  gpsrManufacturerEmail: string | null;
  seoCanonical: string | null;
  packaging: { material: string; grams: number }[];
  attributes: Record<string, { optionIds: string[]; text: string | null; number: number | null }>;
};

/** A blank form: every text field empty, status DRAFT. */
export function emptyFormInput(): ProductFormInput {
  const t = () => ({
    name: '',
    slug: '',
    descriptionShort: '',
    descriptionLong: '',
    seoTitle: '',
    seoDescription: '',
    gpsrWarnings: '',
  });
  return {
    sku: '',
    manufacturerSku: '',
    brand: '',
    status: 'DRAFT',
    variantGroupCode: '',
    categoryIds: [],
    primaryCategoryId: '',
    translations: { ro: t(), hu: t(), en: t() },
    price: '',
    compareAtPrice: '',
    marginPercentOverride: '',
    minMarginPercentOverride: '',
    supplierId: '',
    supplierSku: '',
    supplierProductId: '',
    supplierUrl: '',
    supplierPriceNetHuf: '',
    supplierPriceGrossHuf: '',
    stockBuffer: '0',
    outOfStockBehavior: 'SHOW_SOLD_OUT',
    heightCm: '',
    widthCm: '',
    depthCm: '',
    weightKg: '',
    volumeL: '',
    gpsrManufacturerName: '',
    gpsrManufacturerAddress: '',
    gpsrManufacturerEmail: '',
    seoCanonical: '',
    packaging: [],
    attributes: {},
  };
}

const MAX_BANI = 100_000_000; // 1 000 000 lei

/** "129,99", "129.99", "1.299,50" → integer bani; null when it is not a valid non-negative amount. */
export function parseBani(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, '');
  if (!s) return null;
  let normalized = s;
  if (s.includes(',') && s.includes('.')) {
    // the last separator is the decimal one
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const group = dec === ',' ? '.' : ',';
    normalized = s.split(group).join('').replace(dec, '.');
  } else if (s.includes(',')) normalized = s.replace(',', '.');
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
}

/** Integer bani → "129,99" for form inputs. */
export function formatBaniInput(bani: number | null): string {
  if (bani == null) return '';
  return `${Math.floor(bani / 100)},${String(bani % 100).padStart(2, '0')}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SKU = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;

export function validateProductForm(input: ProductFormInput): {
  errors: ProductFormErrors;
  data: ProductData | null;
} {
  const errors: ProductFormErrors = {};
  const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const orNull = (v: string) => (v ? v : null);

  const sku = t(input.sku);
  if (!sku) errors.sku = 'required';
  else if (!SKU.test(sku)) errors.sku = 'invalid';
  const brand = t(input.brand);
  if (!brand) errors.brand = 'required';
  else if (brand.length > 80) errors.brand = 'too_long';
  const manufacturerSku = t(input.manufacturerSku);
  if (manufacturerSku.length > 60) errors.manufacturerSku = 'too_long';
  const status = (PRODUCT_STATUSES as readonly string[]).includes(input.status)
    ? input.status
    : 'DRAFT';
  const behavior = (STOCK_BEHAVIORS as readonly string[]).includes(input.outOfStockBehavior)
    ? input.outOfStockBehavior
    : 'SHOW_SOLD_OUT';

  const variantGroupCode = t(input.variantGroupCode);
  if (variantGroupCode && !/^[A-Za-z0-9._-]{1,40}$/.test(variantGroupCode))
    errors.variantGroupCode = 'invalid';

  // Translations: Romanian is the base and required; hu/en exist only when they have a name.
  const translation = (locale: ProductLocale): TranslationData | null => {
    const x = input.translations?.[locale];
    const name = t(x?.name);
    if (!name) {
      if (locale === 'ro') errors['translations.ro.name'] = 'required';
      return null;
    }
    if (name.length > 200) errors[`translations.${locale}.name`] = 'too_long';
    const slug = slugify(t(x?.slug) || name);
    if (!slug) errors[`translations.${locale}.slug`] = 'invalid';
    const long = t(x?.descriptionLong);
    if (long.length > 20_000) errors[`translations.${locale}.descriptionLong`] = 'too_long';
    const short = t(x?.descriptionShort);
    if (short.length > 500) errors[`translations.${locale}.descriptionShort`] = 'too_long';
    return {
      name,
      slug,
      descriptionShort: orNull(short),
      descriptionLong: orNull(long),
      seoTitle: orNull(t(x?.seoTitle).slice(0, 120)),
      seoDescription: orNull(t(x?.seoDescription).slice(0, 320)),
      gpsrWarnings: orNull(t(x?.gpsrWarnings).slice(0, 2000)),
    };
  };
  const ro = translation('ro');
  const hu = translation('hu');
  const en = translation('en');

  // Money
  const priceRaw = t(input.price);
  let priceBani = 0;
  if (!priceRaw) errors.price = 'required';
  else {
    const p = parseBani(priceRaw);
    if (p == null || p <= 0 || p > MAX_BANI) errors.price = 'invalid';
    else priceBani = p;
  }
  let compareAtPriceBani: number | null = null;
  const compareRaw = t(input.compareAtPrice);
  if (compareRaw) {
    const c = parseBani(compareRaw);
    if (c == null || c > MAX_BANI || (priceBani > 0 && c <= priceBani))
      errors.compareAtPrice = 'invalid';
    else compareAtPriceBani = c;
  }

  const int = (field: string, raw: string, min: number, max: number): number | null => {
    const s = t(raw);
    if (!s) return null;
    if (!/^\d{1,9}$/.test(s) || Number(s) < min || Number(s) > max) {
      errors[field] = 'invalid';
      return null;
    }
    return Number(s);
  };
  const dec = (field: string, raw: string): number | null => {
    const s = t(raw).replace(',', '.');
    if (!s) return null;
    if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) {
      errors[field] = 'invalid';
      return null;
    }
    return Number(s);
  };

  const marginPercentOverride = int('marginPercentOverride', input.marginPercentOverride, 0, 99);
  const minMarginPercentOverride = int(
    'minMarginPercentOverride',
    input.minMarginPercentOverride,
    0,
    99,
  );
  const supplierPriceNetHuf = int('supplierPriceNetHuf', input.supplierPriceNetHuf, 0, 100_000_000);
  const supplierPriceGrossHuf = int(
    'supplierPriceGrossHuf',
    input.supplierPriceGrossHuf,
    0,
    100_000_000,
  );
  const stockBufferRaw = t(input.stockBuffer);
  const stockBuffer =
    stockBufferRaw === '' ? 0 : (int('stockBuffer', stockBufferRaw, 0, 100_000) ?? 0);

  const supplierUrl = t(input.supplierUrl);
  if (supplierUrl && !/^https?:\/\/\S+$/i.test(supplierUrl)) errors.supplierUrl = 'invalid';
  const seoCanonical = t(input.seoCanonical);
  if (seoCanonical && !/^https?:\/\/\S+$/i.test(seoCanonical)) errors.seoCanonical = 'invalid';
  const gpsrEmail = t(input.gpsrManufacturerEmail);
  if (gpsrEmail && !EMAIL.test(gpsrEmail)) errors.gpsrManufacturerEmail = 'invalid';

  const heightCm = dec('heightCm', input.heightCm);
  const widthCm = dec('widthCm', input.widthCm);
  const depthCm = dec('depthCm', input.depthCm);
  const weightKg = dec('weightKg', input.weightKg);
  const volumeL = dec('volumeL', input.volumeL);

  // Packaging per piece, for the EPR report
  const packaging: { material: string; grams: number }[] = [];
  const rows = Array.isArray(input.packaging) ? input.packaging : [];
  if (rows.length > MAX_PACKAGING_ROWS) errors.packaging = 'too_long';
  rows.slice(0, MAX_PACKAGING_ROWS).forEach((row, i) => {
    const material = t(row.material);
    const gramsRaw = t(row.grams);
    if (!material && !gramsRaw) return; // an untouched blank row
    if (!material) errors[`packaging.${i}.material`] = 'required';
    else if (material.length > 60) errors[`packaging.${i}.material`] = 'too_long';
    const grams = /^\d{1,6}$/.test(gramsRaw) ? Number(gramsRaw) : 0;
    if (grams < 1) errors[`packaging.${i}.grams`] = 'invalid';
    if (material && grams >= 1) packaging.push({ material, grams });
  });

  const categoryIds = [
    ...new Set((input.categoryIds ?? []).filter((x) => typeof x === 'string' && x)),
  ];
  const primary = t(input.primaryCategoryId);
  const attributes: ProductData['attributes'] = {};
  for (const [id, a] of Object.entries(input.attributes ?? {})) {
    const text = t(a.text);
    const numRaw = t(a.number).replace(',', '.');
    const number =
      numRaw === '' ? null : /^-?\d{1,9}(\.\d{1,3})?$/.test(numRaw) ? Number(numRaw) : NaN;
    if (Number.isNaN(number)) {
      errors[`attributes.${id}`] = 'invalid';
      continue;
    }
    const optionIds = [...new Set((a.optionIds ?? []).filter(Boolean))];
    if (optionIds.length || text || number != null)
      attributes[id] = { optionIds, text: orNull(text), number };
  }

  if (Object.keys(errors).length || !ro) return { errors, data: null };
  return {
    errors,
    data: {
      sku,
      manufacturerSku: orNull(manufacturerSku),
      brand,
      status,
      variantGroupCode: orNull(variantGroupCode),
      categoryIds,
      primaryCategoryId:
        primary && categoryIds.includes(primary) ? primary : (categoryIds[0] ?? null),
      translations: { ro, hu, en },
      priceBani,
      compareAtPriceBani,
      marginPercentOverride,
      minMarginPercentOverride,
      supplierId: orNull(t(input.supplierId)),
      supplierSku: orNull(t(input.supplierSku)),
      supplierProductId: orNull(t(input.supplierProductId)),
      supplierUrl: orNull(supplierUrl),
      supplierPriceNetHuf,
      supplierPriceGrossHuf,
      stockBuffer,
      outOfStockBehavior: behavior,
      heightCm,
      widthCm,
      depthCm,
      weightKg,
      volumeL,
      gpsrManufacturerName: orNull(t(input.gpsrManufacturerName)),
      gpsrManufacturerAddress: orNull(t(input.gpsrManufacturerAddress)),
      gpsrManufacturerEmail: orNull(gpsrEmail),
      seoCanonical: orNull(seoCanonical),
      packaging,
      attributes,
    },
  };
}
