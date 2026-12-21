import { describe, expect, it } from 'vitest';
import type { ReportAdCost, ReportCampaign, ReportOrder } from '@/domain/growth/campaign-report';
import { defaultVoice } from '@/domain/growth/brand-voice';
import { createMockProvider } from '@/server/ai/mock';
import { testDeps } from '@/server/ai/test-support';
import {
  loadReport,
  reviewMonth,
  type ReviewDeps,
  type ReviewNote,
  type ReviewStore,
} from './campaign-report';

const campaigns: ReportCampaign[] = [
  { id: 'c1', name: 'Primăvara 2031', utmCampaign: 'primavara-2031', budgetBani: null },
];
const order = (o: Partial<ReportOrder> = {}): ReportOrder => ({
  utmCampaign: 'primavara-2031',
  utmSource: 'google',
  utmMedium: 'cpc',
  channel: 'paid',
  status: 'CONFIRMED',
  totalBani: 20_000,
  refundedBani: 0,
  ...o,
});

function harness(
  opts: { orders?: ReportOrder[]; costs?: ReportAdCost[]; provider?: boolean } = {},
) {
  const notes: (ReviewNote & { month: string; evidence: Record<string, unknown> })[] = [];
  const store: ReviewStore = {
    async forMonth(month) {
      return notes.find((n) => n.month === month) ?? null;
    },
    async save(month, insight, evidence) {
      const i = notes.findIndex((n) => n.month === month);
      if (i >= 0) notes.splice(i, 1);
      notes.push({ id: `n${notes.length}`, month, insight, createdAt: new Date(), evidence });
    },
  };
  const ai = testDeps(opts.provider === false ? undefined : createMockProvider());
  if (opts.provider === false) ai.provider = undefined as never;
  const asked: [string, string][] = [];
  const deps: ReviewDeps = {
    report: {
      orders: async (from, to) => {
        asked.push([from, to]);
        return opts.orders ?? [order()];
      },
      costs: async () =>
        opts.costs ?? [
          {
            platform: 'google_ads',
            campaignName: 'Primăvara 2031 – Search RO',
            costBani: 4000,
            clicks: 9,
            conversions: 1,
          },
        ],
      campaigns: async () => campaigns,
    },
    store,
    ai,
    promptContext: async () => ({
      voice: defaultVoice('hu'),
      glossary: [],
      glossaryLocales: ['hu'],
      examples: [],
    }),
  };
  return { deps, notes, asked, ai };
}

describe('loadReport', () => {
  it('asks for the whole month and rejects a bad month', async () => {
    const h = harness();
    const r = await loadReport('2026-12', h.deps.report);
    expect(h.asked).toEqual([['2026-12-01', '2027-01-01']]);
    expect(r?.totals).toMatchObject({ orders: 1, revenueBani: 20_000, costBani: 4000, roas: 500 });
    expect(await loadReport('2026-1', h.deps.report)).toBeNull();
  });
});

describe('reviewMonth', () => {
  it('writes one lesson from the aggregated numbers (mock AI) and keeps the evidence', async () => {
    const h = harness();
    const r = await reviewMonth('2026-12', h.deps);
    expect(r.status).toBe('done');
    expect(h.notes).toHaveLength(1);
    expect(h.notes[0]?.insight).toContain('ads google');
    expect(h.notes[0]?.evidence).toMatchObject({
      kind: 'campaign_review',
      month: '2026-12',
      roas: 500,
    });
    // what the model got has numbers and campaign names, no personal data
    const user = h.ai.provider.calls.map((c) => c.user).join('\n');
    expect(user).toContain('Primăvara 2031');
    expect(user).not.toMatch(/@|\+40/);
  });
  it('leaves a month alone that was reviewed, unless forced', async () => {
    const h = harness();
    await reviewMonth('2026-12', h.deps);
    expect((await reviewMonth('2026-12', h.deps)).status).toBe('exists');
    expect((await reviewMonth('2026-12', h.deps, { force: true })).status).toBe('done');
    expect(h.notes).toHaveLength(1);
  });
  it('has nothing to say about an empty month and spends no AI call', async () => {
    const h = harness({ orders: [], costs: [] });
    expect((await reviewMonth('2026-12', h.deps)).status).toBe('empty');
    expect(h.notes).toHaveLength(0);
    expect(h.ai.store.rows).toHaveLength(0);
  });
  it('rejects a bad month', async () => {
    expect((await reviewMonth('nope', harness().deps)).status).toBe('bad_month');
  });
  it('says so when the AI is not connected', async () => {
    const h = harness();
    h.deps.ai = { ...h.deps.ai!, provider: null } as never;
    expect((await reviewMonth('2026-12', h.deps)).status).toBe('not_connected');
    expect(h.notes).toHaveLength(0);
  });
});
