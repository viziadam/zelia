import { describe, expect, it } from 'vitest';
import {
  ANOMALY_DEFAULTS,
  evaluateAnomalies,
  type AnomalyInput,
  type AnomalyRule,
} from './anomalies';

const quiet: AnomalyInput = {
  clicks: { current: 100, previous: 100 },
  cwv: { current: {}, previous: {}, samples: 0 },
  indexedPages: { current: null, previous: null },
  merchantErrors: null,
  feedProblems: null,
  campaigns: [],
};
const run = (patch: Partial<AnomalyInput>) =>
  evaluateAnomalies({ ...quiet, ...patch }, ANOMALY_DEFAULTS);
const rules = (patch: Partial<AnomalyInput>): AnomalyRule[] => run(patch).map((a) => a.rule);

describe('organic clicks', () => {
  it('flags a drop of 30 % or more against the previous 7 days', () => {
    const [a] = run({ clicks: { current: 70, previous: 100 } });
    expect(a).toMatchObject({ rule: 'clicks_drop', severity: 'warning' });
    expect(a!.data).toMatchObject({ current: 70, previous: 100, percent: 30 });
  });
  it('is critical from 50 %', () => {
    expect(run({ clicks: { current: 40, previous: 100 } })[0]).toMatchObject({
      severity: 'critical',
    });
  });
  it('stays quiet for a smaller drop, a rise, or too little traffic to judge', () => {
    expect(rules({ clicks: { current: 71, previous: 100 } })).toEqual([]);
    expect(rules({ clicks: { current: 300, previous: 100 } })).toEqual([]);
    // 5 -> 1 is -80 %, but the previous period is below the minimum.
    expect(rules({ clicks: { current: 1, previous: 5 } })).toEqual([]);
  });
});

describe('indexed pages', () => {
  it('flags a fall of 10 % or more', () => {
    const [a] = run({ indexedPages: { current: 80, previous: 100 } });
    expect(a).toMatchObject({ rule: 'indexed_drop', severity: 'warning' });
    expect(a!.data).toMatchObject({ current: 80, previous: 100, percent: 20 });
  });
  it('is quiet without data, for a small site, or a small fall', () => {
    expect(rules({ indexedPages: { current: null, previous: 100 } })).toEqual([]);
    expect(rules({ indexedPages: { current: 5, previous: 10 } })).toEqual([]);
    expect(rules({ indexedPages: { current: 95, previous: 100 } })).toEqual([]);
  });
});

describe('Core Web Vitals', () => {
  const cwv = (c: AnomalyInput['cwv']['current'], p: AnomalyInput['cwv']['previous']) => ({
    cwv: { current: c, previous: p, samples: 200 },
  });
  it('flags a metric whose rating got worse', () => {
    const [a] = run(cwv({ LCP: 3000 }, { LCP: 2000 }));
    expect(a).toMatchObject({ rule: 'cwv_worse', severity: 'warning' });
    expect(a!.data).toMatchObject({ metric: 'LCP', rating: 'needs-improvement' });
  });
  it('is critical when the new rating is poor', () => {
    expect(run(cwv({ INP: 600 }, { INP: 150 }))[0]).toMatchObject({ severity: 'critical' });
  });
  it('is quiet when the rating is the same or better, or there are too few samples', () => {
    expect(rules(cwv({ LCP: 2400 }, { LCP: 1800 }))).toEqual([]);
    expect(rules(cwv({ LCP: 1500 }, { LCP: 3000 }))).toEqual([]);
    expect(
      rules({ cwv: { current: { LCP: 5000 }, previous: { LCP: 1000 }, samples: 10 } }),
    ).toEqual([]);
    expect(rules(cwv({ LCP: 5000 }, {}))).toEqual([]);
  });
});

describe('Merchant and feed', () => {
  it('flags Merchant Center errors', () => {
    const [a] = run({ merchantErrors: 3 });
    expect(a).toMatchObject({ rule: 'merchant_errors', severity: 'warning' });
    expect(a!.data).toMatchObject({ count: 3 });
    expect(rules({ merchantErrors: 0 })).toEqual([]);
    expect(rules({ merchantErrors: null })).toEqual([]);
  });
  it('flags products kept out of the feed', () => {
    expect(run({ feedProblems: 4 })[0]).toMatchObject({ rule: 'feed_problems' });
    expect(rules({ feedProblems: 0 })).toEqual([]);
  });
});

describe('campaign ROAS', () => {
  it('flags a campaign whose revenue per spend is below the threshold', () => {
    const [a] = run({
      campaigns: [
        { name: 'Winter', spendBani: 20_000, revenueBani: 30_000 }, // 1.5 < 2.0
        { name: 'Good', spendBani: 20_000, revenueBani: 60_000 },
        { name: 'Tiny', spendBani: 500, revenueBani: 0 }, // below the minimum spend
      ],
    });
    expect(a).toMatchObject({ rule: 'campaign_roas' });
    expect(a!.data).toMatchObject({ name: 'Winter', roasPercent: 150 });
    expect(
      run({ campaigns: [{ name: 'x', spendBani: 20_000, revenueBani: 30_000 }] }),
    ).toHaveLength(1);
  });
});

describe('ordering', () => {
  it('lists critical findings first', () => {
    const out = run({
      merchantErrors: 2,
      clicks: { current: 10, previous: 100 },
    });
    expect(out.map((a) => a.rule)).toEqual(['clicks_drop', 'merchant_errors']);
  });
});
