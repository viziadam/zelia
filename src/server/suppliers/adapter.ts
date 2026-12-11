import type { SupplierOrderState, WebhookEvent } from '@/domain/shoprenter';
import type { ForwardOrderPayload, SupplierAdapterId } from '@/domain/supplier';

export type HealthResult = { ok: boolean; detail: string };
export type ForwardResult = {
  /** The supplier's reference for the order (for manual/e-mail: our order number). */
  externalId: string;
  /** `sent`: handed over (e-mail); `sheet`: the order sheet is ready for the operator to pass on. */
  status: 'sent' | 'sheet';
};
export type SupplierStock = { sku: string; quantity: number; updatedAt: Date };
/** Supplier price in forints, net or gross as the supplier publishes it. */
export type SupplierPrice = { sku: string; priceHuf: number; kind: 'net' | 'gross' };

/**
 * The shop talks to the supplier through this interface only (SPEC 6.1). Manual and e-mail forward
 * orders; the feed and Shoprenter adapters (S2.x) add stock/price/status calls behind the same shape.
 */
export interface SupplierAdapter {
  readonly id: SupplierAdapterId;
  testConnection(): Promise<HealthResult>;
  /** Optional: adapters with a feed return the current stock per SKU. */
  fetchStock?(skus: string[]): Promise<SupplierStock[]>;
  /** Optional: adapters whose feed carries prices return them per SKU. */
  fetchPrices?(skus: string[]): Promise<SupplierPrice[]>;
  /** Must be safe to call twice for the same `orderNumber` (the supplier de-duplicates on it). */
  forwardOrder(order: ForwardOrderPayload): Promise<ForwardResult>;
  /** Optional: the supplier's view of a forwarded order (shipped + tracking number). */
  fetchOrderStatus?(externalId: string): Promise<SupplierOrderState>;
  /** Optional: checks and reads an inbound webhook request; throws `invalid_secret` when it is not ours. */
  handleWebhook?(req: Request): Promise<WebhookEvent[]>;
}
