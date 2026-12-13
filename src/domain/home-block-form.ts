/**
 * Admin form for homepage blocks (SPEC 5.7). Each block type has a small field schema; the admin
 * renders the form from it and the same schema validates the input and builds the stored data:
 * translatable texts go to the per-language `content`, everything else to `config`.
 */
import { parseLinkSpec, type HomeBlockType } from './home-blocks';
import { localInputToUtc } from './promotion-form';

export const LOCALES3 = ['ro', 'hu', 'en'] as const;
export type Loc = (typeof LOCALES3)[number];
export type L3Text = Record<Loc, string>;
export const emptyL3 = (): L3Text => ({ ro: '', hu: '', en: '' });

export const USP_ICONS = ['truck', 'return', 'wallet', 'shield'] as const;
export const MAX_USP_ITEMS = 6;

export type FieldDef =
  | { key: string; kind: 'l3'; max: number; required?: boolean; multiline?: boolean }
  | { key: string; kind: 'link' }
  | { key: string; kind: 'int'; min: number; max: number }
  | { key: string; kind: 'datetime' }
  | { key: string; kind: 'categories' }
  | { key: string; kind: 'items' };

export const BLOCK_FIELDS: Record<HomeBlockType, FieldDef[]> = {
  hero: [
    { key: 'secondaryCta', kind: 'l3', max: 40 },
    { key: 'secondaryLinkTo', kind: 'link' },
  ],
  category_tiles: [{ key: 'categoryKeys', kind: 'categories' }],
  new_products: [
    { key: 'title', kind: 'l3', max: 60, required: true },
    { key: 'viewAll', kind: 'l3', max: 40 },
    { key: 'count', kind: 'int', min: 1, max: 12 },
    { key: 'linkTo', kind: 'link' },
  ],
  promotions: [
    { key: 'title', kind: 'l3', max: 60, required: true },
    { key: 'viewAll', kind: 'l3', max: 40 },
    { key: 'count', kind: 'int', min: 1, max: 12 },
    { key: 'linkTo', kind: 'link' },
    { key: 'countdownEndsAt', kind: 'datetime' },
  ],
  travel_guide: [
    { key: 'eyebrow', kind: 'l3', max: 40 },
    { key: 'title', kind: 'l3', max: 100, required: true },
    { key: 'text', kind: 'l3', max: 240, multiline: true },
    { key: 'cta', kind: 'l3', max: 40, required: true },
    { key: 'linkTo', kind: 'link' },
    { key: 'airlines', kind: 'int', min: 1, max: 8 },
  ],
  usp: [{ key: 'items', kind: 'items' }],
  newsletter: [
    { key: 'title', kind: 'l3', max: 60, required: true },
    { key: 'text', kind: 'l3', max: 200, multiline: true },
  ],
};

export type UspItemInput = { icon: string; title: L3Text; text: L3Text };

export type BlockFormInput = {
  enabled: boolean;
  /** `datetime-local` values in the shop's time zone; empty = no limit. */
  startsAt: string;
  endsAt: string;
  /** Translatable fields by key. */
  l3: Record<string, L3Text>;
  /** Link specs, numbers and dates as typed. */
  config: Record<string, string>;
  categories: string[];
  items: UspItemInput[];
};

export type BlockData = {
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  config: Record<string, unknown>;
  content: Record<Loc, Record<string, unknown>>;
};

/** Error codes by field path: "startsAt", "l3.title.ro", "config.count", "items.0.title.ro", "categories". */
export type BlockErrors = Record<string, string>;

export const emptyBlockForm = (type: HomeBlockType): BlockFormInput => ({
  enabled: true,
  startsAt: '',
  endsAt: '',
  l3: Object.fromEntries(
    BLOCK_FIELDS[type].filter((f) => f.kind === 'l3').map((f) => [f.key, emptyL3()]),
  ),
  config: {},
  categories: [],
  items: type === 'usp' ? [{ icon: 'truck', title: emptyL3(), text: emptyL3() }] : [],
});

