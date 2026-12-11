import { describe, expect, it } from 'vitest';
import {
  canRequestReturn,
  canReturnTransition,
  checkReturnRefund,
  isOpenReturn,
  pointsToRevert,
  returnableQuantities,
  returnTransitions,
  suggestedRefundBani,
  validateReturn,
} from './rma';

describe('return states', () => {
  it('follows requested → approved → received → refunded, and a return can be rejected until refunded', () => {
    expect(canReturnTransition('REQUESTED', 'APPROVED')).toBe(true);
    expect(canReturnTransition('REQUESTED', 'RECEIVED')).toBe(false);
    expect(canReturnTransition('APPROVED', 'RECEIVED')).toBe(true);
    expect(canReturnTransition('RECEIVED', 'REFUNDED')).toBe(true);
    expect(canReturnTransition('APPROVED', 'REFUNDED')).toBe(false);
    expect(canReturnTransition('RECEIVED', 'REJECTED')).toBe(true);
    expect(canReturnTransition('REFUNDED', 'REJECTED')).toBe(false);
    expect(canReturnTransition('REJECTED', 'APPROVED')).toBe(false);
  });
  it('refunding is its own action, not a plain status button', () => {
    expect(returnTransitions('RECEIVED')).toEqual(['REJECTED']);
    expect(returnTransitions('REQUESTED')).toEqual(['APPROVED', 'REJECTED']);
    expect(returnTransitions('REFUNDED')).toEqual([]);
  });
  it('open returns keep the order in progress', () => {
    expect(['REQUESTED', 'APPROVED', 'RECEIVED'].every((s) => isOpenReturn(s as never))).toBe(true);
    expect(isOpenReturn('REFUNDED')).toBe(false);
    expect(isOpenReturn('REJECTED')).toBe(false);
  });
  it('only delivered orders can be returned', () => {
    expect(canRequestReturn('DELIVERED')).toBe(true);
    expect(canRequestReturn('RETURN_IN_PROGRESS')).toBe(true);
    for (const s of ['NEW', 'CONFIRMED', 'SHIPPED', 'CLOSED', 'CANCELLED', 'REFUNDED'])
      expect(canRequestReturn(s)).toBe(false);
  });
});

describe('returnable quantities and the form', () => {
  const items = [
    { orderItemId: 'a', quantity: 3 },
    { orderItemId: 'b', quantity: 1 },
  ];
  it('subtracts what earlier returns already claim', () => {
    const left = returnableQuantities(items, [
      { orderItemId: 'a', quantity: 1 },
      { orderItemId: 'a', quantity: 1 },
    ]);
    expect(left.get('a')).toBe(1);
    expect(left.get('b')).toBe(1);
    expect(returnableQuantities(items, [{ orderItemId: 'b', quantity: 5 }]).get('b')).toBe(0);
  });
  it('accepts a reasoned request and ignores zero lines', () => {
    const left = returnableQuantities(items, []);
    expect(
      validateReturn({ reason: ' Prea mare ', note: '', quantities: { a: 2, b: 0 } }, left),
    ).toEqual({
      ok: true,
      reason: 'Prea mare',
      note: null,
      items: [{ orderItemId: 'a', quantity: 2 }],
    });
  });
  it('rejects empty, too many, bad and unreasoned requests', () => {
    const left = returnableQuantities(items, []);
    const errors = (q: Record<string, number>, reason = 'Defect') => {
      const r = validateReturn({ reason, note: '', quantities: q }, left);
      return r.ok ? null : r.errors;
    };
    expect(errors({ a: 0 })).toEqual({ items: 'none' });
    expect(errors({ a: 4 })).toEqual({ items: 'exceeds' });
    expect(errors({ a: -1 })).toEqual({ items: 'invalid_quantity' });
    expect(errors({ a: 1.5 })).toEqual({ items: 'invalid_quantity' });
    expect(errors({ zzz: 1 })).toEqual({ items: 'exceeds' });
    expect(errors({ a: 1 }, ' ')).toEqual({ reason: 'required' });
    expect(errors({ a: 1 }, 'x'.repeat(301))).toEqual({ reason: 'too_long' });
  });
});

describe('refund amounts', () => {
  it('suggests what was paid for the returned units, capped by what is left to refund', () => {
    const lines = [
      { quantity: 3, lineTotalBani: 9000, returnQuantity: 2 },
      { quantity: 1, lineTotalBani: 4999, returnQuantity: 0 },
    ];
    expect(suggestedRefundBani(lines, 100000)).toBe(6000);
    expect(suggestedRefundBani(lines, 5000)).toBe(5000);
    // a discounted line is refunded at its discounted price, never rounded up
    expect(
      suggestedRefundBani([{ quantity: 3, lineTotalBani: 1000, returnQuantity: 1 }], 9999),
    ).toBe(333);
    expect(suggestedRefundBani(lines, 0)).toBe(0);
  });
  it('checks the amount typed by the operator', () => {
    expect(checkReturnRefund(100, 500)).toEqual({ ok: true });
    expect(checkReturnRefund(500, 500)).toEqual({ ok: true });
    expect(checkReturnRefund(501, 500)).toEqual({ ok: false, code: 'exceeds' });
    expect(checkReturnRefund(0, 500)).toEqual({ ok: false, code: 'invalid_amount' });
    expect(checkReturnRefund(1.5, 500)).toEqual({ ok: false, code: 'invalid_amount' });
  });
});

describe('points taken back', () => {
  const base = { earnedPoints: 100, revertedPoints: 0, totalBani: 20000 };
  it('takes back the matching share for a partial refund, rounded down', () => {
    expect(pointsToRevert({ ...base, refundedBani: 5000 })).toBe(25);
    expect(pointsToRevert({ ...base, refundedBani: 3333 })).toBe(16);
  });
  it('a second partial refund only takes the difference', () => {
    expect(pointsToRevert({ ...base, revertedPoints: 25, refundedBani: 10000 })).toBe(25);
  });
  it('a full refund takes back everything that is left, so rounding never strands points', () => {
    expect(pointsToRevert({ ...base, revertedPoints: 33, refundedBani: 20000 })).toBe(67);
    expect(pointsToRevert({ ...base, revertedPoints: 100, refundedBani: 20000 })).toBe(0);
  });
  it('nothing to take back without points or a refund', () => {
    expect(pointsToRevert({ ...base, earnedPoints: 0, refundedBani: 5000 })).toBe(0);
    expect(pointsToRevert({ ...base, refundedBani: 0 })).toBe(0);
    expect(pointsToRevert({ ...base, totalBani: 0, refundedBani: 100 })).toBe(0);
  });
});
