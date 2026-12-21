import { describe, expect, it } from 'vitest';
import {
  buildReport,
  classifyReportChannel,
  countsAsRevenue,
  matchCampaign,
  reviewFacts,
  reviewable,
  monthRange,
  orderRevenue,
  type ReportAdCost,
  type ReportCampaign,
  type ReportOrder,
} from './campaign-report';

const campaigns: ReportCampaign[] = [
  { id: 'c1', name: 'Primăvara 2031', utmCampaign: 'primavara-2031', budgetBani: 100_000 },
  { id: 'c2', name: 'Vară', utmCampaign: 'vara', budgetBani: null },
];
const order = (o: Partial<ReportOrder>): ReportOrder => ({
  utmCampaign: 'primavara-2031',
  utmSource: 'google',
  utmMedium: 'cpc',
  channel: 'paid',
  status: 'CONFIRMED',
  totalBani: 10_000,
  refundedBani: 0,
  ...o,
});
const cost = (o: Partial<ReportAdCost>): ReportAdCost => ({
  platform: 'google_ads',
  campaignName: 'Primăvara 2031 – Search RO',
  costBani: 5000,
  clicks: 10,
  conversions: 1,
  ...o,
});

describe('classifyReportChannel', () => {
  it('splits paid traffic into Google and Meta ads', () => {
    expect(classifyReportChannel({ channel: 'paid', utmSource: 'google', utmMedium: 'cpc' })).toBe(
      'ads_google',
    );
    expect(
      classifyReportChannel({ channel: 'paid', utmSource: 'facebook', utmMedium: 'paid_social' }),
    ).toBe('ads_meta');
    expect(
      classifyReportChannel({ channel: 'paid', utmSource: 'instagram', utmMedium: 'paid_social' }),
    ).toBe('ads_meta');
    expect(classifyReportChannel({ channel: 'paid', utmSource: 'bing', utmMedium: 'cpc' })).toBe(
      'other',
    );
  });
  it('keeps e-mail and organic social apart', () => {
    expect(
      classifyReportChannel({ channel: 'email', utmSource: 'brevo', utmMedium: 'email' }),
    ).toBe('email');
    expect(
      classifyReportChannel({ channel: 'social', utmSource: 'facebook', utmMedium: 'social' }),
    ).toBe('social');
    expect(classifyReportChannel({ channel: 'organic', utmSource: null, utmMedium: null })).toBe(
      'other',
    );
    expect(classifyReportChannel({ channel: null, utmSource: null, utmMedium: null })).toBe(
      'other',
    );
  });
});

describe('revenue', () => {
  it('ignores cancelled, refunded and unpaid orders', () => {
    for (const s of ['CANCELLED', 'REFUNDED', 'AWAITING_PAYMENT'])
      expect(countsAsRevenue(s)).toBe(false);
    for (const s of ['NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CLOSED'])
      expect(countsAsRevenue(s)).toBe(true);
  });
  it('subtracts a partial refund and never goes below zero', () => {
    expect(orderRevenue(order({ totalBani: 10_000, refundedBani: 2500 }))).toBe(7500);
    expect(orderRevenue(order({ totalBani: 10_000, refundedBani: 20_000 }))).toBe(0);
    expect(orderRevenue(order({ status: 'CANCELLED' }))).toBe(0);
  });
});

describe('matchCampaign', () => {
  it('matches the UTM name exactly or as a prefix, the longest first', () => {
    expect(matchCampaign('primavara-2031', campaigns)?.id).toBe('c1');
    expect(matchCampaign('primavara-2031-search-ro', campaigns)?.id).toBe('c1');
    expect(matchCampaign('primavara-20319', campaigns)).toBeNull();
    const nested = [
      ...campaigns,
      { id: 'c3', name: 'x', utmCampaign: 'primavara-2031-vip', budgetBani: null },
    ];
    expect(matchCampaign('primavara-2031-vip-ro', nested)?.id).toBe('c3');
    expect(matchCampaign(null, campaigns)).toBeNull();
    expect(matchCampaign('', campaigns)).toBeNull();
  });
});

describe('monthRange', () => {
  it('gives the first day, the next month and the day bounds', () => {
    expect(monthRange('2026-12')).toEqual({
      from: '2026-12-01',
      to: '2027-01-01',
      last: '2026-12-31',
    });
    expect(monthRange('2026-02')?.last).toBe('2026-02-28');
    expect(monthRange('2026-13')).toBeNull();
    expect(monthRange('x')).toBeNull();
  });
});

