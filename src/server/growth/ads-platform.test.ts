import { describe, expect, it } from 'vitest';
import {
  AdsApiError,
  createGoogleAdsClient,
  createMetaAdsClient,
  createMockAdsClient,
} from './ads-platform';

type Call = { url: string; method: string; headers: Record<string, string>; body: string };

/** A fetch that records every request and answers from a queue (or one fixed answer). */
function fakeFetch(
  answers: { status?: number; body?: unknown }[] | { status?: number; body?: unknown },
) {
  const calls: Call[] = [];
  const queue = Array.isArray(answers) ? [...answers] : null;
  const fn = (async (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>)),
      body: typeof init.body === 'string' ? init.body : '',
    });
    const a = (queue ? queue.shift() : (answers as { status?: number; body?: unknown })) ?? {};
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const TOKEN = 'ya29.SECRET-ACCESS-TOKEN';
const google = (f: typeof fetch, extra: { loginCustomerId?: string } = {}) =>
  createGoogleAdsClient(
    {
      accessToken: async () => TOKEN,
      developerToken: 'DEV-TOKEN-XYZ',
      customerId: '123-456-7890',
      ...extra,
    },
    f,
  );

describe('Google Ads client', () => {
  it('lists campaigns with a GAQL search: right URL, headers and body, budgets in bani', async () => {
    const f = fakeFetch([
      {
        body: {
          results: [
            {
              campaign: { id: '111', name: 'Search RO', status: 'ENABLED' },
              campaignBudget: {
                amountMicros: '50000000',
                resourceName: 'customers/1234567890/campaignBudgets/9',
              },
              customer: { currencyCode: 'RON' },
            },
            {
              campaign: { id: '222', name: 'PMax', status: 'PAUSED' },
              customer: { currencyCode: 'RON' },
            },
          ],
        },
      },
    ]);
    const snap = await google(f.fn, { loginCustomerId: '999-888-7777' }).snapshot();
    expect(snap).toEqual({
      currency: 'RON',
      campaigns: [
        {
          externalId: '111',
          name: 'Search RO',
          status: 'enabled',
          dailyBudgetBani: 5000,
          budgetRef: 'customers/1234567890/campaignBudgets/9',
        },
        {
          externalId: '222',
          name: 'PMax',
          status: 'paused',
          dailyBudgetBani: null,
          budgetRef: null,
        },
      ],
    });
    const c = f.calls[0]!;
    expect(c.method).toBe('POST');
    expect(c.url).toMatch(
      /^https:\/\/googleads\.googleapis\.com\/v\d+\/customers\/1234567890\/googleAds:search$/,
    );
    expect(c.headers).toMatchObject({
      authorization: `Bearer ${TOKEN}`,
      'developer-token': 'DEV-TOKEN-XYZ',
      'login-customer-id': '9998887777',
    });
    expect(c.url).not.toContain(TOKEN);
    expect(JSON.parse(c.body).query).toContain('FROM campaign');
  });

  it('follows the page token', async () => {
    const f = fakeFetch([
      {
        body: {
          results: [{ campaign: { id: '1', name: 'A', status: 'ENABLED' } }],
          nextPageToken: 'p2',
        },
      },
      { body: { results: [{ campaign: { id: '2', name: 'B', status: 'ENABLED' } }] } },
    ]);
    const snap = await google(f.fn).snapshot();
    expect(snap.campaigns.map((x) => x.externalId)).toEqual(['1', '2']);
    expect(JSON.parse(f.calls[1]!.body).pageToken).toBe('p2');
  });

  it('reads performance: cost micros → bani, conversion value → bani', async () => {
    const f = fakeFetch({
      body: {
        results: [
          {
            campaign: { id: '111' },
            segments: { date: '2026-12-09' },
            metrics: {
              costMicros: '12340000',
              clicks: '17',
              impressions: '420',
              conversions: 2,
              conversionsValue: 399.5,
            },
          },
          { campaign: { id: '111' }, segments: { date: 'bad' }, metrics: {} },
        ],
      },
    });
    const rows = await google(f.fn).performance({ from: '2026-12-01', to: '2026-12-10' });
    expect(rows).toEqual([
      {
        externalCampaignId: '111',
        date: '2026-12-09',
        costBani: 1234,
        clicks: 17,
        impressions: 420,
        conversions: 2,
        conversionValueBani: 39950,
      },
    ]);
    expect(JSON.parse(f.calls[0]!.body).query).toContain("BETWEEN '2026-12-01' AND '2026-12-10'");
  });

  it('refuses a malformed date before any request (no query injection)', async () => {
    const f = fakeFetch({});
    await expect(
      google(f.fn).performance({ from: "2026-12-01' OR 1=1 --", to: '2026-12-10' }),
    ).rejects.toMatchObject({ code: 'rejected' });
    expect(f.calls).toHaveLength(0);
  });

  it('sends each change as the right mutate request', async () => {
    const f = fakeFetch({});
    const g = google(f.fn);
    await g.apply({ kind: 'pause', externalCampaignId: '111', params: {}, budgetRef: null });
    await g.apply({ kind: 'resume', externalCampaignId: '111', params: {}, budgetRef: null });
    await g.apply({
      kind: 'set_budget',
      externalCampaignId: '111',
      params: { dailyBudgetBani: 5500 },
      budgetRef: 'customers/1234567890/campaignBudgets/9',
    });
    await g.apply({
      kind: 'add_negative',
      externalCampaignId: '111',
      params: { keyword: 'gratis' },
      budgetRef: null,
    });
    await g.apply({
      kind: 'add_keyword',
      externalCampaignId: '111',
      params: { keyword: 'troler cabină', adGroupId: '77', match: 'exact' },
      budgetRef: null,
    });
    const path = (c: Call) => c.url.split('/customers/1234567890/')[1];
    expect(f.calls.map(path)).toEqual([
      'campaigns:mutate',
      'campaigns:mutate',
      'campaignBudgets:mutate',
      'campaignCriteria:mutate',
      'adGroupCriteria:mutate',
    ]);
    const body = f.calls.map((c) => JSON.parse(c.body).operations[0]);
    expect(body[0]).toEqual({
      updateMask: 'status',
      update: { resourceName: 'customers/1234567890/campaigns/111', status: 'PAUSED' },
    });
    expect(body[1].update.status).toBe('ENABLED');
    expect(body[2]).toEqual({
      updateMask: 'amount_micros',
      update: { resourceName: 'customers/1234567890/campaignBudgets/9', amountMicros: '55000000' },
    });
    expect(body[3].create).toEqual({
      campaign: 'customers/1234567890/campaigns/111',
      negative: true,
      keyword: { text: 'gratis', matchType: 'PHRASE' },
    });
    expect(body[4].create).toEqual({
      adGroup: 'customers/1234567890/adGroups/77',
      status: 'ENABLED',
      keyword: { text: 'troler cabină', matchType: 'EXACT' },
    });
  });

  it('refuses a change it cannot build without calling Google', async () => {
    const f = fakeFetch({});
    const g = google(f.fn);
    for (const op of [
      {
        kind: 'set_budget' as const,
        externalCampaignId: '1',
        params: { dailyBudgetBani: 5000 },
        budgetRef: null,
      },
      {
        kind: 'add_keyword' as const,
        externalCampaignId: '1',
        params: { keyword: 'x' },
        budgetRef: null,
      },
      { kind: 'pause' as const, externalCampaignId: '1; DROP', params: {}, budgetRef: null },
    ])
      await expect(g.apply(op)).rejects.toMatchObject({ code: 'rejected' });
    expect(f.calls).toHaveLength(0);
  });

  it('maps failures to codes and never puts a token in the message', async () => {
    for (const [status, code] of [
      [401, 'unauthorized'],
      [403, 'unauthorized'],
      [429, 'unavailable'],
      [503, 'unavailable'],
      [400, 'rejected'],
    ] as const) {
      const err = await google(fakeFetch({ status }).fn)
        .snapshot()
        .catch((e) => e);
      expect(err).toBeInstanceOf(AdsApiError);
      expect(err.code).toBe(code);
      expect(err.message).not.toContain(TOKEN);
      expect(err.message).not.toContain('DEV-TOKEN-XYZ');
    }
    const down = (async () => {
      throw new Error('ECONNRESET');
    }) as unknown as typeof fetch;
    await expect(google(down).snapshot()).rejects.toMatchObject({ code: 'unavailable' });
    const noToken = createGoogleAdsClient(
      { accessToken: async () => null, developerToken: 'd', customerId: '1' },
      fakeFetch({}).fn,
    );
    await expect(noToken.snapshot()).rejects.toMatchObject({ code: 'unauthorized' });
  });
});

