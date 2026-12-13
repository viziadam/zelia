import { describe, expect, it } from 'vitest';
import { customerSpend, parseCustomerFilters, parseTags } from './customer-admin';

describe('customer spend', () => {
  it('counts placed, paid orders less what was refunded; cancelled and unpaid orders do not count', () => {
    const r = customerSpend([
      { status: 'DELIVERED', totalBani: 10000, refundedBani: 0 },
      { status: 'CLOSED', totalBani: 5000, refundedBani: 2000 },
      { status: 'REFUNDED', totalBani: 7000, refundedBani: 7000 },
      { status: 'CANCELLED', totalBani: 9000, refundedBani: 0 },
      { status: 'AWAITING_PAYMENT', totalBani: 4000, refundedBani: 0 },
      { status: 'NEW', totalBani: 3000, refundedBani: 0 },
    ]);
    expect(r).toEqual({ orders: 6, countedOrders: 3, spentBani: 13000 });
  });
  it('is zero without orders and never negative', () => {
    expect(customerSpend([]).spentBani).toBe(0);
    expect(
      customerSpend([{ status: 'DELIVERED', totalBani: 100, refundedBani: 500 }]).spentBani,
    ).toBe(0);
  });
});

describe('tags', () => {
  it('normalises and de-duplicates', () => {
    expect(parseTags(' VIP, ajándék ;vip\nBIG  spender ,, ')).toEqual({
      ok: true,
      tags: ['vip', 'ajándék', 'big spender'],
    });
    expect(parseTags('')).toEqual({ ok: true, tags: [] });
  });
  it('limits the count and the length', () => {
    expect(parseTags(Array.from({ length: 11 }, (_, i) => `t${i}`).join(','))).toEqual({
      ok: false,
      code: 'too_many',
    });
    expect(parseTags('x'.repeat(31))).toEqual({ ok: false, code: 'too_long' });
    expect(parseTags('x'.repeat(30))).toEqual({ ok: true, tags: ['x'.repeat(30)] });
  });
});

describe('list filters', () => {
  it('reads and sanitises the URL parameters', () => {
    expect(
      parseCustomerFilters({
        q: ' ana ',
        newsletter: 'subscribed',
        tag: ' VIP ',
        view: 'deletion',
        page: '3',
      }),
    ).toEqual({ q: 'ana', newsletter: 'subscribed', tag: 'vip', view: 'deletion', page: 3 });
    expect(parseCustomerFilters({ newsletter: 'x', view: 'x', page: '-4' })).toEqual({
      q: '',
      newsletter: null,
      tag: '',
      view: 'all',
      page: 1,
    });
    expect(parseCustomerFilters({ page: ['2', '5'] }).page).toBe(2);
  });
});
