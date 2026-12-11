import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOYALTY_CONFIG,
  availableAtFor,
  checkAdjustment,
  checkRedeem,
  effectiveRedeem,
  expiresAtFor,
  ledgerState,
  loyaltyConfigFrom,
  orderReversal,
  pointsEarned,
  redeemLimits,
  type LedgerEntry,
} from './loyalty';

const cfg = { ...DEFAULT_LOYALTY_CONFIG, enabled: true };
const d = (s: string) => new Date(`${s}T12:00:00Z`);
const entry = (e: Partial<LedgerEntry> & Pick<LedgerEntry, 'type' | 'points'>): LedgerEntry => ({
  orderId: null,
  availableAt: null,
  expiresAt: null,
  createdAt: d('2026-01-01'),
  ...e,
});

describe('config', () => {
  it('reads settings with safe fallbacks', () => {
    expect(loyaltyConfigFrom({})).toEqual({ ...DEFAULT_LOYALTY_CONFIG, enabled: false });
    expect(
      loyaltyConfigFrom({
        'loyalty.enabled': true,
        'loyalty.earnBps': 300,
        'loyalty.holdDays': -1,
      }),
    ).toMatchObject({ enabled: true, earnBps: 300, holdDays: 14 });
  });
});

describe('earning', () => {
  it('earns 2% of the paid total in points of 0.10 RON, rounded down', () => {
    expect(pointsEarned(24_999, cfg)).toBe(49); // 249.99 lei -> 4.9998 lei -> 49 points
    expect(pointsEarned(100_000, cfg)).toBe(200);
    expect(pointsEarned(0, cfg)).toBe(0);
    expect(pointsEarned(100_000, { ...cfg, enabled: false })).toBe(0);
  });
  it('release is the delivery plus the hold period; expiry counts calendar months', () => {
    expect(availableAtFor(d('2026-03-01'), cfg)).toEqual(d('2026-03-15'));
    expect(expiresAtFor(d('2026-01-31'), { ...cfg, expiryMonths: 1 })).toEqual(d('2026-02-28'));
    expect(expiresAtFor(d('2026-03-15'), cfg)).toEqual(d('2027-03-15'));
    expect(expiresAtFor(d('2026-03-15'), { ...cfg, expiryMonths: 0 })).toBeNull();
  });
});

