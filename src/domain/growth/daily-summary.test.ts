import { describe, expect, it } from 'vitest';
import { limitSentences, summaryFacts } from './daily-summary';
import type { Kpi } from './overview';

const kpi = (over: Partial<Kpi>): Kpi => ({
  key: 'clicks',
  value: 120,
  previous: 100,
  deltaPercent: 20,
  betterWhen: 'up',
  ...over,
});

describe('summaryFacts', () => {
  it('turns KPIs into plain-unit lines with the change', () => {
    const f = summaryFacts(
      [
        kpi({}),
        kpi({ key: 'ctr', value: 312, previous: 280, deltaPercent: 11 }),
        kpi({ key: 'position', value: 850, previous: 910, deltaPercent: -7, betterWhen: 'down' }),
        kpi({ key: 'revenue', value: 1_250_000, previous: null, deltaPercent: null }),
      ],
      3,
      2,
    );
    expect(f.lines).toEqual([
      'clicks: 120 (previous period 100, +20%)',
      'ctr: 3.12% (previous period 2.80%, +11%)',
      'position (lower is better): 8.5 (previous period 9.1, -7%)',
      'revenue: 12500 RON (previous period n/a)',
    ]);
    expect(f.pendingRecommendations).toBe(3);
    expect(f.appliedLast7Days).toBe(2);
  });
  it('unknown values are n/a, never a made-up zero', () => {
    expect(
      summaryFacts([kpi({ value: null, previous: null, deltaPercent: null })], 0, 0).lines[0],
    ).toBe('clicks: n/a (previous period n/a)');
  });
});

describe('limitSentences', () => {
  it('keeps at most five sentences', () => {
    const text = 'A. B! C? D. E. F. G.';
    expect(limitSentences(text)).toBe('A. B! C? D. E.');
    expect(limitSentences('Egy. Kettő.')).toBe('Egy. Kettő.');
    expect(limitSentences('   ')).toBe('');
  });
});
