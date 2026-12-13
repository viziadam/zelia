import { describe, expect, it } from 'vitest';
import { codStatusFilter, summarizeCod, type CodOrder } from './cod-reconciliation';

const order = (n: number, totalBani: number, settlement: CodOrder['settlement']): CodOrder => ({
  number: n,
  totalBani,
  settlement,
});

/** A known dataset: 5 delivered COD orders, 2 already received. */
const DATA: CodOrder[] = [
  order(1001, 24_990, 'RECEIVED'),
  order(1002, 15_050, 'WITH_SUPPLIER'),
  order(1003, 9_900, 'WITH_SUPPLIER'),
  order(1004, 31_235, 'RECEIVED'),
  order(1005, 1_200, 'WITH_SUPPLIER'),
];

describe('summarizeCod', () => {
  it('totals all, received and outstanding amounts exactly (in bani)', () => {
    expect(summarizeCod(DATA)).toEqual({
      count: 5,
      totalBani: 82_375,
      receivedCount: 2,
      receivedBani: 56_225,
      outstandingCount: 3,
      outstandingBani: 26_150,
    });
  });
  it('is all zero for no orders', () => {
    expect(summarizeCod([])).toEqual({
      count: 0,
      totalBani: 0,
      receivedCount: 0,
      receivedBani: 0,
      outstandingCount: 0,
      outstandingBani: 0,
    });
  });
  it('keeps received + outstanding equal to the total', () => {
    const s = summarizeCod(DATA);
    expect(s.receivedBani + s.outstandingBani).toBe(s.totalBani);
  });
});

describe('codStatusFilter', () => {
  it('accepts only the known settlement filters', () => {
    expect(codStatusFilter('outstanding')).toBe('outstanding');
    expect(codStatusFilter('received')).toBe('received');
    expect(codStatusFilter('all')).toBe('all');
    expect(codStatusFilter('x')).toBe('all');
    expect(codStatusFilter(undefined)).toBe('all');
  });
});
