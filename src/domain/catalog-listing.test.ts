import { describe, expect, it } from 'vitest';
import {
  buildListing,
  pageSlice,
  pagerItems,
  sortCandidates,
  type ListingCandidate,
} from './catalog-listing';

const c = (id: string, over: Partial<ListingCandidate> = {}): ListingCandidate => ({
  id,
  groupId: null,
  priceBani: 10000,
  publishedAt: 1_000,
  name: id,
  available: 5,
  rating: null,
  ...over,
});

describe('buildListing', () => {
  const variants = [
    c('lina-negru', { groupId: 'LINA', priceBani: 21999, name: 'Lina negru' }),
    c('lina-maro', { groupId: 'LINA', priceBani: 19999, name: 'Lina maro' }),
    c('lina-bej', { groupId: 'LINA', priceBani: 15999, name: 'Lina bej', available: 0 }),
    c('solo', { priceBani: 30000, name: 'Solo' }),
  ];

  it('shows one card per variant group plus ungrouped products', () => {
    expect(buildListing(variants, 'recommended')).toHaveLength(2);
  });

  it('prefers an available, cheapest variant as the representative for price-asc', () => {
    const list = buildListing(variants, 'price-asc');
    expect(list.map((x) => x.id)).toEqual(['lina-maro', 'solo']);
  });

  it('uses the most expensive available variant for price-desc', () => {
    const list = buildListing(variants, 'price-desc');
    expect(list.map((x) => x.id)).toEqual(['solo', 'lina-negru']);
  });

  it('falls back to a sold-out variant when every variant is sold out', () => {
    const sold = [
      c('a', { groupId: 'G', available: 0, priceBani: 200 }),
      c('b', { groupId: 'G', available: 0, priceBani: 100 }),
    ];
    expect(buildListing(sold, 'recommended').map((x) => x.id)).toEqual(['b']);
  });
});

describe('sortCandidates', () => {
  const list = [
    c('b', { priceBani: 300, publishedAt: 1, rating: 4.5, name: 'Beta' }),
    c('a', { priceBani: 100, publishedAt: 3, rating: null, name: 'Alfa' }),
    c('c', { priceBani: 200, publishedAt: 2, rating: 5, name: 'Ștrand' }),
    c('d', { priceBani: 200, publishedAt: 9, available: 0, rating: 1, name: 'Delta' }),
  ];
  const ids = (s: Parameters<typeof sortCandidates>[1]) => sortCandidates(list, s).map((x) => x.id);

  it('recommended: available first, then newest', () =>
    expect(ids('recommended')).toEqual(['a', 'c', 'b', 'd']));
  it('newest', () => expect(ids('newest')).toEqual(['d', 'a', 'c', 'b']));
  it('price ascending, ties by recommendation', () =>
    expect(ids('price-asc')).toEqual(['a', 'c', 'd', 'b']));
  it('price descending', () => expect(ids('price-desc')).toEqual(['b', 'c', 'd', 'a']));
  it('name A–Z with Romanian collation', () => expect(ids('name')).toEqual(['a', 'b', 'd', 'c']));
  it('rating, unrated last', () => expect(ids('rating')).toEqual(['c', 'b', 'd', 'a']));
  it('does not mutate the input', () => {
    const copy = [...list];
    sortCandidates(list, 'name');
    expect(list).toEqual(copy);
  });
});

describe('pageSlice', () => {
  it('computes offset and page count', () => {
    expect(pageSlice(50, 2, 24)).toEqual({ page: 2, pageCount: 3, offset: 24, limit: 24 });
  });
  it('clamps out-of-range pages and handles empty lists', () => {
    expect(pageSlice(50, 9, 24).page).toBe(3);
    expect(pageSlice(0, 1, 24)).toEqual({ page: 1, pageCount: 1, offset: 0, limit: 24 });
    expect(pageSlice(10, 0, 24).page).toBe(1);
  });
});

describe('pagerItems', () => {
  it('shows everything for a few pages', () => expect(pagerItems(1, 3)).toEqual([1, 2, 3]));
  it('collapses long ranges with ellipses', () => {
    expect(pagerItems(1, 8)).toEqual([1, 2, null, 8]);
    expect(pagerItems(5, 9)).toEqual([1, null, 4, 5, 6, null, 9]);
    expect(pagerItems(8, 8)).toEqual([1, null, 7, 8]);
  });
});
