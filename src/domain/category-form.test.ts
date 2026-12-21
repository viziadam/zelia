import { describe, expect, it } from 'vitest';
import {
  MAX_CATEGORY_DEPTH,
  canMove,
  emptyCategoryForm,
  reorderSiblings,
  validateCategoryForm,
} from './category-form';

const base = () => {
  const f = emptyCategoryForm();
  f.key = 'laptop-bags';
  f.translations.ro.name = 'Genți laptop';
  return f;
};

describe('validateCategoryForm', () => {
  it('requires a key and a Romanian name; hu/en without a name are dropped', () => {
    const empty = validateCategoryForm(emptyCategoryForm());
    expect(empty.data).toBeNull();
    expect(empty.errors).toMatchObject({ key: 'required', 'translations.ro.name': 'required' });

    const f = base();
    f.translations.hu.slug = 'ignored-without-name';
    const r = validateCategoryForm(f);
    expect(r.errors).toEqual({});
    expect(r.data?.translations.ro).toMatchObject({ name: 'Genți laptop', slug: 'genti-laptop' });
    expect(r.data?.translations.hu).toBeNull();
    expect(r.data?.translations.en).toBeNull();
  });
  it('checks key format, slug, lengths and de-duplicates attribute ids', () => {
    const f = base();
    f.key = 'Bad Key!';
    f.translations.ro.slug = '!!!';
    f.translations.ro.seoTitle = 'x'.repeat(200);
    expect(validateCategoryForm(f).errors).toMatchObject({
      key: 'invalid',
      'translations.ro.slug': 'invalid',
    });
    const g = base();
    g.attributeIds = ['a', 'a', 'b', ''];
    g.parentId = 'p1';
    const r = validateCategoryForm(g);
    expect(r.data?.attributeIds).toEqual(['a', 'b']);
    expect(r.data?.parentId).toBe('p1');
    expect(r.data?.translations.ro.seoTitle).toBeNull();
  });
});

describe('canMove', () => {
  const nodes = [
    { id: 'a', parentId: null },
    { id: 'b', parentId: 'a' },
    { id: 'c', parentId: 'b' },
    { id: 'd', parentId: null },
  ];
  it('allows moving to the root or a sibling subtree', () => {
    expect(canMove(nodes, 'c', null)).toBe('ok');
    expect(canMove(nodes, 'd', 'a')).toBe('ok');
  });
  it('refuses cycles, itself and unknown nodes', () => {
    expect(canMove(nodes, 'a', 'c')).toBe('cycle');
    expect(canMove(nodes, 'a', 'a')).toBe('cycle');
    expect(canMove(nodes, 'x', null)).toBe('not_found');
    expect(canMove(nodes, 'd', 'x')).toBe('not_found');
  });
  it(`refuses a result deeper than ${MAX_CATEGORY_DEPTH} levels, counting the moved subtree`, () => {
    expect(canMove(nodes, 'd', 'c')).toBe('too_deep'); // a > b > c > d is 4 levels
    expect(canMove(nodes, 'a', 'd')).toBe('too_deep'); // d > a > b > c is 4 levels
  });
});

describe('reorderSiblings', () => {
  it('moves an id to an index, also when it was not among the siblings yet', () => {
    expect(reorderSiblings(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
    expect(reorderSiblings(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
    expect(reorderSiblings(['a', 'b'], 'z', 1)).toEqual(['a', 'z', 'b']);
  });
  it('clamps the index', () => {
    expect(reorderSiblings(['a', 'b'], 'a', 99)).toEqual(['b', 'a']);
    expect(reorderSiblings(['a', 'b'], 'b', -5)).toEqual(['b', 'a']);
  });
});

describe('category content fields (S5.4)', () => {
  it('cleans popular searches, keeps the bottom text and de-duplicates related ids', () => {
    const f = base();
    f.translations.ro.categoryBottomText = '  Long SEO text.  ';
    f.translations.ro.popularSearches = ' troler cabină \n\ntroler cabină\nrucsac ';
    f.relatedCategoryIds = ['a', 'b', 'a', ''];
    const r = validateCategoryForm(f);
    expect(r.errors).toEqual({});
    expect(r.data?.translations.ro).toMatchObject({
      categoryBottomText: 'Long SEO text.',
      popularSearches: ['troler cabină', 'rucsac'],
    });
    expect(r.data?.relatedCategoryIds).toEqual(['a', 'b']);
  });
  it('stores empty content as null / an empty list and limits the bottom text', () => {
    const r = validateCategoryForm(base());
    expect(r.data?.translations.ro).toMatchObject({
      categoryBottomText: null,
      popularSearches: [],
    });
    const f = base();
    f.translations.ro.categoryBottomText = 'x'.repeat(20001);
    expect(validateCategoryForm(f).errors).toMatchObject({
      'translations.ro.categoryBottomText': 'too_long',
    });
  });
});
