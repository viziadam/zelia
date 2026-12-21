/**
 * The monthly marketing strategy (S9.5): the shape of the AI's plan, its validation, and how an approved plan breaks
 * down into campaigns and content ideas. Pure: no I/O, no AI.
 */
import { CAMPAIGN_CHANNELS, CAMPAIGN_GOALS, utmCampaignSlug } from './campaign';
import { addDays } from './calendar';

export const PLAN_STATUSES = ['draft', 'approved', 'rejected'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
const NEXT: Record<PlanStatus, readonly PlanStatus[]> = {
  draft: ['approved', 'rejected'],
  approved: [],
  rejected: [],
};
export const canMovePlan = (from: PlanStatus, to: PlanStatus): boolean => NEXT[from].includes(to);

/** What a goal is measured in. Whole numbers only: revenue in RON, the rest as counts or percent. */
export const GOAL_METRICS = [
  'revenue_ron',
  'orders',
  'new_customers',
  'repeat_percent',
  'subscribers',
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export type PlanGoal = { metric: GoalMetric; target: number; note: string };
export type PlanChannel = { channel: string; sharePercent: number; note: string };
export type PlanCampaign = {
  name: string;
  goal: string;
  startAt: string;
  endAt: string;
  channels: string[];
  budgetRon: number;
  rationale: string;
};
export type PlanWeek = { week: number; focus: string };
export type StrategyPlan = {
  goals: PlanGoal[];
  channels: PlanChannel[];
  campaigns: PlanCampaign[];
  budgetRon: number;
  budgetNote: string;
  weekly: PlanWeek[];
};

export const GOAL_COUNT = { min: 2, max: 3 } as const;
export const CAMPAIGN_COUNT = { min: 4, max: 8 } as const;

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const monthStart = (month: string): string => `${month}-01`;
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return addDays(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
}
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Why a plan cannot be approved as it is (codes, shown as translated messages); empty when it can. */
export function planIssues(plan: StrategyPlan, month: string): string[] {
  const issues: string[] = [];
  if (plan.goals.length < GOAL_COUNT.min || plan.goals.length > GOAL_COUNT.max)
    issues.push('goals_count');
  if (plan.goals.some((g) => !Number.isInteger(g.target) || g.target <= 0))
    issues.push('goal_target');
  if (plan.campaigns.length < CAMPAIGN_COUNT.min || plan.campaigns.length > CAMPAIGN_COUNT.max)
    issues.push('campaigns_count');
  const from = monthStart(month);
  const to = monthEnd(month);
  for (const c of plan.campaigns) {
    if (!c.name.trim()) issues.push('campaign_name');
    if (!(CAMPAIGN_GOALS as readonly string[]).includes(c.goal)) issues.push('campaign_goal');
    if (c.startAt < from || c.endAt > to || c.endAt < c.startAt) issues.push('campaign_dates');
    if (
      !c.channels.length ||
      c.channels.some((x) => !(CAMPAIGN_CHANNELS as readonly string[]).includes(x))
    )
      issues.push('campaign_channels');
    if (!Number.isInteger(c.budgetRon) || c.budgetRon < 0) issues.push('campaign_budget');
  }
  if (!Number.isInteger(plan.budgetRon) || plan.budgetRon < 0) issues.push('budget');
  const spent = plan.campaigns.reduce(
    (s, c) => s + (Number.isInteger(c.budgetRon) ? c.budgetRon : 0),
    0,
  );
  if (spent > plan.budgetRon) issues.push('budget_exceeded');
  const share = plan.channels.reduce((s, c) => s + c.sharePercent, 0);
  if (
    plan.channels.some((c) => !(CAMPAIGN_CHANNELS as readonly string[]).includes(c.channel)) ||
    share > 100
  )
    issues.push('channel_share');
  return [...new Set(issues)];
}

export type CampaignSpec = {
  name: string;
  goal: string;
  startAt: string;
  endAt: string;
  channels: string[];
  budgetBani: number | null;
  utmCampaign: string;
};

/** The campaigns an approved plan breaks down into (draft campaigns; the owner moves them on). */
export function planToCampaigns(plan: StrategyPlan): CampaignSpec[] {
  return plan.campaigns.map((c) => ({
    name: c.name.trim(),
    goal: c.goal,
    startAt: c.startAt,
    endAt: c.endAt,
    channels: [...new Set(c.channels)],
    budgetBani: c.budgetRon > 0 ? c.budgetRon * 100 : null,
    utmCampaign: utmCampaignSlug(c.name, c.startAt),
  }));
}

export type ContentIdea = {
  /** Index of the campaign in the plan. */
  campaignIndex: number;
  channel: string;
  title: string;
  plannedOn: string;
};

/**
 * The content ideas of a campaign: one e-mail on the first day, two posts per social channel (first and middle
 * day), one ad set on the first day. They are ideas, not texts: S9.6 turns them into drafts.
 */
export function planToContentIdeas(plan: StrategyPlan): ContentIdea[] {
  const out: ContentIdea[] = [];
  plan.campaigns.forEach((c, campaignIndex) => {
    const span = Math.max(
      0,
      Math.round(
        (Date.parse(`${c.endAt}T00:00:00Z`) - Date.parse(`${c.startAt}T00:00:00Z`)) / 86_400_000,
      ),
    );
    const mid = addDays(c.startAt, Math.floor(span / 2));
    for (const channel of [...new Set(c.channels)]) {
      const days =
        channel === 'social_fb' || channel === 'social_ig'
          ? [...new Set([c.startAt, mid])]
          : [c.startAt];
      for (const plannedOn of days)
        out.push({ campaignIndex, channel, title: `${c.name}`, plannedOn });
    }
  });
  return out.sort(
    (a, b) => a.plannedOn.localeCompare(b.plannedOn) || a.campaignIndex - b.campaignIndex,
  );
}

/** The editable part of the plan as the owner sends it back: a row per campaign idea. */
export type PlanEdit = {
  include: boolean;
  name: string;
  startAt: string;
  endAt: string;
  budgetRon: string;
};

/** Applies the owner's edits: dropped ideas go, the rest keep the AI's channels and goal. */
export function applyEdits(
  plan: StrategyPlan,
  edits: readonly PlanEdit[],
  budgetRon: string,
): { plan: StrategyPlan; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const kept: PlanCampaign[] = [];
  plan.campaigns.forEach((c, i) => {
    const e = edits[i];
    if (!e || !e.include) return;
    const b = e.budgetRon.trim() === '' ? 0 : Number(e.budgetRon.trim());
    if (!Number.isInteger(b) || b < 0) errors[`budget_${i}`] = 'invalid';
    kept.push({ ...c, name: e.name.trim(), startAt: e.startAt, endAt: e.endAt, budgetRon: b });
  });
  const total = budgetRon.trim() === '' ? plan.budgetRon : Number(budgetRon.trim());
  if (!Number.isInteger(total) || total < 0) errors.budget = 'invalid';
  return {
    plan: {
      ...plan,
      campaigns: kept,
      budgetRon: Number.isInteger(total) && total >= 0 ? total : plan.budgetRon,
    },
    errors,
  };
}
