import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOFT_OPT_IN,
  EMPTY_DEFINITION,
  buildSegment,
  consentCheck,
  eligibleContacts,
  matchesRules,
  parseDefinition,
  parseRon,
  rfmGroup,
  validateSegmentForm,
  type ConsentContext,
  type Contact,
  type SegmentDefinition,
  type SegmentForm,
} from './segments';

const NOW = new Date('2026-12-21T10:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const contact = (
  over: Partial<Contact> = {},
  orders: Partial<Contact['orders']> = {},
): Contact => ({
  locale: 'ro',
  subscriber: null,
  anonymized: false,
  orders: { count: 0, totalBani: 0, firstAt: null, lastAt: null, categoryIds: [], ...orders },
  abandonedCartAt: null,
  ...over,
});
const buyer = (lastDaysAgo: number, count = 1, over: Partial<Contact> = {}) =>
  contact(over, {
    count,
    totalBani: count * 20_000,
    firstAt: daysAgo(lastDaysAgo + 100),
    lastAt: daysAgo(lastDaysAgo),
  });

const ctx = (over: Partial<ConsentContext> = {}): ConsentContext => ({
  now: NOW,
  softOptIn: { enabled: true, maxMonths: 24 },
  similarProductsOnly: true,
  ...over,
});
const def = (over: Partial<SegmentDefinition> = {}): SegmentDefinition => ({
  ...EMPTY_DEFINITION,
  ...over,
});

describe('consent filter (Legea 506/2004 art. 12)', () => {
  it('lets a confirmed (double opt-in) subscriber in', () => {
    expect(consentCheck(contact({ subscriber: 'ACTIVE' }), ctx())).toEqual({
      ok: true,
      basis: 'opt_in',
    });
  });

  it('never lets an unsubscribed contact in, even a recent buyer, even with the exception on', () => {
    const c = buyer(5, 3, { subscriber: 'UNSUBSCRIBED' });
    expect(consentCheck(c, ctx())).toEqual({ ok: false, reason: 'unsubscribed' });
  });

  it('never lets an anonymised contact in', () => {
    expect(consentCheck(buyer(5, 1, { anonymized: true, subscriber: 'ACTIVE' }), ctx())).toEqual({
      ok: false,
      reason: 'anonymized',
    });
  });

  it('keeps a pending (unconfirmed) sign-up out', () => {
    expect(consentCheck(contact({ subscriber: 'PENDING' }), ctx())).toEqual({
      ok: false,
      reason: 'no_consent',
    });
    expect(consentCheck(buyer(5, 1, { subscriber: 'PENDING' }), ctx())).toEqual({
      ok: false,
      reason: 'no_consent',
    });
  });

  it('admits a customer without sign-up only under the art. 12(2) conditions', () => {
    const c = buyer(100);
    expect(consentCheck(c, ctx())).toEqual({ ok: true, basis: 'soft_opt_in' });
    // the exception is off by default: nobody is let in without consent until the owner switches it on
    expect(consentCheck(c, ctx({ softOptIn: DEFAULT_SOFT_OPT_IN }))).toEqual({
      ok: false,
      reason: 'no_consent',
    });
    // the mail is not about similar products
    expect(consentCheck(c, ctx({ similarProductsOnly: false }))).toEqual({
      ok: false,
      reason: 'no_consent',
    });
    // the purchase is too old
    expect(consentCheck(buyer(800), ctx())).toEqual({ ok: false, reason: 'no_consent' });
    expect(consentCheck(buyer(700), ctx())).toEqual({ ok: true, basis: 'soft_opt_in' });
    // no purchase at all
    expect(consentCheck(contact(), ctx())).toEqual({ ok: false, reason: 'no_consent' });
  });

  it('has no switch that lets a visitor with neither sign-up nor purchase in', () => {
    for (const softOptIn of [DEFAULT_SOFT_OPT_IN, { enabled: true, maxMonths: 120 }])
      for (const similarProductsOnly of [true, false])
        expect(consentCheck(contact(), ctx({ softOptIn, similarProductsOnly })).ok).toBe(false);
  });
});

describe('rules', () => {
  it('selects by source', () => {
    const sub = contact({ subscriber: 'ACTIVE' });
    const cust = buyer(10);
    const cart = contact({ abandonedCartAt: daysAgo(2) });
    const oldCart = contact({ abandonedCartAt: daysAgo(30) });
    const m = (source: SegmentDefinition['source'], c: Contact) =>
      matchesRules(c, def({ source }), NOW);
    expect([m('subscribers', sub), m('subscribers', cust)]).toEqual([true, false]);
    expect([m('customers', cust), m('customers', sub)]).toEqual([true, false]);
    expect([m('abandoned_cart', cart), m('abandoned_cart', oldCart)]).toEqual([true, false]);
    expect(m('all', contact())).toBe(true);
  });

  it('filters by language, category, recency, orders and spend', () => {
    const c = contact(
      { locale: 'hu' },
      { count: 2, totalBani: 50_000, lastAt: daysAgo(40), categoryIds: ['cat1'] },
    );
    const m = (d: Partial<SegmentDefinition>) => matchesRules(c, def(d), NOW);
    expect(m({ locales: ['hu'] })).toBe(true);
    expect(m({ locales: ['ro', 'en'] })).toBe(false);
    expect(m({ categoryIds: ['cat1', 'cat2'] })).toBe(true);
    expect(m({ categoryIds: ['cat2'] })).toBe(false);
    expect(m({ lastOrderWithinDays: 60 })).toBe(true);
    expect(m({ lastOrderWithinDays: 30 })).toBe(false);
    expect(m({ lastOrderOlderThanDays: 30 })).toBe(true);
    expect(m({ lastOrderOlderThanDays: 90 })).toBe(false);
    expect(m({ minOrders: 2 })).toBe(true);
    expect(m({ minOrders: 3 })).toBe(false);
    expect(m({ minTotalBani: 50_000 })).toBe(true);
    expect(m({ minTotalBani: 50_001 })).toBe(false);
    // recency rules need an order
    expect(matchesRules(contact(), def({ lastOrderWithinDays: 90 }), NOW)).toBe(false);
  });

  it('groups buyers by recency and frequency (RFM)', () => {
    expect(rfmGroup(contact(), NOW)).toBeNull();
    expect(rfmGroup(buyer(10, 1), NOW)).toBe('new');
    expect(rfmGroup(buyer(60, 1), NOW)).toBe('one_time');
    expect(rfmGroup(buyer(30, 3), NOW)).toBe('champions');
    expect(rfmGroup(buyer(120, 2), NOW)).toBe('loyal');
    expect(rfmGroup(buyer(250, 2), NOW)).toBe('at_risk');
    expect(rfmGroup(buyer(400, 5), NOW)).toBe('lost');
    expect(matchesRules(buyer(30, 3), def({ rfm: 'champions' }), NOW)).toBe(true);
    expect(matchesRules(buyer(30, 3), def({ rfm: 'lost' }), NOW)).toBe(false);
  });
});