describe('buildReport', () => {
  const orders = [
    order({ totalBani: 20_000 }), // Google ads, c1
    order({ totalBani: 30_000, refundedBani: 5000 }), // 25_000
    order({ totalBani: 99_000, status: 'CANCELLED' }), // not counted
    order({ utmSource: 'brevo', utmMedium: 'email', channel: 'email', totalBani: 12_000 }),
    order({ utmSource: 'facebook', utmMedium: 'paid_social', totalBani: 8000 }),
    order({ utmCampaign: 'necunoscut', totalBani: 4000 }), // no campaign
    order({
      utmCampaign: null,
      channel: 'direct',
      utmSource: null,
      utmMedium: null,
      totalBani: 7000,
    }),
  ];
  const costs = [
    cost({ costBani: 9000 }),
    cost({ platform: 'meta', campaignName: 'Primăvara 2031 – Meta RO', costBani: 3000 }),
    cost({ campaignName: 'Altceva', costBani: 1500 }),
  ];
  const r = buildReport({ orders, costs, campaigns });

  it('sums revenue and cost per campaign and channel with the ROAS in percent', () => {
    const c1 = r.campaigns.find((c) => c.campaign.id === 'c1')!;
    const g = c1.channels.find((c) => c.channel === 'ads_google')!;
    expect(g).toMatchObject({ orders: 2, revenueBani: 45_000, costBani: 9000, roas: 500 });
    const m = c1.channels.find((c) => c.channel === 'ads_meta')!;
    expect(m).toMatchObject({ orders: 1, revenueBani: 8000, costBani: 3000, roas: 267 });
    const e = c1.channels.find((c) => c.channel === 'email')!;
    expect(e).toMatchObject({ orders: 1, revenueBani: 12_000, costBani: 0, roas: null });
    expect(c1.revenueBani).toBe(65_000);
    expect(c1.costBani).toBe(12_000);
    // the return on ad spend counts the revenue of the ad channels against what the ads cost
    expect(c1.roas).toBe(442);
  });
  it('lists campaigns without any numbers last or not at all', () => {
    expect(r.campaigns.map((c) => c.campaign.id)).toEqual(['c1']);
  });
  it('keeps what cannot be assigned apart, so nothing is lost or double counted', () => {
    expect(r.unassigned).toMatchObject({ orders: 1, revenueBani: 4000, costBani: 1500 });
    expect(r.untagged).toMatchObject({ orders: 1, revenueBani: 7000 });
  });
  it('compares the channels over all campaigns', () => {
    const by = Object.fromEntries(r.channels.map((c) => [c.channel, c]));
    expect(by.ads_google).toMatchObject({ revenueBani: 49_000, costBani: 10_500 }); // 4000 unassigned order + 1500 cost
    expect(by.email).toMatchObject({ revenueBani: 12_000, orders: 1 });
    expect(r.totals.costBani).toBe(13_500);
    expect(r.totals).toMatchObject({ orders: 5, revenueBani: 69_000, roas: 422 });
  });
  it('has no ROAS without cost', () => {
    expect(buildReport({ orders: [order({})], costs: [], campaigns }).totals.roas).toBeNull();
  });
});

describe('review facts', () => {
  it('carry totals, channels and the best five campaigns, and nothing personal', () => {
    const r = buildReport({
      orders: [order({ totalBani: 20_000 })],
      costs: [cost({ costBani: 4000 })],
      campaigns,
    });
    const f = reviewFacts('2026-12', r);
    expect(f).toMatchObject({
      month: '2026-12',
      orders: 1,
      revenueBani: 20_000,
      costBani: 4000,
      roas: 500,
    });
    expect(f.campaigns[0]).toMatchObject({ name: 'Primăvara 2031', roas: 500 });
    expect(JSON.stringify(f)).not.toMatch(/@|phone|email":/);
  });
  it('is not reviewable for an empty month', () => {
    expect(reviewable(buildReport({ orders: [], costs: [], campaigns }))).toBe(false);
    expect(reviewable(buildReport({ orders: [order({})], costs: [], campaigns }))).toBe(true);
  });
});
