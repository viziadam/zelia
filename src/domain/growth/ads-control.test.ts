import { describe, expect, it } from 'vitest';
import {
  budgetBounds,
  canMoveOp,
  checkBudgetChange,
  checkCap,
  checkOperation,
  dayBaseBudget,
  decimalToBani,
  isDuplicatePending,
  mayExecute,
  microsToBani,
  opSupported,
  projectedMonthSpend,
  raisesSpend,
  roasPercent,
  type OpContext,
} from './ads-control';

const ctx = (o: Partial<OpContext> = {}): OpContext => ({
  platform: 'google_ads',
  campaign: { status: 'enabled', dailyBudgetBani: 5000 },
  dayBaseBani: 5000,
  capBani: 300_000,
  spentBani: 50_000,
  enabledBudgetsBani: [5000, 3000],
  dayOfMonth: 10,
  daysInMonth: 30,
  stopped: false,
  ...o,
});

describe('daily budget step (±20% per day)', () => {
  it('bounds are 80% and 120% of the day base, never beyond', () => {
    expect(budgetBounds(5000)).toEqual({ min: 4000, max: 6000 });
    expect(budgetBounds(1234)).toEqual({ min: 988, max: 1480 }); // ceil(987.2), floor(1480.8)
    expect(budgetBounds(999)).toEqual({ min: 800, max: 1198 }); // ceil(799.2), floor(1198.8)
  });
  it('accepts the exact edges and refuses one bani beyond', () => {
    expect(checkBudgetChange({ baseBani: 5000, nextBani: 6000 })).toBeNull();
    expect(checkBudgetChange({ baseBani: 5000, nextBani: 4000 })).toBeNull();
    expect(checkBudgetChange({ baseBani: 5000, nextBani: 6001 })).toBe('step_too_large');
    expect(checkBudgetChange({ baseBani: 5000, nextBani: 3999 })).toBe('step_too_large');
  });
  it('refuses a non-integer, too small or too large budget', () => {
    expect(checkBudgetChange({ baseBani: 5000, nextBani: 5000.5 })).toBe('invalid');
    expect(checkBudgetChange({ baseBani: 500, nextBani: 400 })).toBe('invalid');
    expect(checkBudgetChange({ baseBani: 100_000, nextBani: 120_000 })).toBe('invalid');
    expect(checkBudgetChange({ baseBani: 0, nextBani: 1000 })).toBe('invalid');
  });
  it("starts from the day's first applied change, so small steps cannot add up", () => {
    const t = (h: number) => new Date(`2026-12-10T0${h}:00:00Z`);
    expect(dayBaseBudget([], 5000)).toBe(5000);
    expect(
      dayBaseBudget(
        [
          { appliedAt: t(5), fromBani: 5500 },
          { appliedAt: t(2), fromBani: 5000 },
        ],
        6600,
      ),
    ).toBe(5000);
    // 5000 → 6000 earlier today; now 6000 → 6500 would be 30% of the base
    expect(checkBudgetChange({ baseBani: 5000, nextBani: 6500 })).toBe('step_too_large');
  });
});

describe('monthly cap', () => {
  it('projects the spend so far plus the enabled budgets for the remaining days', () => {
    expect(
      projectedMonthSpend({
        spentBani: 50_000,
        enabledBudgetsBani: [5000, 3000],
        dayOfMonth: 10,
        daysInMonth: 30,
      }),
    ).toBe(50_000 + 8000 * 20);
    expect(
      projectedMonthSpend({
        spentBani: 1,
        enabledBudgetsBani: [100],
        dayOfMonth: 30,
        daysInMonth: 30,
      }),
    ).toBe(1);
  });
  const cap = (o: Partial<Parameters<typeof checkCap>[0]> = {}) =>
    checkCap({
      capBani: 300_000,
      spentBani: 50_000,
      enabledBudgetsBani: [5000],
      extraDailyBani: 3000,
      dayOfMonth: 10,
      daysInMonth: 30,
      ...o,
    });
  it('refuses any increase without a cap, once the cap is reached, and when the projection exceeds it', () => {
    expect(cap({ capBani: 0 })).toBe('cap_not_set');
    expect(cap({ spentBani: 300_000 })).toBe('cap_reached');
    expect(cap({ spentBani: 400_000 })).toBe('cap_reached');
    // 50 000 + (5 000 + 3 000) × 20 = 210 000 ≤ 300 000
    expect(cap()).toBeNull();
    // 50 000 + (5 000 + 9 000) × 20 = 330 000 > 300 000
    expect(cap({ extraDailyBani: 9000 })).toBe('cap_exceeded');
    // exactly at the cap is allowed: 50 000 + (5 000 + 7 500) × 20 = 300 000
    expect(cap({ extraDailyBani: 7500 })).toBeNull();
    expect(cap({ extraDailyBani: 7501 })).toBe('cap_exceeded');
  });
});

