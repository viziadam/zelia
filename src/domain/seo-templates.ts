/**
 * SEO title/description templates (SPEC-GROWTH S5.1): per language and page type, with variables, a
 * per-page override on top, and length guidance. Pure functions; the defaults reproduce what the shop
 * rendered before templates existed, so nothing changes until the owner edits a template.
 */
import { LOCALES, type AppLocale } from '@/i18n/routing';

export const SEO_PAGE_TYPES = ['home', 'category', 'product', 'page', 'guide'] as const;
export type SeoPageType = (typeof SEO_PAGE_TYPES)[number];

/** `{excerpt}` is the page's own short text (product short description, category description, page lead). */
export const SEO_VARIABLES = ['name', 'brand', 'category', 'price', 'store', 'excerpt'] as const;
export type SeoVariable = (typeof SEO_VARIABLES)[number];
export type SeoVars = Partial<Record<SeoVariable, string>>;

export type SeoTemplate = { title: string; description: string };
export type SeoTemplates = Record<AppLocale, Record<SeoPageType, SeoTemplate>>;

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 400;

const std = (storeTitle: string, homeDescription: string) => ({
  home: { title: `{store} – ${storeTitle}`, description: homeDescription },
  category: { title: '{name} | {store}', description: '{excerpt}' },
  product: { title: '{name} | {store}', description: '{excerpt}' },
  page: { title: '{name} | {store}', description: '{excerpt}' },
  guide: { title: '{name} | {store}', description: '{excerpt}' },
});

export const DEFAULT_SEO_TEMPLATES: SeoTemplates = {
  ro: std(
    'genți și articole de călătorie',
    'Genți, trolere și rucsacuri livrate în 2–4 zile lucrătoare în toată România.',
  ),
  hu: std(
    'táskák és utazási kellékek',
    'Táskák, bőröndök és hátizsákok 2–4 munkanapos szállítással egész Romániában.',
  ),
  en: std(
    'bags and travel gear',
    'Bags, suitcases and backpacks delivered in 2–4 working days across Romania.',
  ),
};

/** Used when a rendered description comes out empty (a product without a short text, for example). */
const FALLBACK_DESCRIPTION: Record<AppLocale, Partial<Record<SeoPageType, string>>> = {
  ro: {
    category: '{name} – cumpără online de la {store}. Livrare în toată România.',
    product: '{name} – cumpără online de la {store}. Livrare în toată România.',
  },
  hu: {
    category: '{name} – vásárolj online, {store}. Szállítás egész Romániában.',
    product: '{name} – vásárolj online, {store}. Szállítás egész Romániában.',
  },
  en: {
    category: '{name} – buy online from {store}. Delivery across Romania.',
    product: '{name} – buy online from {store}. Delivery across Romania.',
  },
};

const SEPARATORS = '|–—-,·:';

/** Replaces `{variable}`s; empty values vanish together with the separator that hung off them. */
export function renderTemplate(template: string, vars: SeoVars): string {
  const known = new Set<string>(SEO_VARIABLES);
  const MARK = '\u0000';
  let s = template.replace(/\{(\w+)\}/g, (_, key: string) =>
    known.has(key) && (vars[key as SeoVariable] ?? '').trim() !== ''
      ? (vars[key as SeoVariable] as string).trim()
      : MARK,
  );
  // A removed variable takes the separator before it (or, at the start, after it) along.
  const sep = `[\\s${SEPARATORS.replace(/[-\\\]^]/g, '\\$&')}]*`;
  s = s.replace(new RegExp(`${sep}${MARK}(?:${MARK})*`, 'g'), (_m, offset: number) =>
    offset === 0 ? MARK : '',
  );
  s = s.replace(new RegExp(`^${MARK}${sep}`), '').replace(new RegExp(MARK, 'g'), '');
  return s.replace(/\s{2,}/g, ' ').trim();
}

export type SeoTemplatesResult =
  { ok: true; data: SeoTemplates } | { ok: false; errors: Record<string, string> };

function unknownVariable(s: string): boolean {
  for (const m of s.matchAll(/\{(\w*)\}/g)) {
    if (!(SEO_VARIABLES as readonly string[]).includes(m[1]!)) return true;
  }
  return false;
}

