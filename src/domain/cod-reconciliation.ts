/** Cash-on-delivery reconciliation: which delivered COD orders has the supplier paid out to us. */

/** `WITH_SUPPLIER`: the courier's money has not reached us yet; `RECEIVED`: it has. */
export type CodSettlement = 'WITH_SUPPLIER' | 'RECEIVED';

export type CodOrder = { number: number; totalBani: number; settlement: CodSettlement };

export type CodSummary = {
  count: number;
  totalBani: number;
  receivedCount: number;
  receivedBani: number;
  outstandingCount: number;
  outstandingBani: number;
};

/** Counts and sums (integer bani) of the orders, split into received and still with the supplier. */
export function summarizeCod(orders: readonly CodOrder[]): CodSummary {
  const s: CodSummary = {
    count: 0,
    totalBani: 0,
    receivedCount: 0,
    receivedBani: 0,
    outstandingCount: 0,
    outstandingBani: 0,
  };
  for (const o of orders) {
    s.count += 1;
    s.totalBani += o.totalBani;
    if (o.settlement === 'RECEIVED') {
      s.receivedCount += 1;
      s.receivedBani += o.totalBani;
    } else {
      s.outstandingCount += 1;
      s.outstandingBani += o.totalBani;
    }
  }
  return s;
}

export type CodStatusFilter = 'all' | 'outstanding' | 'received';

/** The list filter from a query value; anything unknown shows everything. */
export function codStatusFilter(value: string | undefined): CodStatusFilter {
  return value === 'outstanding' || value === 'received' ? value : 'all';
}