describe('checkOperation', () => {
  it('lets a pause through always: no cap, stopped, over the cap', () => {
    expect(checkOperation('pause', {}, ctx({ capBani: 0 }))).toBeNull();
    expect(checkOperation('pause', {}, ctx({ stopped: true }))).toBeNull();
    expect(checkOperation('pause', {}, ctx({ spentBani: 999_999 }))).toBeNull();
    expect(
      checkOperation('pause', {}, ctx({ campaign: { status: 'paused', dailyBudgetBani: 5000 } })),
    ).toBe('already_paused');
  });

  it('stops everything but a pause while the emergency stop is on', () => {
    const c = ctx({ stopped: true, campaign: { status: 'paused', dailyBudgetBani: 5000 } });
    expect(checkOperation('resume', {}, c)).toBe('stopped');
    expect(checkOperation('set_budget', { dailyBudgetBani: 5500 }, c)).toBe('stopped');
    expect(checkOperation('add_negative', { keyword: 'gratis' }, c)).toBe('stopped');
  });

  it('resumes only inside the cap and with a known budget', () => {
    const paused = { status: 'paused' as const, dailyBudgetBani: 5000 };
    expect(
      checkOperation('resume', {}, ctx({ campaign: paused, enabledBudgetsBani: [3000] })),
    ).toBeNull();
    expect(checkOperation('resume', {}, ctx({ campaign: paused, capBani: 0 }))).toBe('cap_not_set');
    expect(
      checkOperation(
        'resume',
        {},
        ctx({ campaign: paused, capBani: 60_000, enabledBudgetsBani: [3000] }),
      ),
    ).toBe('cap_exceeded');
    expect(checkOperation('resume', {}, ctx())).toBe('already_enabled');
    expect(
      checkOperation('resume', {}, ctx({ campaign: { status: 'paused', dailyBudgetBani: null } })),
    ).toBe('no_budget');
  });

  it('changes a budget by at most 20% of the day base, and a raise must fit the cap', () => {
    expect(checkOperation('set_budget', { dailyBudgetBani: 6000 }, ctx())).toBeNull();
    expect(checkOperation('set_budget', { dailyBudgetBani: 6001 }, ctx())).toBe('step_too_large');
    expect(checkOperation('set_budget', { dailyBudgetBani: 4000 }, ctx())).toBeNull();
    expect(checkOperation('set_budget', { dailyBudgetBani: 3999 }, ctx())).toBe('step_too_large');
    expect(checkOperation('set_budget', {}, ctx())).toBe('invalid');
    // the raise counts the campaign's own budget once: 50 000 + (3 000 + 6 000) × 20 = 230 000
    expect(
      checkOperation('set_budget', { dailyBudgetBani: 6000 }, ctx({ capBani: 230_000 })),
    ).toBeNull();
    expect(checkOperation('set_budget', { dailyBudgetBani: 6000 }, ctx({ capBani: 229_999 }))).toBe(
      'cap_exceeded',
    );
    expect(checkOperation('set_budget', { dailyBudgetBani: 6000 }, ctx({ capBani: 0 }))).toBe(
      'cap_not_set',
    );
  });

  it('lowers a budget with no cap needed', () => {
    expect(checkOperation('set_budget', { dailyBudgetBani: 4500 }, ctx({ capBani: 0 }))).toBeNull();
  });

  it('adds keywords and negatives only on Google, with a clean keyword', () => {
    expect(checkOperation('add_negative', { keyword: 'gratis' }, ctx())).toBeNull();
    expect(checkOperation('add_negative', { keyword: 'Gratis!' }, ctx())).toBe('bad_keyword');
    expect(checkOperation('add_negative', {}, ctx())).toBe('bad_keyword');
    expect(
      checkOperation('add_keyword', { keyword: 'troler cabină', adGroupId: '123' }, ctx()),
    ).toBeNull();
    expect(checkOperation('add_keyword', { keyword: 'troler cabină' }, ctx())).toBe('bad_ad_group');
    expect(checkOperation('add_negative', { keyword: 'gratis' }, ctx({ platform: 'meta' }))).toBe(
      'unsupported',
    );
  });

  it('knows what Meta can do and what raises spend', () => {
    expect(opSupported('meta', 'pause')).toBe(true);
    expect(opSupported('meta', 'set_budget')).toBe(true);
    expect(opSupported('meta', 'add_keyword')).toBe(false);
    const cur = { status: 'enabled' as const, dailyBudgetBani: 5000 };
    expect(raisesSpend('resume', cur, {})).toBe(true);
    expect(raisesSpend('set_budget', cur, { dailyBudgetBani: 5001 })).toBe(true);
    expect(raisesSpend('set_budget', cur, { dailyBudgetBani: 5000 })).toBe(false);
    expect(raisesSpend('pause', cur, {})).toBe(false);
  });
});

