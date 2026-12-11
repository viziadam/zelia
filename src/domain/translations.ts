/**
 * Translation completeness (SPEC 3.3 / 5.10): which translatable records lack a Hungarian or English
 * version. Romanian is the base language; a record without Romanian is flagged too.
 */
export const LOCALES = ['ro', 'hu', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export type TranslationTypeKey =
  | 'products'
  | 'categories'
  | 'attributes'
  | 'attributeOptions'
  | 'pages'
  | 'emailTemplates'
  | 'homepageBlocks'
  | 'banners'
  | 'announcements'
  | 'topbar'
  | 'shipping'
  | 'payment'
  | 'coupons'
  | 'promotions';

export type TranslationType = {
  key: TranslationTypeKey;
  /** Fields that must all be filled in for a translation to count as complete. */
  required: readonly string[];
  /** Optional group: at least one of these must be filled in as well. */
  anyOf?: readonly string[];
};

export const TRANSLATION_TYPES: readonly TranslationType[] = [
  { key: 'products', required: ['name'], anyOf: ['descriptionShort', 'descriptionLong'] },
  { key: 'categories', required: ['name'] },
  { key: 'attributes', required: ['name'] },
  { key: 'attributeOptions', required: ['name'] },
  { key: 'pages', required: ['title', 'body'] },
  { key: 'emailTemplates', required: ['subject', 'bodyHtml'] },
  { key: 'homepageBlocks', required: ['content'] },
  { key: 'banners', required: ['title'] },
  { key: 'announcements', required: ['text'] },
  { key: 'topbar', required: ['text'] },
  { key: 'shipping', required: ['name'] },
  { key: 'payment', required: ['name'] },
  { key: 'coupons', required: ['description'] },
  { key: 'promotions', required: ['name'] },
];

export type TranslationFields = Record<string, unknown>;

function filled(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

export function isComplete(
  fields: TranslationFields | undefined,
  required: readonly string[],
  anyOf?: readonly string[],
): boolean {
  if (!fields) return false;
  if (!required.every((f) => filled(fields[f]))) return false;
  return anyOf ? anyOf.some((f) => filled(fields[f])) : true;
}

/** Locales (Romanian first) for which the record has no complete translation. */
export function missingLocales(
  byLocale: Partial<Record<Locale, TranslationFields>>,
  required: readonly string[],
  anyOf?: readonly string[],
): Locale[] {
  return LOCALES.filter((l) => !isComplete(byLocale[l], required, anyOf));
}

export type TranslationItem = {
  id: string;
  label: string;
  missing: Locale[];
  /** Admin editor for the record, when one exists. */
  href: string | null;
};

export type TranslationSummary = {
  total: number;
  incomplete: number;
  byLocale: Record<Locale, number>;
};

export function summarize(items: readonly TranslationItem[]): TranslationSummary {
  const byLocale: Record<Locale, number> = { ro: 0, hu: 0, en: 0 };
  let incomplete = 0;
  for (const it of items) {
    if (it.missing.length > 0) incomplete += 1;
    for (const l of it.missing) byLocale[l] += 1;
  }
  return { total: items.length, incomplete, byLocale };
}
