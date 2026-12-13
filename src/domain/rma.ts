/** Returns (RMA, SPEC 5.5): states, what can be returned, the refund and the loyalty points it takes back. Pure. */

export const RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'RECEIVED',
  'REFUNDED',
  'REJECTED',
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const isReturnStatus = (v: unknown): v is ReturnStatus =>
  typeof v === 'string' && (RETURN_STATUSES as readonly string[]).includes(v);

const FLOW: Record<ReturnStatus, readonly ReturnStatus[]> = {
  REQUESTED: ['APPROVED', 'REJECTED'],
  APPROVED: ['RECEIVED', 'REJECTED'],
  // Once the parcel is back it can still be turned down (e.g. used or damaged goods).
  RECEIVED: ['REFUNDED', 'REJECTED'],
  REFUNDED: [],
  REJECTED: [],
};

/** Statuses a return can be moved to by hand. The refund itself goes through the refund action. */
export const returnTransitions = (from: ReturnStatus): ReturnStatus[] =>
  FLOW[from].filter((s) => s !== 'REFUNDED');

export const canReturnTransition = (from: ReturnStatus, to: ReturnStatus): boolean =>
  FLOW[from].includes(to);

/** A return that still needs work: it keeps the order in "return in progress". */
export const isOpenReturn = (s: ReturnStatus): boolean => s !== 'REFUNDED' && s !== 'REJECTED';

/** Only goods that have arrived can be returned. */
export const RETURNABLE_ORDER_STATUSES = ['DELIVERED', 'RETURN_IN_PROGRESS'] as const;
export const canRequestReturn = (orderStatus: string): boolean =>
  (RETURNABLE_ORDER_STATUSES as readonly string[]).includes(orderStatus);

type Line = { orderItemId: string; quantity: number };

/** Per order line: what was bought minus what open or completed returns already claim (rejected ones do not count). */
export function returnableQuantities(
  items: readonly Line[],
  claimed: readonly Line[],
): Map<string, number> {
  const taken = new Map<string, number>();
  for (const c of claimed) taken.set(c.orderItemId, (taken.get(c.orderItemId) ?? 0) + c.quantity);
  return new Map(
    items.map((i) => [i.orderItemId, Math.max(0, i.quantity - (taken.get(i.orderItemId) ?? 0))]),
  );
}

export const REASON_MAX = 300;
export const NOTE_MAX = 1000;

export type ReturnErrors = Partial<Record<'reason' | 'items' | 'note', string>>;
export type ReturnInput = { reason: string; note: string; quantities: Record<string, number> };
export type ReturnCheck =
  | { ok: true; reason: string; note: string | null; items: Line[] }
  | { ok: false; errors: ReturnErrors };

/** `returnable` comes from `returnableQuantities`; lines with quantity 0 are ignored. */
export function validateReturn(input: ReturnInput, returnable: Map<string, number>): ReturnCheck {
  const errors: ReturnErrors = {};
  const reason = input.reason.trim();
  const note = input.note.trim();
  if (reason.length < 3) errors.reason = 'required';
  else if (reason.length > REASON_MAX) errors.reason = 'too_long';
  if (note.length > NOTE_MAX) errors.note = 'too_long';
  const items: Line[] = [];
  for (const [orderItemId, quantity] of Object.entries(input.quantities)) {
    if (!Number.isInteger(quantity) || quantity < 0) {
      errors.items = 'invalid_quantity';
      continue;
    }
    if (quantity === 0) continue;
    if (quantity > (returnable.get(orderItemId) ?? 0)) errors.items = 'exceeds';
    else items.push({ orderItemId, quantity });
  }
  if (!errors.items && items.length === 0) errors.items = 'none';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, reason, note: note || null, items };
}

/**
 * The refund to suggest: what the customer paid for the returned units. A line's discounts (coupon,
 * points, promotion share) are already in `lineTotalBani`, so one unit is `lineTotalBani / quantity`
 * rounded down per unit-set. Shipping is not part of the suggestion; the operator may add it.
 */
export function suggestedRefundBani(
  lines: readonly { quantity: number; lineTotalBani: number; returnQuantity: number }[],
  remainingBani: number,
): number {
  const sum = lines.reduce(
    (s, l) =>
      s + (l.quantity > 0 ? Math.floor((l.lineTotalBani * l.returnQuantity) / l.quantity) : 0),
    0,
  );
  return Math.max(0, Math.min(sum, remainingBani));
}

export type RefundCheck = { ok: true } | { ok: false; code: 'invalid_amount' | 'exceeds' };
export function checkReturnRefund(amountBani: number, remainingBani: number): RefundCheck {
  if (!Number.isInteger(amountBani) || amountBani <= 0)
    return { ok: false, code: 'invalid_amount' };
  if (amountBani > remainingBani) return { ok: false, code: 'exceeds' };
  return { ok: true };
}

/**
 * Points to take back after a refund: the share of the points the order earned that matches the
 * share of its total refunded so far, minus what an earlier revert already took back.
 */
export function pointsToRevert(args: {
  earnedPoints: number;
  revertedPoints: number;
  refundedBani: number;
  totalBani: number;
}): number {
  const { earnedPoints, revertedPoints, refundedBani, totalBani } = args;
  if (earnedPoints <= 0 || totalBani <= 0 || refundedBani <= 0) return 0;
  const share = Math.min(1, refundedBani / totalBani);
  const target = share >= 1 ? earnedPoints : Math.floor(earnedPoints * share);
  return Math.max(0, target - revertedPoints);
}
