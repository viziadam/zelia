import { describe, expect, it } from 'vitest';
import {
  applyEdits,
  canMovePlan,
  monthEnd,
  planIssues,
  planToCampaigns,
  planToContentIdeas,
  previousMonth,
  type StrategyPlan,
} from './strategy';

const camp = (over: Partial<StrategyPlan['campaigns'][number]> = {}) => ({
  name: 'Spring refresh',
  goal: 'sales',
  startAt: '2027-03-02',
  endAt: '2027-03-08',
  channels: ['email', 'social_ig'],
  budgetRon: 200,
  rationale: 'because',
  ...over,
});
const plan = (over: Partial<StrategyPlan> = {}): StrategyPlan => ({
  goals: [
    { metric: 'revenue_ron', target: 40000, note: '' },
    { metric: 'orders', target: 120, note: '' },
  ],
  channels: [
    { channel: 'email', sharePercent: 40, note: '' },
    { channel: 'social_ig', sharePercent: 60, note: '' },
  ],
  campaigns: [camp(), camp({ name: 'B' }), camp({ name: 'C' }), camp({ name: 'D' })],
  budgetRon: 1000,
  budgetNote: '',
  weekly: [{ week: 1, focus: 'x' }],
  ...over,
});

describe('months', () => {
  it('finds the end of a month and the previous one', () => {
    expect(monthEnd('2027-02')).toBe('2027-02-28');
    expect(monthEnd('2028-02')).toBe('2028-02-29');
    expect(monthEnd('2026-12')).toBe('2026-12-31');
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2027-03')).toBe('2027-02');
  });
});

describe('plan status', () => {
  it('moves from draft only', () => {
    expect(canMovePlan('draft', 'approved')).toBe(true);
    expect(canMovePlan('draft', 'rejected')).toBe(true);
    expect(canMovePlan('approved', 'draft')).toBe(false);
    expect(canMovePlan('rejected', 'approved')).toBe(false);
  });
});

describe('planIssues', () => {
  it('accepts a sound plan', () => {
    expect(planIssues(plan(), '2027-03')).toEqual([]);
  });
  it('needs 2–3 goals and 4–8 campaigns', () => {
    expect(planIssues(plan({ goals: [plan().goals[0]!] }), '2027-03')).toContain('goals_count');
    expect(planIssues(plan({ campaigns: [camp()] }), '2027-03')).toContain('campaigns_count');
    expect(
      planIssues(plan({ campaigns: Array.from({ length: 9 }, () => camp()) }), '2027-03'),
    ).toContain('campaigns_count');
  });
  it('wants whole-number, positive goal targets', () => {
    const g = [
      { metric: 'orders' as const, target: 0, note: '' },
      { metric: 'revenue_ron' as const, target: 10.5, note: '' },
    ];
    expect(planIssues(plan({ goals: g }), '2027-03')).toContain('goal_target');
  });
  it('keeps campaigns inside the month and in order', () => {
    const bad = plan({ campaigns: [camp({ startAt: '2027-02-27' }), camp(), camp(), camp()] });
    expect(planIssues(bad, '2027-03')).toContain('campaign_dates');
    const rev = plan({ campaigns: [camp({ endAt: '2027-03-01' }), camp(), camp(), camp()] });
    expect(planIssues(rev, '2027-03')).toContain('campaign_dates');
    const over = plan({ campaigns: [camp({ endAt: '2027-04-01' }), camp(), camp(), camp()] });
    expect(planIssues(over, '2027-03')).toContain('campaign_dates');
  });
  it('rejects unknown channels and goals', () => {
    const p = plan({ campaigns: [camp({ channels: ['tiktok'] }), camp(), camp(), camp()] });
    expect(planIssues(p, '2027-03')).toContain('campaign_channels');
    const g = plan({ campaigns: [camp({ goal: 'fame' }), camp(), camp(), camp()] });
    expect(planIssues(g, '2027-03')).toContain('campaign_goal');
  });
  it('keeps the campaign budgets within the total and the shares within 100 %', () => {
    expect(planIssues(plan({ budgetRon: 700 }), '2027-03')).toContain('budget_exceeded');
    expect(planIssues(plan({ budgetRon: 800 }), '2027-03')).not.toContain('budget_exceeded');
    const sh = plan({ channels: [{ channel: 'email', sharePercent: 120, note: '' }] });
    expect(planIssues(sh, '2027-03')).toContain('channel_share');
  });
});

describe('breaking the plan down', () => {
  it('turns campaign ideas into draft campaign specs with UTM names and bani budgets', () => {
    const [first] = planToCampaigns(plan());
    expect(first).toMatchObject({
      name: 'Spring refresh',
      budgetBani: 20_000,
      utmCampaign: 'spring-refresh-2027-03',
      channels: ['email', 'social_ig'],
    });
    expect(
      planToCampaigns(plan({ campaigns: [camp({ budgetRon: 0 }), camp(), camp(), camp()] }))[0]!
        .budgetBani,
    ).toBeNull();
  });
  it('plans one e-mail and two posts per social channel, one ad set per ad channel', () => {
    const ideas = planToContentIdeas(
      plan({
        campaigns: [
          camp({ channels: ['email', 'social_fb', 'social_ig', 'ads_google'] }),
          camp(),
          camp(),
          camp(),
        ],
      }),
    ).filter((i) => i.campaignIndex === 0);
    const by = (c: string) => ideas.filter((i) => i.channel === c);
    expect(by('email')).toHaveLength(1);
    expect(by('social_fb')).toHaveLength(2);
    expect(by('social_ig')).toHaveLength(2);
    expect(by('ads_google')).toHaveLength(1);
    expect(by('social_fb').map((i) => i.plannedOn)).toEqual(['2027-03-02', '2027-03-05']);
  });
  it('a one-day campaign plans a single post per channel', () => {
    const ideas = planToContentIdeas(
      plan({
        campaigns: [camp({ endAt: '2027-03-02', channels: ['social_ig'] }), camp(), camp(), camp()],
      }),
    ).filter((i) => i.campaignIndex === 0);
    expect(ideas).toHaveLength(1);
  });
});

describe('applyEdits', () => {
  const edits = (include: boolean[]) =>
    include.map((i, k) => ({
      include: i,
      name: `n${k}`,
      startAt: '2027-03-03',
      endAt: '2027-03-09',
      budgetRon: '50',
    }));
  it('drops unticked ideas and applies the typed values', () => {
    const r = applyEdits(plan(), edits([true, false, true, true]), '600');
    expect(r.errors).toEqual({});
    expect(r.plan.campaigns.map((c) => c.name)).toEqual(['n0', 'n2', 'n3']);
    expect(r.plan.campaigns[0]).toMatchObject({ budgetRon: 50, startAt: '2027-03-03' });
    expect(r.plan.budgetRon).toBe(600);
  });
  it('flags a bad budget and keeps the old total', () => {
    const e = edits([true, true, true, true]);
    e[1]!.budgetRon = 'abc';
    const r = applyEdits(plan(), e, '-5');
    expect(r.errors).toMatchObject({ budget_1: 'invalid', budget: 'invalid' });
    expect(r.plan.budgetRon).toBe(1000);
  });
  it('an empty total keeps the plan total', () => {
    expect(applyEdits(plan(), edits([true, true, true, true]), '').plan.budgetRon).toBe(1000);
  });
});
