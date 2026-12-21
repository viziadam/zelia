import { describe, expect, it } from 'vitest';
import type { Opportunity } from '@/domain/growth/opportunities';
import type { WeekFacts, WeeklyReport } from '@/domain/growth/weekly-report';
import { testDeps } from '@/server/ai/test-support';
import { generateWeeklyReport, type WeeklyDeps } from './weekly-report';

const facts: WeekFacts = {
  range: { from: '2026-12-14', to: '2026-12-20' },
  kpis: [
    { key: 'clicks', value: 120, previous: 100, deltaPercent: 20 },
    { key: 'impressions', value: null, previous: null, deltaPercent: null },
    { key: 'ctr', value: null, previous: null, deltaPercent: null },
    { key: 'position', value: null, previous: null, deltaPercent: null },
  ],
  applied: [{ type: 'meta_rewrite', count: 2 }],
  outcomes: { improved: 1, neutral: 0, worsened: 0 },
  pending: 4,
  learned: 0,
};
const opp = (key: string, score: number): Opportunity =>
  ({
    key,
    rule: 'near_first_page',
    types: [],
    locale: 'ro',
    url: `/p/${key}`,
    score,
    evidence: {},
  }) as Opportunity;

function setup(ai = testDeps()) {
  const saved: WeeklyReport[] = [];
  const deps: WeeklyDeps = {
    facts: async () => facts,
    opportunities: async () => [1, 2, 3, 4, 5, 6, 7].map((n) => opp(`p${n}`, n * 10)),
    save: async (r) => void saved.push(r),
    ai,
  };
  return { deps, saved, ai };
}
const NOW = new Date('2026-12-21T06:30:00Z');

describe('generateWeeklyReport', () => {
  it('saves the week, a written summary and the five biggest to-dos', async () => {
    const { deps, saved } = setup();
    const out = await generateWeeklyReport(NOW, deps);
    expect(out.narrative).toBe('written');
    expect(saved).toHaveLength(1);
    const r = saved[0]!;
    expect(r.week).toBe('2026-12-21');
    expect(r.narrative).toContain('kattintások nőttek');
    expect(r.todos.map((x) => x.score)).toEqual([70, 60, 50, 40, 30]);
    expect(r.facts).toEqual(facts);
  });

  it('gives the model aggregated numbers only: no page, no address', async () => {
    const { deps, ai } = setup();
    await generateWeeklyReport(NOW, deps);
    const sent = JSON.stringify(ai.provider.calls);
    expect(ai.provider.calls).toHaveLength(1);
    expect(sent).toContain('Organic clicks: 120');
    expect(sent).not.toMatch(/\/p\/p\d/);
  });

  it('still saves the numbers when the month budget is spent', async () => {
    const ai = testDeps();
    ai.settings.budgetMicro = 0;
    const { deps, saved } = setup(ai);
    const out = await generateWeeklyReport(NOW, deps);
    expect(out.narrative).toBe('budget');
    expect(saved[0]!.narrative).toBeNull();
    expect(saved[0]!.facts).toEqual(facts);
  });
});
