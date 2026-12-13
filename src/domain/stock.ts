/** Stock helpers shared by the listing, product page and cart (SPEC 4.4). */

/** TODO(owner-decision): "limited stock" threshold becomes a setting in S1.14. */
export const LIMITED_STOCK_THRESHOLD = 3;

export type StockStatus = 'in_stock' | 'limited' | 'out_of_stock';

/** Sellable quantity: supplier stock minus the safety buffer, never negative. */
export function availableQuantity(supplierStock: number, stockBuffer: number): number {
  return Math.max(0, Math.trunc(supplierStock) - Math.max(0, Math.trunc(stockBuffer)));
}

export function stockStatus(available: number, threshold = LIMITED_STOCK_THRESHOLD): StockStatus {
  if (available <= 0) return 'out_of_stock';
  return available <= threshold ? 'limited' : 'in_stock';
}
