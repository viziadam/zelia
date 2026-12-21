import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEO_TEMPLATES,
  mergeSeoTemplates,
  renderTemplate,
  resolveSeoMeta,
  seoLength,
  compactSeoTemplates,
  validateSeoTemplates,
} from './seo-templates';

describe('renderTemplate', () => {
  it('replaces the known variables', () => {
    expect(renderTemplate('{name} | {store}', { name: 'Troler', store: 'Zellia' })).toBe(
      'Troler | Zellia',
    );
  });

  it('drops an empty variable together with its dangling separator', () => {
    expect(renderTemplate('{name} – {category} | {store}', { name: 'Troler', store: 'Z' })).toBe(
      'Troler | Z',
    );
    expect(renderTemplate('{category} - {name}', { name: 'Troler' })).toBe('Troler');
    expect(renderTemplate('{name} | {brand}', { name: 'Troler' })).toBe('Troler');
  });

  it('collapses whitespace and trims', () => {
    expect(renderTemplate('  {name}   {brand} ', { name: 'A', brand: 'B' })).toBe('A B');
  });

  it('leaves unknown placeholders out instead of printing them', () => {
    expect(renderTemplate('{name} {nope}', { name: 'A' })).toBe('A');
  });
});

describe('validateSeoTemplates', () => {
  it('accepts a complete valid set', () => {
    expect(validateSeoTemplates(DEFAULT_SEO_TEMPLATES).ok).toBe(true);
  });

  it('rejects unknown variables and over-long values with a field path', () => {
    const bad = structuredClone(DEFAULT_SEO_TEMPLATES);
    bad.hu.product.title = '{name} {colour}';
    bad.en.home.description = 'x'.repeat(401);
    const r = validateSeoTemplates(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors['hu.product.title']).toBe('unknown_variable');
      expect(r.errors['en.home.description']).toBe('too_long');
    }
  });

  it('treats an empty title as "use the default"', () => {
    const t = structuredClone(DEFAULT_SEO_TEMPLATES);
    t.ro.category.title = '   ';
    const r = validateSeoTemplates(t);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.ro.category.title).toBe(DEFAULT_SEO_TEMPLATES.ro.category.title);
  });
});

describe('mergeSeoTemplates', () => {
  it('falls back to the defaults for anything missing or malformed', () => {
    const merged = mergeSeoTemplates({ hu: { product: { title: '{name} – {store}' } }, ro: 5 });
    expect(merged.hu.product.title).toBe('{name} – {store}');
    expect(merged.hu.product.description).toBe(DEFAULT_SEO_TEMPLATES.hu.product.description);
    expect(merged.ro).toEqual(DEFAULT_SEO_TEMPLATES.ro);
    expect(mergeSeoTemplates(null)).toEqual(DEFAULT_SEO_TEMPLATES);
  });
});

describe('seoLength', () => {
  it('classifies title and description lengths', () => {
    expect(seoLength('title', '').status).toBe('empty');
    expect(seoLength('title', 'Rövid').status).toBe('short');
    expect(seoLength('title', 'x'.repeat(45)).status).toBe('ok');
    expect(seoLength('title', 'x'.repeat(61)).status).toBe('long');
    expect(seoLength('description', 'x'.repeat(119)).status).toBe('short');
    expect(seoLength('description', 'x'.repeat(140)).status).toBe('ok');
    expect(seoLength('description', 'x'.repeat(161)).status).toBe('long');
  });
});

describe('resolveSeoMeta', () => {
  const vars = {
    name: 'Troler de cabină',
    brand: 'Roncato',
    category: 'Trolere',
    store: 'Zellia',
    excerpt: 'Ușor și rezistent.',
  };

  it('uses the default templates, which reproduce the live behaviour', () => {
    const r = resolveSeoMeta({
      type: 'product',
      locale: 'ro',
      templates: DEFAULT_SEO_TEMPLATES,
      vars,
    });
    expect(r.title).toBe('Troler de cabină | Zellia');
    expect(r.description).toBe('Ușor și rezistent.');
  });

  it('prefers the per-page override and keeps the store suffix on an overridden title', () => {
    const r = resolveSeoMeta({
      type: 'product',
      locale: 'ro',
      templates: DEFAULT_SEO_TEMPLATES,
      vars,
      override: { title: 'Troler 55 cm', description: 'Text propriu.' },
    });
    expect(r.title).toBe('Troler 55 cm | Zellia');
    expect(r.description).toBe('Text propriu.');
  });

  it('does not add the suffix twice when the override already carries the store name', () => {
    const r = resolveSeoMeta({
      type: 'product',
      locale: 'ro',
      templates: DEFAULT_SEO_TEMPLATES,
      vars,
      override: { title: 'Troler | Zellia' },
    });
    expect(r.title).toBe('Troler | Zellia');
  });

  it('falls back to the fallback description when there is no excerpt', () => {
    const r = resolveSeoMeta({
      type: 'product',
      locale: 'hu',
      templates: DEFAULT_SEO_TEMPLATES,
      vars: { ...vars, excerpt: '' },
    });
    expect(r.description).toContain('Troler de cabină');
    expect(r.description).toContain('Zellia');
  });

  it('renders an owner-edited template with price and category', () => {
    const templates = mergeSeoTemplates({
      en: {
        product: {
          title: '{name} – {category} | {store}',
          description: '{name} for {price}. {excerpt}',
        },
      },
    });
    const r = resolveSeoMeta({
      type: 'product',
      locale: 'en',
      templates,
      vars: { ...vars, price: '299,00 lei' },
    });
    expect(r.title).toBe('Troler de cabină – Trolere | Zellia');
    expect(r.description).toBe('Troler de cabină for 299,00 lei. Ușor și rezistent.');
  });

  it('returns no description for a page type without any fallback', () => {
    const r = resolveSeoMeta({
      type: 'page',
      locale: 'ro',
      templates: DEFAULT_SEO_TEMPLATES,
      vars: { name: 'Despre noi', store: 'Zellia', excerpt: '' },
    });
    expect(r.description).toBeUndefined();
  });

  it('keeps Romanian comma-below diacritics in every default', () => {
    const all = JSON.stringify(DEFAULT_SEO_TEMPLATES.ro);
    expect(all).not.toMatch(/[şţŞŢ]/);
  });
});

describe('compactSeoTemplates', () => {
  it('keeps only what differs from the defaults and round-trips through merge', () => {
    const t = structuredClone(DEFAULT_SEO_TEMPLATES);
    expect(compactSeoTemplates(t)).toEqual({});
    t.hu.product.title = '{name} – {store}';
    const compact = compactSeoTemplates(t);
    expect(compact).toEqual({ hu: { product: { title: '{name} – {store}' } } });
    expect(mergeSeoTemplates(compact)).toEqual(t);
  });
});