describe('Meta ads client', () => {
  const meta = (f: typeof fetch) =>
    createMetaAdsClient({ accessToken: 'EAAB-SECRET-TOKEN', adAccountId: 'act_555' }, f);

  it('lists campaigns with the token in a header, never in the URL', async () => {
    const f = fakeFetch([
      { body: { currency: 'RON' } },
      {
        body: {
          data: [
            { id: '11', name: 'Meta spring', status: 'ACTIVE', daily_budget: '3000' },
            { id: '12', name: 'Old', status: 'PAUSED' },
          ],
        },
      },
    ]);
    const snap = await meta(f.fn).snapshot();
    expect(snap).toEqual({
      currency: 'RON',
      campaigns: [
        {
          externalId: '11',
          name: 'Meta spring',
          status: 'enabled',
          dailyBudgetBani: 3000,
          budgetRef: null,
        },
        { externalId: '12', name: 'Old', status: 'paused', dailyBudgetBani: null, budgetRef: null },
      ],
    });
    for (const c of f.calls) {
      expect(c.headers.authorization).toBe('Bearer EAAB-SECRET-TOKEN');
      expect(c.url).not.toContain('SECRET');
      expect(c.url).toContain('/act_555');
    }
  });

  it('reads daily insights: spend → bani, purchases and their value', async () => {
    const f = fakeFetch({
      body: {
        data: [
          {
            campaign_id: '11',
            date_start: '2026-12-09',
            spend: '12.34',
            clicks: '30',
            impressions: '1500',
            actions: [
              { action_type: 'link_click', value: '30' },
              { action_type: 'purchase', value: '1' },
              { action_type: 'omni_purchase', value: '2' },
            ],
            action_values: [{ action_type: 'omni_purchase', value: '250.50' }],
          },
          { campaign_id: '11', date_start: '2026-12-08', spend: 'oops' },
        ],
      },
    });
    const rows = await meta(f.fn).performance({ from: '2026-12-08', to: '2026-12-09' });
    expect(rows).toEqual([
      {
        externalCampaignId: '11',
        date: '2026-12-09',
        costBani: 1234,
        clicks: 30,
        impressions: 1500,
        conversions: 2,
        conversionValueBani: 25050,
      },
    ]);
    const q = new URL(f.calls[0]!.url).searchParams;
    expect(q.get('level')).toBe('campaign');
    expect(q.get('time_increment')).toBe('1');
    expect(JSON.parse(q.get('time_range')!)).toEqual({ since: '2026-12-08', until: '2026-12-09' });
  });

  it('pauses, resumes and sets the budget; keywords are not a Meta thing', async () => {
    const f = fakeFetch({});
    const m = meta(f.fn);
    await m.apply({ kind: 'pause', externalCampaignId: '11', params: {}, budgetRef: null });
    await m.apply({ kind: 'resume', externalCampaignId: '11', params: {}, budgetRef: null });
    await m.apply({
      kind: 'set_budget',
      externalCampaignId: '11',
      params: { dailyBudgetBani: 3300 },
      budgetRef: null,
    });
    expect(
      f.calls.map((c) => [c.method, new URL(c.url).pathname.split('/').pop(), c.body]),
    ).toEqual([
      ['POST', '11', 'status=PAUSED'],
      ['POST', '11', 'status=ACTIVE'],
      ['POST', '11', 'daily_budget=3300'],
    ]);
    await expect(
      m.apply({
        kind: 'add_negative',
        externalCampaignId: '11',
        params: { keyword: 'x' },
        budgetRef: null,
      }),
    ).rejects.toMatchObject({ code: 'rejected' });
    expect(f.calls).toHaveLength(3);
  });

  it('maps a refused token to unauthorized', async () => {
    await expect(meta(fakeFetch({ status: 401 }).fn).snapshot()).rejects.toMatchObject({
      code: 'unauthorized',
    });
  });
});

