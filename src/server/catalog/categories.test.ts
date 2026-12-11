import { describe, expect, it } from 'vitest';
import { buildCategoryViews, descendantIds, resolveCategoryPath } from './categories';

const tr = (locale: 'ro' | 'hu' | 'en', name: string, slug: string) => ({
  locale,
  name,
  slug,
  description: null,
  seoTitle: null,
  seoDescription: null,
});

const rows = [
  {
    id: '1',
    key: 'bags',
    parentId: null,
    position: 0,
    showInMenu: true,
    translations: [
      tr('ro', 'Genți', 'genti'),
      tr('hu', 'Táskák', 'taskak'),
      tr('en', 'Bags', 'bags'),
    ],
  },
  {
    id: '2',
    key: 'shoulder',
    parentId: '1',
    position: 1,
    showInMenu: true,
    translations: [
      tr('ro', 'Genți de umăr', 'genti-de-umar'),
      tr('hu', 'Válltáskák', 'valltaskak'),
    ],
  },
  {
    id: '3',
    key: 'handbags',
    parentId: '1',
    position: 0,
    showInMenu: true,
    translations: [tr('ro', 'Genți de mână', 'genti-de-mana')],
  },
];

describe('buildCategoryViews', () => {
  it('orders children by position and builds slug paths', () => {
    const [bags] = buildCategoryViews(rows, 'ro');
    expect(bags!.children.map((c) => c.key)).toEqual(['handbags', 'shoulder']);
    expect(bags!.children[1]!.path).toEqual(['genti', 'genti-de-umar']);
  });

  it('falls back to Romanian when a translation is missing', () => {
    const [bags] = buildCategoryViews(rows, 'en');
    const handbags = bags!.children.find((c) => c.key === 'handbags')!;
    expect(handbags.name).toBe('Genți de mână');
    expect(handbags.path).toEqual(['bags', 'genti-de-mana']);
    expect(handbags.paths.hu).toEqual(['taskak', 'genti-de-mana']);
  });
});

describe('resolveCategoryPath', () => {
  const tree = buildCategoryViews(rows, 'hu');
  it('resolves nested slugs of the request locale', () => {
    const r = resolveCategoryPath(tree, ['taskak', 'valltaskak']);
    expect(r?.category.key).toBe('shoulder');
    expect(r?.trail.map((c) => c.key)).toEqual(['bags', 'shoulder']);
  });
  it('does not resolve a slug of another locale or a wrong parent', () => {
    expect(resolveCategoryPath(tree, ['genti'])).toBeNull();
    expect(resolveCategoryPath(tree, ['valltaskak'])).toBeNull();
    expect(resolveCategoryPath(tree, [])).toBeNull();
  });
});

describe('descendantIds', () => {
  it('includes the category and all descendants', () => {
    const [bags] = buildCategoryViews(rows, 'ro');
    expect(descendantIds(bags!).sort()).toEqual(['1', '2', '3']);
  });
});