describe('redeeming', () => {
  it('is limited by the balance, the cart share and the minimum', () => {
    // 200 lei goods, 50% -> 100 lei -> 1000 points at most
    expect(redeemLimits(20_000, 5000, cfg).maxPoints).toBe(1000);
    expect(redeemLimits(20_000, 400, cfg).maxPoints).toBe(400);
    expect(redeemLimits(20_000, 99, cfg).maxPoints).toBe(0);
    expect(redeemLimits(0, 500, cfg).maxPoints).toBe(0);
    expect(redeemLimits(20_000, 500, { ...cfg, enabled: false }).maxPoints).toBe(0);
  });
  it('checks a request and prices it in bani', () => {
    expect(checkRedeem(300, 20_000, 500, cfg)).toEqual({
      ok: true,
      points: 300,
      discountBani: 3000,
    });
    expect(checkRedeem(0, 20_000, 500, cfg)).toEqual({ ok: true, points: 0, discountBani: 0 });
    expect(checkRedeem(50, 20_000, 500, cfg)).toEqual({ ok: false, reason: 'below_minimum' });
    expect(checkRedeem(600, 20_000, 500, cfg)).toEqual({ ok: false, reason: 'above_maximum' });
    expect(checkRedeem(1.5, 20_000, 500, cfg)).toEqual({ ok: false, reason: 'invalid' });
    expect(checkRedeem(-3, 20_000, 500, cfg)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('effective redemption', () => {
  it('limits a stored request to what is possible now', () => {
    expect(effectiveRedeem(300, 20_000, 500, cfg)).toEqual({ points: 300, discountBani: 3000 });
    expect(effectiveRedeem(900, 20_000, 500, cfg)).toEqual({ points: 500, discountBani: 5000 });
    expect(effectiveRedeem(300, 20_000, 80, cfg)).toEqual({ points: 0, discountBani: 0 });
    expect(effectiveRedeem(300, 1000, 500, cfg)).toEqual({ points: 0, discountBani: 0 }); // 50% of 10 lei < minimum
    expect(effectiveRedeem(0, 20_000, 500, cfg)).toEqual({ points: 0, discountBani: 0 });
  });
});

describe('ledger state', () => {
  const now = d('2026-06-01');
  it('keeps earnings pending until their release date', () => {
    const s = ledgerState(
      [
        entry({ type: 'EARN_PENDING', points: 40, orderId: 'a' }),
        entry({ type: 'EARN_PENDING', points: 25, orderId: 'b', availableAt: d('2026-06-10') }),
      ],
      now,
    );
    expect(s).toMatchObject({ pending: 65, available: 0 });
  });
  it('counts a due pending earning as available before the release job ran', () => {
    const s = ledgerState(
      [entry({ type: 'EARN_PENDING', points: 40, orderId: 'a', availableAt: d('2026-05-20') })],
      now,
    );
    expect(s).toMatchObject({ pending: 0, available: 40 });
  });
  it('subtracts redemptions oldest-first and reports expired points not yet recorded', () => {
    const s = ledgerState(
      [
        entry({
          type: 'EARN_AVAILABLE',
          points: 100,
          availableAt: d('2025-01-01'),
          expiresAt: d('2026-01-01'),
        }),
        entry({
          type: 'EARN_AVAILABLE',
          points: 200,
          availableAt: d('2026-02-01'),
          expiresAt: d('2027-02-01'),
        }),
        entry({ type: 'REDEEM', points: -30 }),
      ],
      now,
    );
    expect(s).toMatchObject({ available: 200, expiredUnrecorded: 70 });
    const after = ledgerState(
      [
        entry({
          type: 'EARN_AVAILABLE',
          points: 100,
          availableAt: d('2025-01-01'),
          expiresAt: d('2026-01-01'),
        }),
        entry({
          type: 'EARN_AVAILABLE',
          points: 200,
          availableAt: d('2026-02-01'),
          expiresAt: d('2027-02-01'),
        }),
        entry({ type: 'REDEEM', points: -30 }),
        entry({ type: 'EXPIRE', points: -70 }),
      ],
      now,
    );
    expect(after).toMatchObject({ available: 200, expiredUnrecorded: 0 });
  });
  it('a revert of pending points lowers the pending balance, of released points the available one', () => {
    const pending = ledgerState(
      [
        entry({ type: 'EARN_PENDING', points: 40, orderId: 'a' }),
        entry({ type: 'REVERT', points: -40, orderId: 'a' }),
      ],
      now,
    );
    expect(pending).toMatchObject({ pending: 0, available: 0 });
    const released = ledgerState(
      [
        entry({ type: 'EARN_AVAILABLE', points: 40, orderId: 'a', availableAt: d('2026-05-01') }),
        entry({ type: 'REVERT', points: -40, orderId: 'a' }),
      ],
      now,
    );
    expect(released).toMatchObject({ pending: 0, available: 0 });
  });
  it('manual adjustments move the balance both ways and never below zero', () => {
    const s = ledgerState(
      [
        entry({ type: 'ADJUST', points: 50 }),
        entry({ type: 'ADJUST', points: -20 }),
        entry({ type: 'ADJUST', points: -500 }),
      ],
      now,
    );
    expect(s.available).toBe(0);
    expect(s.lifetimeEarned).toBe(50);
  });
});

describe('order reversal', () => {
  it('undoes what the order earned and gives back what it spent, once', () => {
    const base = [
      entry({ type: 'EARN_PENDING', points: 40, orderId: 'a' }),
      entry({ type: 'REDEEM', points: -300, orderId: 'a' }),
    ];
    expect(orderReversal(base, 'a')).toEqual({ revertEarned: 40, restoreRedeemed: 300 });
    const done = [
      ...base,
      entry({ type: 'REVERT', points: -40, orderId: 'a' }),
      entry({ type: 'ADJUST', points: 300, orderId: 'a' }),
    ];
    expect(orderReversal(done, 'a')).toEqual({ revertEarned: 0, restoreRedeemed: 0 });
    expect(orderReversal(base, 'other')).toEqual({ revertEarned: 0, restoreRedeemed: 0 });
  });
});

describe('manual adjustment', () => {
  it('needs a whole non-zero number, a reason and enough balance for a deduction', () => {
    expect(checkAdjustment(100, ' goodwill ', 0)).toEqual({
      ok: true,
      points: 100,
      reason: 'goodwill',
    });
    expect(checkAdjustment(0, 'x y z', 10)).toMatchObject({ ok: false, code: 'invalid_points' });
    expect(checkAdjustment(1.5, 'x y z', 10)).toMatchObject({ ok: false, code: 'invalid_points' });
    expect(checkAdjustment(10, '  ', 10)).toMatchObject({ ok: false, code: 'reason_required' });
    expect(checkAdjustment(10, 'x'.repeat(201), 10)).toMatchObject({ ok: false, code: 'too_long' });
    expect(checkAdjustment(-11, 'correction', 10)).toMatchObject({
      ok: false,
      code: 'exceeds_balance',
    });
    expect(checkAdjustment(-10, 'correction', 10)).toMatchObject({ ok: true });
  });
});
