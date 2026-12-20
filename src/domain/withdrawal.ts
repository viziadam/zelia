/**
 * Online withdrawal (SPEC 8.1, S4.3): the 14-day period, what happens to an order when the customer
 * withdraws, and the return settings (address, instructions, who pays the return, ANPC SAL link).
 * Pure functions; no legal wording is written here.
 */
import type { Validated } from './settings-form';

export const WITHDRAWAL_DAYS = 14;

/** The last moment of the 14th day after delivery (UTC). */
export function withdrawalDeadline(deliveredAt: Date): Date {
  const d = new Date(deliveredAt);
  d.setUTCDate(d.getUTCDate() + WITHDRAWAL_DAYS);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

export type WithdrawalDecision = {
  /**
   * start_return: the order moves to "return in progress";
   * note_only: the notice is recorded for the operator (e.g. an order that has not shipped yet is cancelled by hand);
   * already: the order is already returning, refunded or cancelled; nothing changes.
   */
  action: 'start_return' | 'note_only' | 'already';
  /** The notice came after the 14 days (counted from delivery); it is accepted, the operator decides. */
  late: boolean;
};

export function decideWithdrawal(
  order: { status: string; deliveredAt: Date | null },
  now: Date,
): WithdrawalDecision {
  const late = order.deliveredAt
    ? now.getTime() > withdrawalDeadline(order.deliveredAt).getTime()
    : false;
  switch (order.status) {
    case 'RETURN_IN_PROGRESS':
    case 'REFUNDED':
    case 'CANCELLED':
      return { action: 'already', late: false };
    case 'SHIPPED':
    case 'DELIVERED':
      return { action: 'start_return', late };
    default:
      return { action: 'note_only', late };
  }
}

// ───────────── Return settings ─────────────

export const COST_BEARERS = ['CUSTOMER', 'SELLER'] as const;
export type CostBearer = (typeof COST_BEARERS)[number];

export type ReturnsInput = {
  address: string;
  instructionsRo: string;
  instructionsHu: string;
  instructionsEn: string;
  costBearer: string;
  anpcLink: string;
};
export type ReturnsData = {
  address: string;
  instructionsRo: string;
  instructionsHu: string;
  instructionsEn: string;
  costBearer: CostBearer;
  anpcLink: string;
};

const LIMITS = { address: 500, instructions: 2000, link: 500 } as const;
const SAFE_LINK = /^https?:\/\/[^\s]+$/i;

export function validateReturnsForm(i: ReturnsInput): Validated<ReturnsInput, ReturnsData> {
  const errors: Partial<Record<keyof ReturnsInput, string>> = {};
  const address = i.address.trim();
  if (address.length > LIMITS.address) errors.address = 'too_long';
  const instr = (field: 'instructionsRo' | 'instructionsHu' | 'instructionsEn') => {
    const v = i[field].trim();
    if (v.length > LIMITS.instructions) errors[field] = 'too_long';
    return v;
  };
  const instructionsRo = instr('instructionsRo');
  const instructionsHu = instr('instructionsHu');
  const instructionsEn = instr('instructionsEn');
  const costBearer = i.costBearer as CostBearer;
  if (!(COST_BEARERS as readonly string[]).includes(i.costBearer)) errors.costBearer = 'invalid';
  const anpcLink = i.anpcLink.trim();
  if (anpcLink && (anpcLink.length > LIMITS.link || !SAFE_LINK.test(anpcLink)))
    errors.anpcLink = 'invalid';
  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors,
    data: { address, instructionsRo, instructionsHu, instructionsEn, costBearer, anpcLink },
  };
}