export function validateBlockForm(
  type: HomeBlockType,
  input: BlockFormInput,
  timeZone: string,
): { errors: BlockErrors; data: BlockData | null } {
  const errors: BlockErrors = {};
  const content: Record<Loc, Record<string, unknown>> = { ro: {}, hu: {}, en: {} };
  const config: Record<string, unknown> = {};

  const startsAt = input.startsAt.trim() ? localInputToUtc(input.startsAt, timeZone) : null;
  const endsAt = input.endsAt.trim() ? localInputToUtc(input.endsAt, timeZone) : null;
  if (input.startsAt.trim() && !startsAt) errors.startsAt = 'invalid';
  if (input.endsAt.trim() && !endsAt) errors.endsAt = 'invalid';
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime())
    errors.endsAt = 'end_before_start';

  for (const f of BLOCK_FIELDS[type]) {
    if (f.kind === 'l3') {
      const v = input.l3[f.key] ?? emptyL3();
      for (const l of LOCALES3) {
        const text = (v[l] ?? '').trim();
        if (text.length > f.max) errors[`l3.${f.key}.${l}`] = 'too_long';
        else if (text) content[l][f.key] = text;
        else if (l === 'ro' && f.required) errors[`l3.${f.key}.ro`] = 'required';
      }
    } else if (f.kind === 'link') {
      const raw = (input.config[f.key] ?? '').trim();
      if (raw && !parseLinkSpec(raw)) errors[`config.${f.key}`] = 'invalid';
      else if (raw) config[f.key] = raw;
    } else if (f.kind === 'int') {
      const raw = (input.config[f.key] ?? '').trim();
      if (raw) {
        if (!/^\d{1,3}$/.test(raw)) errors[`config.${f.key}`] = 'invalid';
        else {
          const n = Number(raw);
          if (n < f.min || n > f.max) errors[`config.${f.key}`] = 'out_of_range';
          else config[f.key] = n;
        }
      }
    } else if (f.kind === 'datetime') {
      const raw = (input.config[f.key] ?? '').trim();
      if (raw) {
        const d = localInputToUtc(raw, timeZone);
        if (!d) errors[`config.${f.key}`] = 'invalid';
        else config[f.key] = d.toISOString();
      }
    } else if (f.kind === 'categories') {
      const keys = [...new Set(input.categories.filter(Boolean))];
      if (keys.length === 0) errors.categories = 'required';
      else if (keys.length > 8) errors.categories = 'too_long';
      else config.categoryKeys = keys;
    } else if (f.kind === 'items') {
      const items = input.items.slice(0, MAX_USP_ITEMS);
      const perLocale: Record<Loc, Record<string, string>[]> = { ro: [], hu: [], en: [] };
      items.forEach((it, i) => {
        const icon = (USP_ICONS as readonly string[]).includes(it.icon) ? it.icon : 'shield';
        const roTitle = (it.title.ro ?? '').trim();
        const anyText = LOCALES3.some(
          (l) => (it.title[l] ?? '').trim() || (it.text[l] ?? '').trim(),
        );
        if (!anyText) return; // a blank row is dropped
        if (!roTitle) errors[`items.${i}.title.ro`] = 'required';
        for (const l of LOCALES3) {
          const title = (it.title[l] ?? '').trim();
          const text = (it.text[l] ?? '').trim();
          if (title.length > 60) errors[`items.${i}.title.${l}`] = 'too_long';
          if (text.length > 80) errors[`items.${i}.text.${l}`] = 'too_long';
          // Hungarian and English fall back to the Romanian row by position when left empty.
          perLocale[l].push({ icon, title, text });
        }
      });
      if (perLocale.ro.length === 0) errors.items = 'required';
      for (const l of LOCALES3) content[l].items = perLocale[l];
    }
  }
  if (Object.keys(errors).length > 0) return { errors, data: null };
  return { errors, data: { enabled: input.enabled, startsAt, endsAt, config, content } };
}

/**
 * Per-field fallback to Romanian: a Hungarian or English block shows its own text where there is
 * one and the Romanian text everywhere else (the stored translation only holds what was filled in).
 */
export function mergeContent(
  ro: Record<string, unknown>,
  own: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...ro };
  for (const [k, v] of Object.entries(own)) {
    if (k === 'items' && Array.isArray(v) && Array.isArray(ro.items)) {
      // USP rows are matched by position: an empty translated title or text falls back to Romanian.
      out.items = (ro.items as Record<string, unknown>[]).map((roItem, i) => {
        const mine = (v[i] ?? {}) as Record<string, unknown>;
        return {
          icon: roItem.icon,
          title: mine.title || roItem.title,
          text: mine.text || roItem.text,
        };
      });
    } else if (v !== '' && v != null) out[k] = v;
  }
  return out;
}

/** Moves the item with `id` one step up or down in a list ordered by position; returns the new order of ids. */
export function moveInOrder(ids: readonly string[], id: string, dir: 'up' | 'down'): string[] {
  const i = ids.indexOf(id);
  if (i < 0) return [...ids];
  const j = dir === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= ids.length) return [...ids];
  const out = [...ids];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