describe('mock client', () => {
  const seed = [
    {
      externalId: '1',
      name: 'A',
      status: 'enabled' as const,
      dailyBudgetBani: 5000,
      budgetRef: null,
    },
  ];
  it('applies changes to its campaigns and records them', async () => {
    const m = createMockAdsClient('google_ads', seed);
    await m.apply({ kind: 'pause', externalCampaignId: '1', params: {}, budgetRef: null });
    await m.apply({
      kind: 'set_budget',
      externalCampaignId: '1',
      params: { dailyBudgetBani: 5500 },
      budgetRef: null,
    });
    expect((await m.snapshot()).campaigns[0]).toMatchObject({
      status: 'paused',
      dailyBudgetBani: 5500,
    });
    expect(m.applied.map((a) => a.kind)).toEqual(['pause', 'set_budget']);
  });
  it('fails once on demand and rejects an unknown campaign', async () => {
    const m = createMockAdsClient('meta', seed);
    m.failNext = 'unavailable';
    await expect(
      m.apply({ kind: 'pause', externalCampaignId: '1', params: {}, budgetRef: null }),
    ).rejects.toMatchObject({ code: 'unavailable' });
    await expect(
      m.apply({ kind: 'pause', externalCampaignId: '9', params: {}, budgetRef: null }),
    ).rejects.toMatchObject({ code: 'rejected' });
    expect(m.applied).toHaveLength(0);
  });
  it('filters performance by date', async () => {
    const m = createMockAdsClient('meta', seed);
    const row = (date: string) => ({
      externalCampaignId: '1',
      date,
      costBani: 1,
      clicks: 1,
      impressions: 1,
      conversions: 0,
      conversionValueBani: 0,
    });
    m.performanceRows = [row('2026-12-01'), row('2026-12-05'), row('2026-12-09')];
    expect(
      (await m.performance({ from: '2026-12-02', to: '2026-12-09' })).map((r) => r.date),
    ).toEqual(['2026-12-05', '2026-12-09']);
  });
});
