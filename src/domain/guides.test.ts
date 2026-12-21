import { describe, expect, it } from 'vitest';
import { emptyGuideForm, parseSkuList, validateGuideForm } from './guides';

const base = () => {
  const f = emptyGuideForm();
  f.translations.ro.title = 'Cum alegi un troler de cabină';
  f.translations.ro.body = '<p>Text</p>';
  return f;
};

describe('parseSkuList', () => {
  it('splits on lines, commas and spaces, trims, drops empties and repeats', () => {
    expect(parseSkuList(' A-1, B2\n\nA-1  c3 ')).toEqual(['A-1', 'B2', 'c3']);
    expect(parseSkuList('')).toEqual([]);
  });
});

describe('validateGuideForm', () => {
  it('needs at least one language with a title', () => {
    const r = validateGuideForm(emptyGuideForm());
    expect(r.data).toBeNull();
    expect(r.errors).toMatchObject({ 'ro.title': 'required' });
  });
  it('builds the slug from the title and drops languages without a title', () => {
    const r = validateGuideForm(base());
    expect(r.errors).toEqual({});
    expect(r.data?.translations.ro).toMatchObject({
      title: 'Cum alegi un troler de cabină',
      slug: 'cum-alegi-un-troler-de-cabina',
      excerpt: null,
    });
    expect(r.data?.translations.hu).toBeNull();
    expect(r.data?.translations.en).toBeNull();
  });
  it('keeps an explicit slug (slugified) and requires a body for a titled language', () => {
    const f = base();
    f.translations.ro.slug = 'Alege Troler!';
    f.translations.hu.title = 'Hogyan válassz';
    const r = validateGuideForm(f);
    expect(r.errors).toMatchObject({ 'hu.body': 'required' });
    f.translations.hu.body = '<p>x</p>';
    const ok = validateGuideForm(f);
    expect(ok.data?.translations.ro?.slug).toBe('alege-troler');
    expect(ok.data?.translations.hu?.slug).toBe('hogyan-valassz');
  });
  it('limits lengths and checks the cover image address', () => {
    const f = base();
    f.translations.ro.title = 'x'.repeat(201);
    f.translations.ro.excerpt = 'x'.repeat(401);
    f.translations.ro.seoTitle = 'x'.repeat(121);
    f.author = 'x'.repeat(121);
    f.coverImageUrl = 'javascript:alert(1)';
    expect(validateGuideForm(f).errors).toMatchObject({
      'ro.title': 'too_long',
      'ro.excerpt': 'too_long',
      'ro.seoTitle': 'too_long',
      author: 'too_long',
      coverImageUrl: 'invalid',
    });
    const g = base();
    g.coverImageUrl = '/uploads/guides/a.webp';
    expect(validateGuideForm(g).data?.coverImageUrl).toBe('/uploads/guides/a.webp');
    g.coverImageUrl = 'https://cdn.example.com/a.jpg';
    expect(validateGuideForm(g).data?.coverImageUrl).toBe('https://cdn.example.com/a.jpg');
  });
  it('carries flags, SKU list and de-duplicated related categories', () => {
    const f = base();
    f.published = true;
    f.author = ' Ana ';
    f.relatedSkus = 'A1\nB2';
    f.relatedCategoryIds = ['c1', 'c1', ''];
    const r = validateGuideForm(f);
    expect(r.data).toMatchObject({
      published: true,
      author: 'Ana',
      relatedSkus: ['A1', 'B2'],
      relatedCategoryIds: ['c1'],
    });
  });
});
