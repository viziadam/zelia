/**
 * Category-page query state and its URL form (SPEC 4.3). The URL is the single source of truth, so a
 * filtered/sorted/paged list is shareable and crawlable. Parameter names are Romanian in every locale.
 */

export const SORTS = [
  'recommended',
  'newest',
  'price-asc',
  'price-desc',
  'name',
  'rating',
] as const;
export type Sort = (typeof SORTS)[number];
export const DEFAULT_SORT: Sort = 'recommended';

export const SORT_URL_VALUE: Record<Sort, string> = {
  recommended: 'recomandate',
  newest: 'noi',
  'price-asc': 'pret-crescator',
  'price-desc': 'pret-descrescator',
  name: 'nume',
  rating: 'evaluate',
};

export const PAGE_SIZE = 24;
export const MAX_PAGE = 500;

export const PARAM = {
  sort: 'sortare',
  page: 'pagina',
  priceMin: 'pret-min',
  priceMax: 'pret-max',
  inStock: 'stoc',
  brand: 'marca',
  cabin: 'cabina',
} as const;

/** URL parameter used for an attribute filter (the attribute key, except where the Romanian word is nicer). */
export const ATTRIBUTE_PARAM: Record<string, string> = { color: 'culoare' };
export const attributeParam = (attributeKey: string): string =>
  ATTRIBUTE_PARAM[attributeKey] ?? attributeKey;

export type CatalogQuery = {
  sort: Sort;
  page: number;
  /** Whole lei; converted to bani at the query boundary. */
  priceMinLei: number | null;
  priceMaxLei: number | null;
  inStock: boolean;
  brands: string[];
  /** Airline key for the cabin-bag filter. */
  cabin: string | null;
  /** Attribute filters keyed by URL parameter (e.g. `culoare` → ['negru', 'maro']). */
  filters: Record<string, string[]>;
};

export const emptyQuery = (): CatalogQuery => ({
  sort: DEFAULT_SORT,
  page: 1,
  priceMinLei: null,
  priceMaxLei: null,
  inStock: false,
  brands: [],
  cabin: null,
  filters: {},
});

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

const SAFE_VALUE = /^[a-z0-9][a-z0-9-]{0,63}$/i;

function parseList(v: string | string[] | undefined): string[] {
  const parts = (Array.isArray(v) ? v : [v]).flatMap((s) => (s ?? '').split(','));
  const clean = parts.map((s) => s.trim().toLowerCase()).filter((s) => SAFE_VALUE.test(s));
  return [...new Set(clean)].sort().slice(0, 20);
}

function parseLei(v: string | undefined): number | null {
  if (!v || !/^\d{1,7}$/.test(v)) return null;
  return Number(v);
}

/** Unknown parameters are ignored; invalid values fall back to the defaults. */
export function parseCatalogQuery(
  raw: RawParams,
  filterParams: readonly string[] = [],
): CatalogQuery {
  const sortRaw = first(raw[PARAM.sort]);
  const sort = SORTS.find((s) => SORT_URL_VALUE[s] === sortRaw) ?? DEFAULT_SORT;
  const pageRaw = Number(first(raw[PARAM.page]));
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, MAX_PAGE) : 1;
  let priceMinLei = parseLei(first(raw[PARAM.priceMin]));
  let priceMaxLei = parseLei(first(raw[PARAM.priceMax]));
  if (priceMinLei != null && priceMaxLei != null && priceMinLei > priceMaxLei) {
    [priceMinLei, priceMaxLei] = [priceMaxLei, priceMinLei];
  }
  const filters: Record<string, string[]> = {};
  for (const p of filterParams) {
    const list = parseList(raw[p]);
    if (list.length) filters[p] = list;
  }
  const cabinRaw = first(raw[PARAM.cabin])?.toLowerCase();
  const stockRaw = first(raw[PARAM.inStock]);
  return {
    sort,
    page,
    priceMinLei,
    priceMaxLei,
    inStock: stockRaw === '1' || stockRaw === 'true',
    brands: parseList(raw[PARAM.brand]),
    cabin: cabinRaw && SAFE_VALUE.test(cabinRaw) ? cabinRaw : null,
    filters,
  };
}

