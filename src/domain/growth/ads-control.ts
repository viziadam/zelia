/**
 * Ad controls (S9.8): the few changes the shop may make on a running Google Ads / Meta campaign, and the rules
 * that keep them safe. Pure. A change is only ever a proposal until the owner approves it; spending can only go
 * up while a monthly cap is set and not exhausted, one change moves a daily budget by at most 20% of what it was
 * at the start of the day, and pausing is always allowed (it can only reduce spend), also during the emergency stop.
 */
import { normalizeKeyword, type MatchType } from './ads';

export const AD_PLATFORM_IDS = ['google_ads', 'meta'] as const;
export type AdPlatformId = (typeof AD_PLATFORM_IDS)[number];
export const isAdPlatformId = (v: unknown): v is AdPlatformId =>
  AD_PLATFORM_IDS.includes(v as AdPlatformId);

export const OP_KINDS = ['pause', 'resume', 'set_budget', 'add_keyword', 'add_negative'] as const;
export type OpKind = (typeof OP_KINDS)[number];
export const isOpKind = (v: unknown): v is OpKind => OP_KINDS.includes(v as OpKind);

export const OP_STATUSES = ['pending', 'approved', 'applied', 'failed', 'rejected'] as const;
export type OpStatus = (typeof OP_STATUSES)[number];

export type OpParams = {
  /** set_budget: the new daily budget in bani. */
  dailyBudgetBani?: number;
  /** add_keyword / add_negative. */
  keyword?: string;
  match?: MatchType;
  /** add_keyword: the ad group the keyword goes to (Google only). */
  adGroupId?: string;
  /** set_budget: the budget before the change, kept for the day's 20% base. */
  fromBani?: number;
};

export type AdCampaignState = {
  status: 'enabled' | 'paused';
  dailyBudgetBani: number | null;
};

/** Meta has no keywords; everything else works on both. */
export const opSupported = (platform: AdPlatformId, kind: OpKind): boolean =>
  platform === 'google_ads' || (kind !== 'add_keyword' && kind !== 'add_negative');

/** Whether an operation can raise spend (resume, or a bigger budget). */
export const raisesSpend = (kind: OpKind, current: AdCampaignState, params: OpParams): boolean =>
  kind === 'resume' ||
  (kind === 'set_budget' &&
    params.dailyBudgetBani !== undefined &&
    params.dailyBudgetBani > (current.dailyBudgetBani ?? 0));

// ---- the daily budget step ------------------------------------------------------------------------------------

export const BUDGET_STEP_PERCENT = 20;
export const BUDGET_MIN_BANI = 500;
export const BUDGET_MAX_BANI = 100_000;

/** What a budget may be moved to when the day began at `baseBani`: ±20%, rounded so the limit is never exceeded. */
export function budgetBounds(baseBani: number): { min: number; max: number } {
  return {
    min: Math.ceil((baseBani * (100 - BUDGET_STEP_PERCENT)) / 100),
    max: Math.floor((baseBani * (100 + BUDGET_STEP_PERCENT)) / 100),
  };
}

export type BudgetProblem = 'invalid' | 'step_too_large';

export function checkBudgetChange(a: { baseBani: number; nextBani: number }): BudgetProblem | null {
  if (
    !Number.isInteger(a.nextBani) ||
    a.nextBani < BUDGET_MIN_BANI ||
    a.nextBani > BUDGET_MAX_BANI ||
    !Number.isInteger(a.baseBani) ||
    a.baseBani <= 0
  )
    return 'invalid';
  const { min, max } = budgetBounds(a.baseBani);
  return a.nextBani < min || a.nextBani > max ? 'step_too_large' : null;
}

/**
 * The budget at the start of the day: the "before" value of the day's first applied change of the campaign, else
 * the current budget. Several small changes in one day therefore cannot add up to more than 20%.
 */
export function dayBaseBudget(
  appliedToday: readonly { appliedAt: Date; fromBani: number }[],
  currentBani: number,
): number {
  const first = [...appliedToday].sort((a, b) => a.appliedAt.getTime() - b.appliedAt.getTime())[0];
  return first ? first.fromBani : currentBani;
}

// ---- the monthly cap ------------------------------------------------------------------------------------------

export type CapProblem = 'cap_not_set' | 'cap_reached' | 'cap_exceeded';

/** Spend so far this month plus the enabled budgets for the days still to come (today is already in the spend). */
export function projectedMonthSpend(a: {
  spentBani: number;
  enabledBudgetsBani: readonly number[];
  dayOfMonth: number;
  daysInMonth: number;
}): number {
  const daily = a.enabledBudgetsBani.reduce((s, b) => s + b, 0);
  return a.spentBani + daily * Math.max(0, a.daysInMonth - a.dayOfMonth);
}

/**
 * Whether spend may go up by `extraDailyBani` a day. Without a cap nothing may; once the spend has reached the
 * cap nothing may; and the projection with the extra budget must stay within the cap.
 */
export function checkCap(a: {
  capBani: number;
  spentBani: number;
  enabledBudgetsBani: readonly number[];
  extraDailyBani: number;
  dayOfMonth: number;
  daysInMonth: number;
}): CapProblem | null {
  if (!(a.capBani > 0)) return 'cap_not_set';
  if (a.spentBani >= a.capBani) return 'cap_reached';
  const projected = projectedMonthSpend({
    spentBani: a.spentBani,
    enabledBudgetsBani: [...a.enabledBudgetsBani, a.extraDailyBani],
    dayOfMonth: a.dayOfMonth,
    daysInMonth: a.daysInMonth,
  });
  return projected > a.capBani ? 'cap_exceeded' : null;
}

