/**
 * Loyalty program (SPEC 5.8), framework-independent and in integers: points are earned on what the
 * customer paid, stay "pending" until the withdrawal period after delivery is over, can then be
 * redeemed (one point is worth `pointValueBani`) and expire after a while. Every movement is a ledger
 * entry; balances are always derived from the ledger.
 */
export type LoyaltyConfig = {
  enabled: boolean;
  /** Share of the paid total earned back as points, in basis points (200 = 2%). */
  earnBps: number;
  /** What one point is worth, in bani (10 = 0.10 RON). */
  pointValueBani: number;
  /** Smallest number of points that can be redeemed in one order. */
  minRedeemPoints: number;
  /** At most this share of the goods (after volume discount and coupon) can be paid with points. */
  maxRedeemBps: number;
  /** Days after delivery before earned points become redeemable (the withdrawal period). */
  holdDays: number;
  /** Months an available point stays valid; 0 = never expires. */
  expiryMonths: number;
  /** Points granted once when a customer registers. */
  registrationBonus: number;
};

// TODO(owner-decision): the exact earn rate, point value and expiry (SPEC chapter 12, item 7) are settings.
export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  enabled: false,
  earnBps: 200,
  pointValueBani: 10,
  minRedeemPoints: 100,
  maxRedeemBps: 5000,
  holdDays: 14,
  expiryMonths: 12,
  registrationBonus: 0,
};

export const LOYALTY_SETTING_KEYS = [
  'loyalty.enabled',
  'loyalty.earnBps',
  'loyalty.pointValueBani',
  'loyalty.minRedeemPoints',
  'loyalty.maxRedeemBps',
  'loyalty.holdDays',
  'loyalty.expiryMonths',
  'loyalty.registrationBonus',
] as const;

const int = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;

export function loyaltyConfigFrom(settings: Record<string, unknown>): LoyaltyConfig {
  const d = DEFAULT_LOYALTY_CONFIG;
  return {
    enabled: settings['loyalty.enabled'] === true,
    earnBps: int(settings['loyalty.earnBps'], d.earnBps, 0, 10_000),
    pointValueBani: int(settings['loyalty.pointValueBani'], d.pointValueBani, 1, 10_000),
    minRedeemPoints: int(settings['loyalty.minRedeemPoints'], d.minRedeemPoints, 1, 1_000_000),
    maxRedeemBps: int(settings['loyalty.maxRedeemBps'], d.maxRedeemBps, 0, 10_000),
    holdDays: int(settings['loyalty.holdDays'], d.holdDays, 0, 365),
    expiryMonths: int(settings['loyalty.expiryMonths'], d.expiryMonths, 0, 120),
    registrationBonus: int(settings['loyalty.registrationBonus'], d.registrationBonus, 0, 100_000),
  };
}

/** Points earned on a paid total (rounded down). */
export function pointsEarned(paidBani: number, cfg: LoyaltyConfig): number {
  if (!cfg.enabled || paidBani <= 0) return 0;
  return Math.floor((paidBani * cfg.earnBps) / (10_000 * cfg.pointValueBani));
}

export const pointsValueBani = (points: number, cfg: LoyaltyConfig): number =>
  Math.max(0, Math.trunc(points)) * cfg.pointValueBani;

const DAY = 86_400_000;

/** When points earned by an order delivered at `deliveredAt` become redeemable. */
export const availableAtFor = (deliveredAt: Date, cfg: LoyaltyConfig): Date =>
  new Date(deliveredAt.getTime() + cfg.holdDays * DAY);

/** When points that became available at `availableAt` expire (null: never). */
export function expiresAtFor(availableAt: Date, cfg: LoyaltyConfig): Date | null {
  if (cfg.expiryMonths <= 0) return null;
  const d = new Date(availableAt);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + cfg.expiryMonths);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

export type RedeemLimits = {
  /** Most points that can be redeemed now (0 when below the minimum or nothing can be redeemed). */
  maxPoints: number;
  minPoints: number;
};

/**
 * How many points can be redeemed against `goodsBani` (the goods total after volume discount and
 * coupon): limited by the balance and by the share of the cart that may be paid with points.
 */
export function redeemLimits(
  goodsBani: number,
  availablePoints: number,
  cfg: LoyaltyConfig,
): RedeemLimits {
  if (!cfg.enabled || goodsBani <= 0 || availablePoints <= 0)
    return { maxPoints: 0, minPoints: cfg.minRedeemPoints };
  const byCart = Math.floor((goodsBani * cfg.maxRedeemBps) / 10_000 / cfg.pointValueBani);
  const max = Math.min(Math.trunc(availablePoints), byCart);
  return { maxPoints: max >= cfg.minRedeemPoints ? max : 0, minPoints: cfg.minRedeemPoints };
}

export type RedeemCheck =
  | { ok: true; points: number; discountBani: number }
  | { ok: false; reason: 'below_minimum' | 'above_maximum' | 'invalid' };

export function checkRedeem(
  requested: number,
  goodsBani: number,
  availablePoints: number,
  cfg: LoyaltyConfig,
): RedeemCheck {
  if (!Number.isInteger(requested) || requested < 0) return { ok: false, reason: 'invalid' };
  if (requested === 0) return { ok: true, points: 0, discountBani: 0 };
  if (requested < cfg.minRedeemPoints) return { ok: false, reason: 'below_minimum' };
  const { maxPoints } = redeemLimits(goodsBani, availablePoints, cfg);
  if (requested > maxPoints) return { ok: false, reason: 'above_maximum' };
  return { ok: true, points: requested, discountBani: pointsValueBani(requested, cfg) };
}

/**
 * What a cart's stored request comes to right now: the request limited to what the balance and the
 * cart allow, or nothing when that falls below the minimum. The cart view and the order use this
 * same rule, so what the customer saw is what is charged.
 */