/** Validates a complete set (all languages, all page types); an empty value means "use the default". */
export function validateSeoTemplates(input: unknown): SeoTemplatesResult {
  const errors: Record<string, string> = {};
  const data = structuredClone(DEFAULT_SEO_TEMPLATES);
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  for (const l of LOCALES) {
    const byType = (src[l] ?? {}) as Record<string, Record<string, unknown> | undefined>;
    for (const type of SEO_PAGE_TYPES) {
      for (const [field, max] of [
        ['title', TITLE_MAX],
        ['description', DESCRIPTION_MAX],
      ] as const) {
        const raw = byType[type]?.[field];
        const value = typeof raw === 'string' ? raw.trim() : '';
        const path = `${l}.${type}.${field}`;
        if (value === '') continue;
        if (value.length > max) errors[path] = 'too_long';
        else if (unknownVariable(value)) errors[path] = 'unknown_variable';
        else data[l][type][field] = value;
      }
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}

/** Stored values on top of the defaults; anything malformed silently falls back. */
export function mergeSeoTemplates(stored: unknown): SeoTemplates {
  const out = structuredClone(DEFAULT_SEO_TEMPLATES);
  if (!stored || typeof stored !== 'object') return out;
  for (const l of LOCALES) {
    const byType = (stored as Record<string, unknown>)[l];
    if (!byType || typeof byType !== 'object') continue;
    for (const type of SEO_PAGE_TYPES) {
      const t = (byType as Record<string, unknown>)[type];
      if (!t || typeof t !== 'object') continue;
      for (const field of ['title', 'description'] as const) {
        const v = (t as Record<string, unknown>)[field];
        if (typeof v === 'string' && v.trim() !== '') out[l][type][field] = v.trim();
      }
    }
  }
  return out;
}

/** Only the values that differ from the defaults, so later improvements to the defaults still reach the shop. */
export function compactSeoTemplates(t: SeoTemplates): Record<string, unknown> {
  const out: Record<string, Record<string, Record<string, string>>> = {};
  for (const l of LOCALES) {
    for (const type of SEO_PAGE_TYPES) {
      for (const field of ['title', 'description'] as const) {
        if (t[l][type][field] === DEFAULT_SEO_TEMPLATES[l][type][field]) continue;
        ((out[l] ??= {})[type] ??= {})[field] = t[l][type][field];
      }
    }
  }
  return out;
}

export type SeoLengthKind = 'title' | 'description';
export type SeoLengthStatus = 'empty' | 'short' | 'ok' | 'long';
const RANGE: Record<SeoLengthKind, [number, number]> = { title: [30, 60], description: [120, 160] };

/** Length guidance for a Google result: title about 30–60 characters, description 120–160. */
export function seoLength(
  kind: SeoLengthKind,
  text: string,
): { length: number; min: number; max: number; status: SeoLengthStatus } {
  const [min, max] = RANGE[kind];
  const length = [...text.trim()].length;
  const status: SeoLengthStatus =
    length === 0 ? 'empty' : length < min ? 'short' : length > max ? 'long' : 'ok';
  return { length, min, max, status };
}

export type ResolveSeoInput = {
  type: SeoPageType;
  locale: AppLocale;
  templates: SeoTemplates;
  vars: SeoVars;
  /** The page's own SEO fields; they win over the template. */
  override?: { title?: string | null; description?: string | null };
};

/**
 * The final `<title>` and description. An overridden title keeps the store suffix (the shop's
 * `title.template`), unless it already contains the store name.
 */
export function resolveSeoMeta(input: ResolveSeoInput): { title: string; description?: string } {
  const { type, locale, templates, vars, override } = input;
  const tpl = templates[locale][type];
  const store = (vars.store ?? '').trim();
  const customTitle = override?.title?.trim();
  let title: string;
  if (customTitle) {
    title =
      store && !customTitle.toLowerCase().includes(store.toLowerCase())
        ? `${customTitle} | ${store}`
        : customTitle;
  } else {
    title = renderTemplate(tpl.title, vars);
  }
  const customDescription = override?.description?.trim();
  let description = customDescription || renderTemplate(tpl.description, vars);
  if (!description) {
    const fallback = FALLBACK_DESCRIPTION[locale][type];
    description = fallback ? renderTemplate(fallback, vars) : '';
  }
  return { title, description: description || undefined };
}