// ---- one operation --------------------------------------------------------------------------------------------

export type OpProblem =
  | 'unsupported'
  | 'bad_keyword'
  | 'bad_ad_group'
  | 'already_paused'
  | 'already_enabled'
  | 'no_budget'
  /** A connected platform did not answer or is in another currency, so the cap cannot be checked. */
  | 'account_unavailable'
  | BudgetProblem
  | CapProblem
  | 'stopped';

export type OpContext = {
  platform: AdPlatformId;
  campaign: AdCampaignState;
  /** The budget the 20% rule starts from (see `dayBaseBudget`). */
  dayBaseBani: number;
  capBani: number;
  spentBani: number;
  /** Budgets of all enabled campaigns, this one included when it is enabled. */
  enabledBudgetsBani: readonly number[];
  dayOfMonth: number;
  daysInMonth: number;
  /** The emergency stop: only pausing is allowed. */
  stopped: boolean;
};

const AD_GROUP_ID = /^\d{1,20}$/;

/** The first rule an operation breaks, or null. Used when it is proposed and again right before it runs. */
export function checkOperation(kind: OpKind, params: OpParams, ctx: OpContext): OpProblem | null {
  if (!opSupported(ctx.platform, kind)) return 'unsupported';
  if (kind === 'pause') return ctx.campaign.status === 'paused' ? 'already_paused' : null;
  if (ctx.stopped) return 'stopped';
  if (kind === 'add_keyword' || kind === 'add_negative') {
    if (!params.keyword || normalizeKeyword(params.keyword) !== params.keyword)
      return 'bad_keyword';
    if (kind === 'add_keyword' && !AD_GROUP_ID.test(params.adGroupId ?? '')) return 'bad_ad_group';
    return null;
  }
  if (kind === 'resume') {
    if (ctx.campaign.status === 'enabled') return 'already_enabled';
    if (ctx.campaign.dailyBudgetBani === null) return 'no_budget';
    return checkCap({ ...ctx, extraDailyBani: ctx.campaign.dailyBudgetBani });
  }
  // set_budget
  const next = params.dailyBudgetBani;
  if (next === undefined) return 'invalid';
  const step = checkBudgetChange({ baseBani: ctx.dayBaseBani, nextBani: next });
  if (step) return step;
  const current = ctx.campaign.dailyBudgetBani ?? 0;
  if (next > current) {
    // the campaign's own current budget is already among the enabled ones when it runs
    const others =
      ctx.campaign.status === 'enabled'
        ? removeOne(ctx.enabledBudgetsBani, current)
        : ctx.enabledBudgetsBani;
    return checkCap({ ...ctx, enabledBudgetsBani: others, extraDailyBani: next });
  }
  return null;
}

function removeOne(list: readonly number[], value: number): number[] {
  const i = list.indexOf(value);
  return i < 0 ? [...list] : [...list.slice(0, i), ...list.slice(i + 1)];
}

// ---- status ---------------------------------------------------------------------------------------------------

/** pending → approved | rejected; approved → applied | failed. Nothing else moves. */
const NEXT: Record<OpStatus, readonly OpStatus[]> = {
  pending: ['approved', 'rejected'],
  approved: ['applied', 'failed'],
  applied: [],
  failed: [],
  rejected: [],
};
export const canMoveOp = (from: OpStatus, to: OpStatus): boolean => NEXT[from].includes(to);

/** Only an approved operation may be sent to a platform. */
export const mayExecute = (status: OpStatus): boolean => status === 'approved';

/** The same kind on the same campaign still waiting: no second proposal of it. */
export const isDuplicatePending = (
  pending: readonly {
    platform: AdPlatformId;
    externalCampaignId: string;
    kind: OpKind;
    params: OpParams;
  }[],
  next: { platform: AdPlatformId; externalCampaignId: string; kind: OpKind; params: OpParams },
): boolean =>
  pending.some(
    (p) =>
      p.platform === next.platform &&
      p.externalCampaignId === next.externalCampaignId &&
      p.kind === next.kind &&
      (next.kind === 'add_keyword' || next.kind === 'add_negative'
        ? p.params.keyword === next.params.keyword
        : true),
  );

// ---- performance ----------------------------------------------------------------------------------------------

export type PerfRow = {
  externalCampaignId: string;
  /** YYYY-MM-DD */
  date: string;
  costBani: number;
  clicks: number;
  impressions: number;
  conversions: number;
  conversionValueBani: number;
};

/** Return on ad spend as a whole percent (400 = 4.00×); null without any cost. */
export const roasPercent = (valueBani: number, costBani: number): number | null =>
  costBani > 0 ? Math.round((valueBani * 100) / costBani) : null;

/** Micros of the account currency (Google) to bani, rounded. */
export const microsToBani = (micros: number): number => Math.round(micros / 10_000);

/** "12.34" (a decimal amount as Meta and Google write it) to bani; null when it is not an amount. */
export function decimalToBani(raw: unknown): number | null {
  const s = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const m = /^(-?\d+)(?:\.(\d{1,}))?$/.exec(s);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = Number((m[2] ?? '0').padEnd(3, '0').slice(0, 3));
  const bani = Math.abs(whole) * 100 + Math.round(frac / 10);
  return whole < 0 || s.startsWith('-') ? -bani : bani;
}
