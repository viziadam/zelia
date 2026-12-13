import { describe, expect, it } from 'vitest';
import { buildOrderListQuery, dayRange, parseOrderListParams } from './order-list';

describe('parseOrderListParams', () => {
  it('has sane defaults', () => {
    expect(parseOrderListParams({})).toEqual({
      q: '',
      status: 'all',
      method: 'all',
      from: null,
      to: null,
      sort: 'newest',
      page: 1,
    });
  });
  it('keeps valid values and drops invalid ones', () => {
    expect(
      parseOrderListParams({
        q: '  1007 ',
        status: 'SHIPPED',
        method: 'CARD',
        from: '2026-12-01',
        to: '2026-12-31',
        sort: 'total_desc',
        page: '3',
      }),
    ).toEqual({
      q: '1007',
      status: 'SHIPPED',
      method: 'CARD',
      from: '2026-12-01',
      to: '2026-12-31',
      sort: 'total_desc',
      page: 3,
    });
    expect(
      parseOrderListParams({
        status: 'HACKED',
        method: 'wire',
        from: '2026-13-40',
        to: 'tomorrow',
        sort: 'DROP TABLE',
        page: '-2',
      }),
    ).toMatchObject({
      status: 'all',
      method: 'all',
      from: null,
      to: null,
      sort: 'newest',
      page: 1,
    });
  });
  it('takes the first of repeated parameters and clamps the search text', () => {
    expect(parseOrderListParams({ status: ['NEW', 'SHIPPED'] }).status).toBe('NEW');
    expect(parseOrderListParams({ q: 'x'.repeat(500) }).q).toHaveLength(100);
  });
  it('"open" groups the orders that still need work', () => {
    expect(parseOrderListParams({ status: 'open' }).status).toBe('open');
  });
});

describe('buildOrderListQuery', () => {
  it('leaves defaults out', () => {
    expect(buildOrderListQuery(parseOrderListParams({}), 1)).toBe('');
    expect(buildOrderListQuery(parseOrderListParams({ status: 'NEW', q: 'ana' }), 2)).toBe(
      'q=ana&status=NEW&page=2',
    );
  });
});

describe('dayRange', () => {
  it('uses Bucharest days (winter UTC+2, summer UTC+3), end exclusive', () => {
    const w = dayRange('2026-12-10', '2026-12-10');
    expect(w.gte?.toISOString()).toBe('2026-12-09T22:00:00.000Z');
    expect(w.lt?.toISOString()).toBe('2026-12-10T22:00:00.000Z');
    const s = dayRange('2026-07-01', null);
    expect(s.gte?.toISOString()).toBe('2026-06-30T21:00:00.000Z');
    expect(s.lt).toBeUndefined();
  });
});
