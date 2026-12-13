import { describe, expect, it } from 'vitest';
import {
  activeFilters,
  clearFilters,
  emptyQuery,
  parseCatalogQuery,
  serializeCatalogQuery,
  toggleValue,
  updateQuery,
  withoutFilter,
} from './catalog-query';

const FILTERS = ['culoare', 'material'];

describe('parseCatalogQuery', () => {
  it('uses defaults for an empty query', () => {
    expect(parseCatalogQuery({}, FILTERS)).toEqual(emptyQuery());
  });

  it('reads the documented example ?culoare=negru&pagina=2', () => {
    const q = parseCatalogQuery({ culoare: 'negru', pagina: '2' }, FILTERS);
    expect(q.filters).toEqual({ culoare: ['negru'] });
    expect(q.page).toBe(2);
  });

  it('accepts comma separated and repeated values, dedupes and sorts', () => {
    expect(parseCatalogQuery({ culoare: 'maro,negru,negru' }, FILTERS).filters.culoare).toEqual([
      'maro',
      'negru',
    ]);
    expect(parseCatalogQuery({ culoare: ['negru', 'bej'] }, FILTERS).filters.culoare).toEqual([
      'bej',
      'negru',
    ]);
  });

  it('ignores parameters that are not filters of this category', () => {
    expect(parseCatalogQuery({ greutate: 'mare' }, FILTERS).filters).toEqual({});
  });

  it('drops unsafe values', () => {
    const q = parseCatalogQuery({ culoare: "negru,<script>,'; drop", marca: 'a b' }, FILTERS);
    expect(q.filters.culoare).toEqual(['negru']);
    expect(q.brands).toEqual([]);
  });

  it('falls back on invalid page and sort', () => {
    const q = parseCatalogQuery({ pagina: '-3', sortare: 'rand' });
    expect(q.page).toBe(1);
    expect(q.sort).toBe('recommended');
    expect(parseCatalogQuery({ pagina: 'abc' }).page).toBe(1);
    expect(parseCatalogQuery({ pagina: '1.5' }).page).toBe(1);
    expect(parseCatalogQuery({ pagina: '99999' }).page).toBe(500);
  });

  it('parses sort values', () => {
    expect(parseCatalogQuery({ sortare: 'pret-crescator' }).sort).toBe('price-asc');
    expect(parseCatalogQuery({ sortare: 'evaluate' }).sort).toBe('rating');
  });

  it('parses prices in whole lei and swaps an inverted range', () => {
    const q = parseCatalogQuery({ 'pret-min': '300', 'pret-max': '100' });
    expect([q.priceMinLei, q.priceMaxLei]).toEqual([100, 300]);
    expect(parseCatalogQuery({ 'pret-min': '1e3' }).priceMinLei).toBeNull();
    expect(parseCatalogQuery({ 'pret-max': '-5' }).priceMaxLei).toBeNull();
  });

  it('parses the stock and cabin filters', () => {
    const q = parseCatalogQuery({ stoc: '1', cabina: 'Ryanair' });
    expect(q.inStock).toBe(true);
    expect(q.cabin).toBe('ryanair');
    expect(parseCatalogQuery({ stoc: '0' }).inStock).toBe(false);
  });
});

describe('serializeCatalogQuery', () => {
  it('omits defaults', () => expect(serializeCatalogQuery(emptyQuery())).toBe(''));

  it('round-trips and keeps a stable order', () => {
    const raw = {
      sortare: 'pret-descrescator',
      pagina: '3',
      culoare: 'negru,maro',
      marca: 'zellia',
      'pret-min': '100',
      'pret-max': '400',
      stoc: '1',
      cabina: 'wizz',
    };
    const q = parseCatalogQuery(raw, FILTERS);
    const s = serializeCatalogQuery(q);
    expect(s).toBe(
      'culoare=maro,negru&marca=zellia&pret-min=100&pret-max=400&stoc=1&cabina=wizz&sortare=pret-descrescator&pagina=3',
    );
    expect(parseCatalogQuery(Object.fromEntries(new URLSearchParams(s)), FILTERS)).toEqual(q);
  });
});

describe('filter editing', () => {
  const base = parseCatalogQuery(
    {
      culoare: 'negru,maro',
      material: 'textil',
      marca: 'zellia',
      'pret-min': '50',
      stoc: '1',
      pagina: '4',
    },
    FILTERS,
  );

  it('lists one chip per value and one for the price range', () => {
    const list = activeFilters(base);
    expect(list.map((f) => `${f.kind}:${f.value}`)).toEqual([
      'attribute:maro',
      'attribute:negru',
      'attribute:textil',
      'brand:zellia',
      'price:50-',
      'inStock:1',
    ]);
  });

  it('removing a filter resets to page 1 and keeps the rest', () => {
    const f = activeFilters(base).find((x) => x.value === 'negru')!;
    const q = withoutFilter(base, f);
    expect(q.page).toBe(1);
    expect(q.filters).toEqual({ culoare: ['maro'], material: ['textil'] });
    expect(q.brands).toEqual(['zellia']);
  });

  it('removing the last value of an attribute drops the key', () => {
    const f = activeFilters(base).find((x) => x.value === 'textil')!;
    expect(withoutFilter(base, f).filters).toEqual({ culoare: ['maro', 'negru'] });
  });

  it('removes price, stock and cabin', () => {
    const q = activeFilters(base).reduce(withoutFilter, base);
    expect(activeFilters(q)).toEqual([]);
  });

  it('updateQuery resets the page unless told otherwise', () => {
    expect(updateQuery(base, { sort: 'name' }).page).toBe(1);
    expect(updateQuery(base, { page: 2 }).page).toBe(2);
  });

  it('toggleValue adds and removes', () => {
    expect(toggleValue(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleValue(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('clearFilters drops every filter but keeps the sort', () => {
    const q = clearFilters({ ...base, sort: 'name' });
    expect(q.sort).toBe('name');
    expect(activeFilters(q)).toEqual([]);
    expect(q.page).toBe(1);
  });
});