export function effectiveRedeem(
  requested: number,
  goodsBani: number,
  availablePoints: number,
  cfg: LoyaltyConfig,
): { points: number; discountBani: number } {
  if (!Number.isInteger(requested) || requested <= 0) return { points: 0, discountBani: 0 };
  const { maxPoints } = redeemLimits(goodsBani, availablePoints, cfg);
  const points = Math.min(requested, maxPoints);
  if (points < cfg.minRedeemPoints) return { points: 0, discountBani: 0 };
  return { points, discountBani: pointsValueBani(points, cfg) };
}

// ------------------------------------------------------------------ ledger

export type LedgerType =
  'EARN_PENDING' | 'EARN_AVAILABLE' | 'REDEEM' | 'EXPIRE' | 'REVERT' | 'ADJUST';

export type LedgerEntry = {
  type: LedgerType;
  /** Signed: earnings and bonuses are positive, redeem/expire/revert negative. */
  points: number;
  orderId: string | null;
  availableAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
};

export type LedgerState = {
  /** Earned but not yet redeemable (delivery or the hold period is still ahead). */
  pending: number;
  /** Redeemable now. */
  available: number;
  /** Points whose validity is over and that no EXPIRE entry covers yet. */
  expiredUnrecorded: number;
  /** Everything ever earned or granted (for display). */
  lifetimeEarned: number;
};

const isDue = (e: LedgerEntry, now: Date) => e.availableAt !== null && e.availableAt <= now;

/**
 * Balances from the ledger at `now`. Earnings whose release date has passed count as available even
 * before the release job has rewritten them. Consumption (redeem, expire, negative adjustments and
 * reverts of released points) is applied to the oldest points first.
 */
export function ledgerState(entries: readonly LedgerEntry[], now: Date): LedgerState {
  const stillPending = new Set(
    entries
      .filter((e) => e.type === 'EARN_PENDING' && !isDue(e, now) && e.orderId)
      .map((e) => e.orderId as string),
  );
  let pending = 0;
  let consumed = 0;
  let lifetime = 0;
  const lots: { at: number; points: number; expiresAt: Date | null }[] = [];
  for (const e of entries) {
    switch (e.type) {
      case 'EARN_PENDING':
        lifetime += e.points;
        if (isDue(e, now))
          lots.push({
            at: (e.availableAt as Date).getTime(),
            points: e.points,
            expiresAt: e.expiresAt,
          });
        else pending += e.points;
        break;
      case 'EARN_AVAILABLE':
        lifetime += e.points;
        lots.push({
          at: (e.availableAt ?? e.createdAt).getTime(),
          points: e.points,
          expiresAt: e.expiresAt,
        });
        break;
      case 'ADJUST':
        if (e.points > 0) {
          lifetime += e.points;
          lots.push({ at: e.createdAt.getTime(), points: e.points, expiresAt: e.expiresAt });
        } else consumed -= e.points;
        break;
      case 'REVERT':
        if (e.orderId && stillPending.has(e.orderId)) pending += e.points;
        else consumed -= e.points;
        break;
      case 'REDEEM':
      case 'EXPIRE':
        consumed -= e.points;
        break;
    }
  }
  lots.sort((a, b) => a.at - b.at);
  let left = consumed;
  let available = 0;
  let expired = 0;
  for (const lot of lots) {
    const take = Math.min(lot.points, Math.max(0, left));
    left -= take;
    const rem = lot.points - take;
    if (lot.expiresAt && lot.expiresAt <= now) expired += rem;
    else available += rem;
  }
  return {
    pending: Math.max(0, pending),
    available,
    expiredUnrecorded: expired,
    lifetimeEarned: lifetime,
  };
}

/**
 * What to undo when an order is cancelled or returned: the points it earned (that no REVERT covers
 * yet) and the points the customer paid with (that no restoring ADJUST covers yet).
 */
export function orderReversal(
  entries: readonly (LedgerEntry & { reason?: string | null })[],
  orderId: string,
): { revertEarned: number; restoreRedeemed: number } {
  const mine = entries.filter((e) => e.orderId === orderId);
  const earned = mine
    .filter((e) => e.type === 'EARN_PENDING' || e.type === 'EARN_AVAILABLE')
    .reduce((s, e) => s + e.points, 0);
  const reverted = -mine.filter((e) => e.type === 'REVERT').reduce((s, e) => s + e.points, 0);
  const redeemed = -mine.filter((e) => e.type === 'REDEEM').reduce((s, e) => s + e.points, 0);
  const restored = mine
    .filter((e) => e.type === 'ADJUST' && e.points > 0)
    .reduce((s, e) => s + e.points, 0);
  return {
    revertEarned: Math.max(0, earned - reverted),
    restoreRedeemed: Math.max(0, redeemed - restored),
  };
}

export type AdjustCheck =
  | { ok: true; points: number; reason: string }
  | { ok: false; code: 'invalid_points' | 'reason_required' | 'too_long' | 'exceeds_balance' };

/** A manual correction: a non-zero whole number with a reason; it cannot take the balance below 0. */
export function checkAdjustment(points: unknown, reason: string, available: number): AdjustCheck {
  if (
    typeof points !== 'number' ||
    !Number.isInteger(points) ||
    points === 0 ||
    Math.abs(points) > 1_000_000
  )
    return { ok: false, code: 'invalid_points' };
  const r = reason.trim();
  if (r.length < 3) return { ok: false, code: 'reason_required' };
  if (r.length > 200) return { ok: false, code: 'too_long' };
  if (points < 0 && -points > available) return { ok: false, code: 'exceeds_balance' };
  return { ok: true, points, reason: r };
}