/** Canonical query string without the leading "?" (stable order, defaults omitted). */
export function serializeCatalogQuery(q: CatalogQuery): string {
  const sp = new URLSearchParams();
  for (const key of Object.keys(q.filters).sort()) {
    const v = q.filters[key];
    if (v?.length) sp.set(key, [...v].sort().join(','));
  }
  if (q.brands.length) sp.set(PARAM.brand, [...q.brands].sort().join(','));
  if (q.priceMinLei != null) sp.set(PARAM.priceMin, String(q.priceMinLei));
  if (q.priceMaxLei != null) sp.set(PARAM.priceMax, String(q.priceMaxLei));
  if (q.inStock) sp.set(PARAM.inStock, '1');
  if (q.cabin) sp.set(PARAM.cabin, q.cabin);
  if (q.sort !== DEFAULT_SORT) sp.set(PARAM.sort, SORT_URL_VALUE[q.sort]);
  if (q.page > 1) sp.set(PARAM.page, String(q.page));
  // URLSearchParams encodes commas; keep them readable (?culoare=negru,maro)
  return sp.toString().replace(/%2C/gi, ',');
}

/** Returns a copy with `patch` applied; any change other than the page itself goes back to page 1. */
export function updateQuery(q: CatalogQuery, patch: Partial<CatalogQuery>): CatalogQuery {
  return { ...q, page: 1, ...patch };
}

export type ActiveFilter =
  | { kind: 'price'; param: typeof PARAM.priceMin; value: string }
  | { kind: 'inStock'; param: typeof PARAM.inStock; value: '1' }
  | { kind: 'cabin'; param: typeof PARAM.cabin; value: string }
  | { kind: 'brand'; param: typeof PARAM.brand; value: string }
  | { kind: 'attribute'; param: string; value: string };

/** One removable chip per active filter value (price counts as one). */
export function activeFilters(q: CatalogQuery): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  for (const [param, values] of Object.entries(q.filters))
    for (const value of values) out.push({ kind: 'attribute', param, value });
  for (const value of q.brands) out.push({ kind: 'brand', param: PARAM.brand, value });
  if (q.priceMinLei != null || q.priceMaxLei != null)
    out.push({
      kind: 'price',
      param: PARAM.priceMin,
      value: `${q.priceMinLei ?? ''}-${q.priceMaxLei ?? ''}`,
    });
  if (q.inStock) out.push({ kind: 'inStock', param: PARAM.inStock, value: '1' });
  if (q.cabin) out.push({ kind: 'cabin', param: PARAM.cabin, value: q.cabin });
  return out;
}

/** The query with one active filter removed (and back on page 1). */
export function withoutFilter(q: CatalogQuery, f: ActiveFilter): CatalogQuery {
  switch (f.kind) {
    case 'price':
      return updateQuery(q, { priceMinLei: null, priceMaxLei: null });
    case 'inStock':
      return updateQuery(q, { inStock: false });
    case 'cabin':
      return updateQuery(q, { cabin: null });
    case 'brand':
      return updateQuery(q, { brands: q.brands.filter((b) => b !== f.value) });
    case 'attribute': {
      const rest = (q.filters[f.param] ?? []).filter((v) => v !== f.value);
      const filters = { ...q.filters };
      if (rest.length) filters[f.param] = rest;
      else delete filters[f.param];
      return updateQuery(q, { filters });
    }
  }
}

/** Toggles one value in a multi-select list. */
export const toggleValue = (list: readonly string[], value: string): string[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

/** The query without any filter (the sort order is kept). */
export const clearFilters = (q: CatalogQuery): CatalogQuery => ({
  ...emptyQuery(),
  sort: q.sort,
});
