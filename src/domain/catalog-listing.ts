import type { Sort } from './catalog-query';

/**
 * Listing rules (SPEC 4.3): variants of one group share a single card, the list is sorted by the
 * chosen order, and pages are a fixed size. Pure functions; the database only supplies candidates.
 */

export type ListingCandidate = {
  id: string;
  /** Variant group; products without a group stand alone. */
  groupId: string | null;
  priceBani: number;
  /** Epoch ms of publication (falls back to creation). */
  publishedAt: number;
  name: string;
  /** Sellable quantity (stock minus buffer). */
  available: number;
  /** Average approved rating, null when there are no reviews. */
  rating: number | null;
};

const byName = (a: ListingCandidate, b: ListingCandidate) =>
  a.name.localeCompare(b.name, 'ro') || a.id.localeCompare(b.id);

const inStock = (c: ListingCandidate) => (c.available > 0 ? 1 : 0);

/** Order used when the sort leaves a tie, and for "Recomandate": available first, then newest. */
function recommended(a: ListingCandidate, b: ListingCandidate): number {
  return inStock(b) - inStock(a) || b.publishedAt - a.publishedAt || byName(a, b);
}

/** Which variant represents its group under a given sort. */
function representativeOrder(sort: Sort): (a: ListingCandidate, b: ListingCandidate) => number {
  switch (sort) {
    case 'price-asc':
      return (a, b) => inStock(b) - inStock(a) || a.priceBani - b.priceBani || byName(a, b);
    case 'price-desc':
      return (a, b) => inStock(b) - inStock(a) || b.priceBani - a.priceBani || byName(a, b);
    case 'newest':
      return (a, b) => b.publishedAt - a.publishedAt || recommended(a, b);
    default:
      return (a, b) => inStock(b) - inStock(a) || a.priceBani - b.priceBani || byName(a, b);
  }
}

export function sortCandidates(list: ListingCandidate[], sort: Sort): ListingCandidate[] {
  const cmp: (a: ListingCandidate, b: ListingCandidate) => number = {
    recommended,
    newest: (a: ListingCandidate, b: ListingCandidate) =>
      b.publishedAt - a.publishedAt || recommended(a, b),
    'price-asc': (a: ListingCandidate, b: ListingCandidate) =>
      a.priceBani - b.priceBani || recommended(a, b),
    'price-desc': (a: ListingCandidate, b: ListingCandidate) =>
      b.priceBani - a.priceBani || recommended(a, b),
    name: byName,
    rating: (a: ListingCandidate, b: ListingCandidate) =>
      (b.rating ?? -1) - (a.rating ?? -1) || recommended(a, b),
  }[sort];
  return [...list].sort(cmp);
}

/** One representative per variant group, then sorted. `total` of the result is the number of cards. */
export function buildListing(candidates: ListingCandidate[], sort: Sort): ListingCandidate[] {
  const groups = new Map<string, ListingCandidate[]>();
  const singles: ListingCandidate[] = [];
  for (const c of candidates) {
    if (!c.groupId) singles.push(c);
    else groups.set(c.groupId, [...(groups.get(c.groupId) ?? []), c]);
  }
  const order = representativeOrder(sort);
  const reps = [...groups.values()].map((variants) => [...variants].sort(order)[0]!);
  return sortCandidates([...singles, ...reps], sort);
}

export type PageSlice = { page: number; pageCount: number; offset: number; limit: number };

/** Clamps the requested page into range (an out-of-range page shows the last one). */
export function pageSlice(total: number, page: number, pageSize: number): PageSlice {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount);
  return { page: p, pageCount, offset: (p - 1) * pageSize, limit: pageSize };
}

/** Page numbers for the pager: first, last, the current ±1 and ellipses as null. */
export function pagerItems(page: number, pageCount: number): (number | null)[] {
  const want = new Set(
    [1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount),
  );
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev > 1) out.push(null);
    out.push(n);
  });
  return out;
}
