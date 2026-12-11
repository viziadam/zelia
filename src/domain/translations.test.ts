import { describe, expect, it } from 'vitest';
import {
  TRANSLATION_TYPES,
  isComplete,
  missingLocales,
  summarize,
  type TranslationItem,
} from './translations';

const fields = ['name', 'slug'] as const;

describe('isComplete', () => {
  it('needs every required field to be non-blank', () => {
    expect(isComplete({ name: 'Bag', slug: 'bag' }, fields)).toBe(true);
    expect(isComplete({ name: 'Bag', slug: '  ' }, fields)).toBe(false);
    expect(isComplete({ name: 'Bag' }, fields)).toBe(false);
    expect(isComplete(undefined, fields)).toBe(false);
  });
  it('treats a non-empty JSON object as content', () => {
    expect(isComplete({ content: { title: 'x' } }, ['content'])).toBe(true);
    expect(isComplete({ content: {} }, ['content'])).toBe(false);
  });
});

describe('missingLocales', () => {
  it('lists the locales without a complete translation, Romanian first', () => {
    expect(missingLocales({ ro: { name: 'a', slug: 'a' } }, fields)).toEqual(['hu', 'en']);
    expect(
      missingLocales(
        { ro: { name: 'a', slug: 'a' }, hu: { name: 'b', slug: 'b' }, en: { name: '', slug: 'c' } },
        fields,
      ),
    ).toEqual(['en']);
    expect(missingLocales({}, fields)).toEqual(['ro', 'hu', 'en']);
    expect(
      missingLocales(
        {
          ro: { name: 'a', slug: 'a' },
          hu: { name: 'b', slug: 'b' },
          en: { name: 'c', slug: 'c' },
        },
        fields,
      ),
    ).toEqual([]);
  });
});

describe('summarize', () => {
  const item = (id: string, missing: ('ro' | 'hu' | 'en')[]): TranslationItem => ({
    id,
    label: id,
    missing,
    href: null,
  });
  it('counts incomplete items and missing locales', () => {
    const s = summarize([item('a', []), item('b', ['hu']), item('c', ['hu', 'en'])]);
    expect(s).toEqual({ total: 3, incomplete: 2, byLocale: { ro: 0, hu: 2, en: 1 } });
  });
  it('is zero for an empty list', () => {
    expect(summarize([])).toEqual({ total: 0, incomplete: 0, byLocale: { ro: 0, hu: 0, en: 0 } });
  });
});

describe('TRANSLATION_TYPES', () => {
  it('has unique keys and at least one required field each', () => {
    const keys = TRANSLATION_TYPES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of TRANSLATION_TYPES) expect(t.required.length).toBeGreaterThan(0);
  });
  it('follows the sitemap rule for products: a name and a short or long description', () => {
    const p = TRANSLATION_TYPES.find((t) => t.key === 'products')!;
    expect(p.required).toEqual(['name']);
    expect(p.anyOf).toEqual(['descriptionShort', 'descriptionLong']);
    expect(isComplete({ name: 'A', descriptionLong: 'x' }, p.required, p.anyOf)).toBe(true);
    expect(isComplete({ name: 'A', descriptionShort: ' ' }, p.required, p.anyOf)).toBe(false);
  });
});
