import { describe, expect, it } from 'vitest';
import type { AdPlatformId, PerfRow } from '@/domain/growth/ads-control';
import { createMockAdsClient, type MockAdsClient } from './ads-platform';
import {
  approveOperation,
  collectPerformance,
  emergencyStop,
  enforceCap,
  executeOperation,
  liftStop,
  loadAccount,
  performanceByCampaign,
  proposeOperation,
  rejectOperation,
  type ControlDeps,
  type MetricsStore,
  type OpRow,
  type OpStore,
} from './ads-control';

// Thursday 10 December 2026, 12:00 Bucharest (30-day month would be 30 days; December has 31)
const NOW = new Date('2026-12-10T10:00:00Z');

function opStore(): OpStore & { rows: OpRow[] } {
  const rows: OpRow[] = [];
  return {
    rows,
    async create(o) {
      const row: OpRow = {
        id: `op${rows.length + 1}`,
        status: 'pending',
        error: null,
        approvedBy: null,
        approvedAt: null,
        appliedAt: null,
        createdAt: NOW,
        ...o,
      };
      rows.push(row);
      return row;
    },
    async get(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async transition(id, from, to, patch = {}) {
      const r = rows.find((x) => x.id === id);
      if (!r || r.status !== from) return false;
      Object.assign(r, patch, { status: to });
      return true;
    },
    async pending() {
      return rows.filter((r) => r.status === 'pending');
    },
    async recent(limit) {
      return [...rows].reverse().slice(0, limit);
    },
    async appliedSince(platform, id, since) {
      return rows.filter(
        (r) =>
          r.platform === platform &&
          r.externalCampaignId === id &&
          r.status === 'applied' &&
          r.appliedAt! >= since,
      );
    },
  };
}

function metricsStore(): MetricsStore & { rows: (PerfRow & { platform: AdPlatformId })[] } {
  const rows: (PerfRow & { platform: AdPlatformId })[] = [];
  return {
    rows,
    async replace(platform, from, to, data) {
      for (let i = rows.length - 1; i >= 0; i--)
        if (rows[i]!.platform === platform && rows[i]!.date >= from && rows[i]!.date <= to)
          rows.splice(i, 1);
      rows.push(...data.map((d) => ({ ...d, platform })));
    },
    async spentSince(from) {
      return rows.filter((r) => r.date >= from).reduce((s, r) => s + r.costBani, 0);
    },
    async summary(from) {
      const by = new Map<string, ReturnType<typeof blank>>();
      const blank = (r: (typeof rows)[number]) => ({
        platform: r.platform,
        externalCampaignId: r.externalCampaignId,
        costBani: 0,
        clicks: 0,
        impressions: 0,
        conversions: 0,
        conversionValueBani: 0,
      });
      for (const r of rows.filter((x) => x.date >= from)) {
        const k = `${r.platform}|${r.externalCampaignId}`;
        const s = by.get(k) ?? blank(r);
        s.costBani += r.costBani;
        s.clicks += r.clicks;
        s.impressions += r.impressions;
        s.conversions += r.conversions;
        s.conversionValueBani += r.conversionValueBani;
        by.set(k, s);
      }
      return [...by.values()];
    },
  };
}

function harness(o: { cap?: number; spent?: number } = {}) {
  const google = createMockAdsClient('google_ads', [
    {
      externalId: '1',
      name: 'Search RO',
      status: 'enabled',
      dailyBudgetBani: 5000,
      budgetRef: 'b1',
    },
    { externalId: '2', name: 'PMax RO', status: 'paused', dailyBudgetBani: 8000, budgetRef: 'b2' },
  ]);
  const meta = createMockAdsClient('meta', [
    { externalId: '9', name: 'Meta RO', status: 'enabled', dailyBudgetBani: 3000, budgetRef: null },
  ]);
  const store = opStore();
  const metrics = metricsStore();
  if (o.spent)
    metrics.rows.push({
      platform: 'google_ads',
      externalCampaignId: '1',
      date: '2026-12-05',
      costBani: o.spent,
      clicks: 0,
      impressions: 0,
      conversions: 0,
      conversionValueBani: 0,
    });
  const state = { cap: o.cap ?? 600_000, stopped: false, now: NOW };
  const connected: Partial<Record<AdPlatformId, MockAdsClient>> = { google_ads: google, meta };
  const deps: ControlDeps = {
    now: () => state.now,
    store,
    metrics,
    settings: {
      capBani: async () => state.cap,
      setCapBani: async (v) => void (state.cap = v),
      stopped: async () => state.stopped,
      setStopped: async (v) => void (state.stopped = v),
    },
    clients: async () => connected,
  };
  return { deps, store, metrics, google, meta, state, connected };
}
type H = ReturnType<typeof harness>;

const propose = (
  h: H,
  kind: Parameters<typeof proposeOperation>[0]['kind'],
  id = '1',
  params = {},
  platform: AdPlatformId = 'google_ads',
) =>
  proposeOperation(
    { platform, externalCampaignId: id, kind, params, note: 'x', adminId: 'u1' },
    h.deps,
  );

describe('proposing', () => {
  it('stores a pending proposal and touches no platform', async () => {
    const h = harness();
    const r = await propose(h, 'set_budget', '1', { dailyBudgetBani: 5500 });
    expect(r).toEqual({ status: 'ok', id: 'op1' });
    expect(h.store.rows[0]).toMatchObject({
      status: 'pending',
      kind: 'set_budget',
      campaignName: 'Search RO',
      params: { dailyBudgetBani: 5500, fromBani: 5000 },
    });
    expect(h.google.applied).toHaveLength(0);
  });

  it('refuses what breaks a rule, before anything is stored', async () => {
    const h = harness();
    expect(await propose(h, 'set_budget', '1', { dailyBudgetBani: 6500 })).toEqual({
      status: 'problem',
      problem: 'step_too_large',
    });
    expect(await propose(h, 'pause', '2')).toEqual({
      status: 'problem',
      problem: 'already_paused',
    });
    expect(await propose(h, 'add_negative', '1', { keyword: 'Bad!' })).toEqual({
      status: 'problem',
      problem: 'bad_keyword',
    });
    expect(await propose(h, 'add_negative', '9', { keyword: 'gratis' }, 'meta')).toEqual({
      status: 'problem',
      problem: 'unsupported',
    });
    h.state.cap = 0;
    expect(await propose(h, 'resume', '2')).toEqual({ status: 'problem', problem: 'cap_not_set' });
    expect(h.store.rows).toHaveLength(0);
  });

  it('refuses a resume that does not fit the monthly cap', async () => {
    // spent 10 000, enabled 5 000 + 3 000, +8 000 for the 21 days left (to 31 Dec): 10 000 + 16 000 × 21 = 346 000
    const h = harness({ cap: 340_000, spent: 10_000 });
    expect(await propose(h, 'resume', '2')).toEqual({ status: 'problem', problem: 'cap_exceeded' });
    h.state.cap = 346_000;
    expect(await propose(h, 'resume', '2')).toMatchObject({ status: 'ok' });
  });

  it('does not take the same proposal twice, and knows missing campaigns and platforms', async () => {
    const h = harness();
    expect(await propose(h, 'pause')).toMatchObject({ status: 'ok' });
    expect(await propose(h, 'pause')).toEqual({ status: 'duplicate' });
    expect(await propose(h, 'pause', '777')).toEqual({ status: 'no_campaign' });
    delete h.connected.meta;
    expect(await propose(h, 'pause', '9', {}, 'meta')).toEqual({ status: 'not_connected' });
  });
});

describe('approval runs the change, nothing else does', () => {
  it('an approved proposal is sent once; the platform changes', async () => {
    const h = harness();
    await propose(h, 'pause');
    expect(await approveOperation('op1', 'owner', h.deps)).toEqual({ status: 'applied' });
    expect(h.google.applied.map((a) => [a.kind, a.externalCampaignId])).toEqual([['pause', '1']]);
    expect(h.store.rows[0]).toMatchObject({
      status: 'applied',
      approvedBy: 'owner',
      appliedAt: NOW,
    });
    expect((await loadAccount(h.deps)).campaigns.find((c) => c.externalId === '1')!.status).toBe(
      'paused',
    );
  });

  it('an unapproved (pending or rejected) proposal never runs', async () => {
    const h = harness();
    await propose(h, 'pause');
    expect(await executeOperation('op1', h.deps)).toEqual({ status: 'not_approved' });
    expect(await rejectOperation('op1', h.deps)).toBe('ok');
    expect(await executeOperation('op1', h.deps)).toEqual({ status: 'not_approved' });
    expect(await approveOperation('op1', 'owner', h.deps)).toEqual({ status: 'locked' });
    expect(h.google.applied).toHaveLength(0);
    expect(h.store.rows[0]!.status).toBe('rejected');
  });

  it('a second approval does not run it again', async () => {
    const h = harness();
    await propose(h, 'pause');
    await approveOperation('op1', 'owner', h.deps);
    expect(await approveOperation('op1', 'owner', h.deps)).toEqual({ status: 'locked' });
    expect(await executeOperation('op1', h.deps)).toEqual({ status: 'not_approved' });
    expect(h.google.applied).toHaveLength(1);
    expect(await approveOperation('nope', 'owner', h.deps)).toEqual({ status: 'not_found' });
  });

  it('checks the rules again when it runs: a cap lowered meanwhile stops the raise', async () => {
    const h = harness();
    await propose(h, 'set_budget', '1', { dailyBudgetBani: 6000 });
    h.state.cap = 10_000; // the owner lowered the cap after the proposal
    expect(await approveOperation('op1', 'owner', h.deps)).toEqual({
      status: 'failed',
      error: 'problem:cap_exceeded',
    });
    expect(h.google.applied).toHaveLength(0);
    expect(h.store.rows[0]).toMatchObject({ status: 'failed', error: 'problem:cap_exceeded' });
  });

  it('a platform failure is recorded with its code and not retried', async () => {
    const h = harness();
    await propose(h, 'pause');
    h.google.failNext = 'unavailable';
    expect(await approveOperation('op1', 'owner', h.deps)).toEqual({
      status: 'failed',
      error: 'unavailable',
    });
    expect(await executeOperation('op1', h.deps)).toEqual({ status: 'not_approved' });
    expect(h.google.applied).toHaveLength(0);
  });

  it('sets the budget through the budget reference', async () => {
    const h = harness();
    await propose(h, 'set_budget', '1', { dailyBudgetBani: 5600 });
    await approveOperation('op1', 'owner', h.deps);
    expect(h.google.applied[0]).toMatchObject({
      kind: 'set_budget',
      budgetRef: 'b1',
      params: { dailyBudgetBani: 5600 },
    });
  });

  it('several changes in one day cannot add up to more than 20% of the budget the day began with', async () => {
    const h = harness();
    await propose(h, 'set_budget', '1', { dailyBudgetBani: 6000 });
    await approveOperation('op1', 'owner', h.deps);
    // 5000 → 6000 is applied; 6000 → 6500 would be 30% of the day's base
    expect(await propose(h, 'set_budget', '1', { dailyBudgetBani: 6500 })).toEqual({
      status: 'problem',
      problem: 'step_too_large',
    });
    expect(await propose(h, 'set_budget', '1', { dailyBudgetBani: 6000 })).toMatchObject({
      status: 'ok',
    });
    await rejectOperation('op2', h.deps);
    // the next day the base is the new budget again
    h.state.now = new Date('2026-12-11T10:00:00Z');
    expect(await propose(h, 'set_budget', '1', { dailyBudgetBani: 7200 })).toMatchObject({
      status: 'ok',
    });
  });

  it('adds a negative keyword on Google', async () => {
    const h = harness();
    await propose(h, 'add_negative', '1', { keyword: 'gratis' });
    await approveOperation('op1', 'owner', h.deps);
    expect(h.google.applied[0]).toMatchObject({
      kind: 'add_negative',
      params: { keyword: 'gratis' },
    });
  });

  it('does not let spend go up while another connected platform cannot be read', async () => {
    const h = harness();
    h.meta.snapshot = async () => {
      throw new Error('down');
    };
    expect(await propose(h, 'resume', '2')).toEqual({
      status: 'problem',
      problem: 'account_unavailable',
    });
    expect(await propose(h, 'set_budget', '1', { dailyBudgetBani: 5500 })).toEqual({
      status: 'problem',
      problem: 'account_unavailable',
    });
    // lowering or pausing needs no cap check
    expect(await propose(h, 'set_budget', '1', { dailyBudgetBani: 4500 })).toMatchObject({
      status: 'ok',
    });
    expect(await propose(h, 'pause', '1')).toMatchObject({ status: 'ok' });
  });

  it('does not use an account in another currency', async () => {
    const h = harness();
    h.google.currency = 'EUR';
    const acc = await loadAccount(h.deps);
    expect(acc.platforms).toEqual({ google_ads: 'currency', meta: 'ok' });
    expect(acc.campaigns.map((c) => c.platform)).toEqual(['meta']);
    expect(await propose(h, 'pause')).toEqual({ status: 'not_connected' });
    // Meta is unaffected
    expect(await propose(h, 'pause', '9', {}, 'meta')).toMatchObject({ status: 'ok' });
  });
});

describe('emergency stop and the cap', () => {
  it('pauses everything enabled, records it, and blocks all but pausing', async () => {
    const h = harness();
    expect(await emergencyStop('owner', h.deps)).toEqual({ paused: 2, failed: 0 });
    expect(h.google.applied.map((a) => a.externalCampaignId)).toEqual(['1']);
    expect(h.meta.applied.map((a) => a.externalCampaignId)).toEqual(['9']);
    expect(h.store.rows.map((r) => [r.kind, r.status, r.approvedBy, r.note])).toEqual([
      ['pause', 'applied', 'owner', 'emergency_stop'],
      ['pause', 'applied', 'owner', 'emergency_stop'],
    ]);
    expect(h.state.stopped).toBe(true);
    expect(await propose(h, 'resume', '2')).toEqual({ status: 'problem', problem: 'stopped' });
    expect(await propose(h, 'set_budget', '2', { dailyBudgetBani: 8100 })).toEqual({
      status: 'problem',
      problem: 'stopped',
    });
    await liftStop(h.deps);
    expect(await propose(h, 'resume', '2')).toMatchObject({ status: 'ok' });
  });

  it('counts a failed pause and keeps going', async () => {
    const h = harness();
    h.google.failNext = 'unavailable';
    expect(await emergencyStop('owner', h.deps)).toEqual({ paused: 1, failed: 1 });
    expect(h.store.rows[0]).toMatchObject({ status: 'failed', error: 'pause_failed' });
  });

  it('stops by itself when the month’s spend reaches the cap, once', async () => {
    const h = harness({ cap: 100_000, spent: 100_000 });
    expect(await enforceCap(h.deps)).toBe('stopped');
    expect(h.state.stopped).toBe(true);
    expect(h.store.rows.every((r) => r.note === 'cap_reached' && r.approvedBy === null)).toBe(true);
    expect(await enforceCap(h.deps)).toBe('already_stopped');
    expect(h.google.applied).toHaveLength(1);
  });

  it('does nothing below the cap or without one', async () => {
    const h = harness({ cap: 100_000, spent: 99_999 });
    expect(await enforceCap(h.deps)).toBe('ok');
    h.state.cap = 0;
    expect(await enforceCap(h.deps)).toBe('off');
    expect(h.google.applied).toHaveLength(0);
  });
});

describe('performance', () => {
  const row = (date: string, cost: number, value: number, id = '1'): PerfRow => ({
    externalCampaignId: id,
    date,
    costBani: cost,
    clicks: 10,
    impressions: 100,
    conversions: 1,
    conversionValueBani: value,
  });

  it('stores the last days per platform, replacing instead of duplicating', async () => {
    const h = harness();
    h.google.performanceRows = [row('2026-12-08', 3000, 12_000), row('2026-12-09', 3500, 9000)];
    h.meta.performanceRows = [row('2026-12-09', 2000, 4000, '9')];
    expect(await collectPerformance(h.deps)).toEqual({ rows: 3, failed: [] });
    expect(await collectPerformance(h.deps)).toEqual({ rows: 3, failed: [] });
    expect(h.metrics.rows).toHaveLength(3);
    expect(await h.metrics.spentSince('2026-12-01')).toBe(8500);
  });

  it('reports a platform that fails or is in another currency, and still collects the other', async () => {
    const h = harness();
    h.google.performanceRows = [row('2026-12-09', 3000, 1)];
    h.meta.performanceRows = [row('2026-12-09', 2000, 1, '9')];
    h.meta.currency = 'EUR';
    expect(await collectPerformance(h.deps)).toEqual({ rows: 1, failed: ['meta'] });
    h.connected.google_ads = undefined;
    delete h.connected.google_ads;
    h.connected.meta = {
      ...h.meta,
      currency: 'RON',
      performance: async () => {
        throw new Error('down');
      },
    } as MockAdsClient;
    expect(await collectPerformance(h.deps)).toEqual({ rows: 0, failed: ['meta'] });
  });

  it('summarises per campaign with the ROAS', async () => {
    const h = harness();
    h.google.performanceRows = [row('2026-12-08', 3000, 12_000), row('2026-12-09', 1000, 0)];
    h.meta.performanceRows = [row('2026-12-09', 0, 500, '9')];
    await collectPerformance(h.deps);
    const perf = await performanceByCampaign(h.deps, 7);
    const g = perf.find((p) => p.platform === 'google_ads')!;
    expect(g).toMatchObject({ costBani: 4000, conversionValueBani: 12_000, roas: 300 });
    expect(perf.find((p) => p.platform === 'meta')!.roas).toBeNull();
  });
});