describe('status machine', () => {
  it('moves pending → approved | rejected and approved → applied | failed only', () => {
    expect(canMoveOp('pending', 'approved')).toBe(true);
    expect(canMoveOp('pending', 'rejected')).toBe(true);
    expect(canMoveOp('approved', 'applied')).toBe(true);
    expect(canMoveOp('approved', 'failed')).toBe(true);
    expect(canMoveOp('pending', 'applied')).toBe(false);
    expect(canMoveOp('rejected', 'approved')).toBe(false);
    expect(canMoveOp('applied', 'approved')).toBe(false);
    expect(canMoveOp('failed', 'approved')).toBe(false);
  });
  it('runs an approved operation and nothing else', () => {
    expect(mayExecute('approved')).toBe(true);
    for (const s of ['pending', 'applied', 'failed', 'rejected'] as const)
      expect(mayExecute(s)).toBe(false);
  });
  it('spots a second proposal of the same thing', () => {
    const p = [
      {
        platform: 'google_ads' as const,
        externalCampaignId: '1',
        kind: 'pause' as const,
        params: {},
      },
      {
        platform: 'google_ads' as const,
        externalCampaignId: '1',
        kind: 'add_negative' as const,
        params: { keyword: 'gratis' },
      },
    ];
    expect(isDuplicatePending(p, { ...p[0]! })).toBe(true);
    expect(isDuplicatePending(p, { ...p[0]!, externalCampaignId: '2' })).toBe(false);
    expect(isDuplicatePending(p, { ...p[1]!, params: { keyword: 'second hand' } })).toBe(false);
    expect(isDuplicatePending(p, { ...p[1]! })).toBe(true);
  });
});

describe('performance numbers', () => {
  it('computes ROAS as a whole percent', () => {
    expect(roasPercent(40_000, 10_000)).toBe(400);
    expect(roasPercent(12_345, 10_000)).toBe(123);
    expect(roasPercent(1, 0)).toBeNull();
    expect(roasPercent(0, 500)).toBe(0);
  });
  it('turns micros and decimals into bani', () => {
    expect(microsToBani(12_340_000)).toBe(1234);
    expect(microsToBani(5_000)).toBe(1); // half a ban rounds up
    expect(decimalToBani('12.34')).toBe(1234);
    expect(decimalToBani('12')).toBe(1200);
    expect(decimalToBani('0.5')).toBe(50);
    expect(decimalToBani('1234.567')).toBe(123457);
    expect(decimalToBani(7.1)).toBe(710);
    expect(decimalToBani('abc')).toBeNull();
    expect(decimalToBani(undefined)).toBeNull();
  });
});