describe('buildSegment', () => {
  const contacts: Contact[] = [
    contact({ subscriber: 'ACTIVE' }),
    contact({ subscriber: 'ACTIVE', locale: 'hu' }),
    contact({ subscriber: 'UNSUBSCRIBED' }),
    contact({ subscriber: 'PENDING' }),
    buyer(30, 1), // customer without sign-up: soft opt-in
    buyer(30, 1, { subscriber: 'UNSUBSCRIBED' }),
    buyer(30, 1, { anonymized: true }),
    contact(),
  ];

  it('counts who may be written to, by basis, and why the others may not', () => {
    const r = buildSegment(contacts, def(), ctx());
    expect(r.matched).toBe(8);
    expect(r.eligible).toBe(3);
    expect(r.byBasis).toEqual({ opt_in: 2, soft_opt_in: 1 });
    expect(r.excluded).toEqual({ anonymized: 1, unsubscribed: 2, no_consent: 2 });
  });

  it('counts only what the rules select', () => {
    const r = buildSegment(contacts, def({ locales: ['hu'] }), ctx());
    expect(r).toMatchObject({ matched: 1, eligible: 1 });
  });

  it('is the exact set of contacts a campaign may mail', () => {
    const list = eligibleContacts(contacts, def(), ctx());
    expect(list).toHaveLength(3);
    expect(list.every((c) => consentCheck(c, ctx()).ok)).toBe(true);
    // with the exception off only the confirmed subscribers remain
    expect(eligibleContacts(contacts, def(), ctx({ softOptIn: DEFAULT_SOFT_OPT_IN }))).toHaveLength(
      2,
    );
  });

  it('exposes no field that could carry an address', () => {
    const r = buildSegment(contacts, def(), ctx());
    expect(JSON.stringify(r)).not.toMatch(/@/);
  });
});

describe('forms', () => {
  const form: SegmentForm = {
    name: ' Buyers HU ',
    source: 'customers',
    locales: ['hu', 'xx'],
    categoryIds: ['a', 'a', ''],
    lastOrderWithinDays: '90',
    lastOrderOlderThanDays: '',
    minOrders: '2',
    minTotal: '150,50',
    rfm: 'loyal',
  };

  it('parses money as bani without floats', () => {
    expect(parseRon('150,50')).toBe(15050);
    expect(parseRon('0.07')).toBe(7);
    expect(parseRon('')).toBeNull();
    expect(parseRon('1.234')).toBe('bad');
    expect(parseRon('-5')).toBe('bad');
  });

  it('turns a good form into a definition', () => {
    const v = validateSegmentForm(form);
    expect(v.errors).toEqual({});
    expect(v.name).toBe('Buyers HU');
    expect(v.definition).toEqual({
      source: 'customers',
      locales: ['hu'],
      categoryIds: ['a'],
      lastOrderWithinDays: 90,
      lastOrderOlderThanDays: null,
      minOrders: 2,
      minTotalBani: 15050,
      rfm: 'loyal',
    });
  });

  it('refuses what is wrong', () => {
    const v = validateSegmentForm({
      ...form,
      name: '',
      source: 'x',
      lastOrderWithinDays: '10',
      lastOrderOlderThanDays: '20',
      minOrders: 'a',
      minTotal: '1.234',
      rfm: 'kings',
    });
    expect(v.definition).toBeNull();
    expect(v.errors).toMatchObject({
      name: 'required',
      source: 'invalid',
      lastOrderOlderThanDays: 'out_of_range',
      minOrders: 'invalid',
      minTotal: 'invalid',
      rfm: 'invalid',
    });
  });

  it('reads stored JSON defensively', () => {
    expect(parseDefinition(null)).toEqual(EMPTY_DEFINITION);
    expect(
      parseDefinition({ source: 'evil', locales: ['ro', 5], minOrders: -1, rfm: 'x' }),
    ).toEqual({
      ...EMPTY_DEFINITION,
      locales: ['ro'],
    });
    const v = validateSegmentForm(form).definition!;
    expect(parseDefinition(JSON.parse(JSON.stringify(v)))).toEqual(v);
  });
});
