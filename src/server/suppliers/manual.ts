import type { SupplierAdapter } from './adapter';

/**
 * The default: forwarding prepares the order sheet (downloadable from the order page) and the
 * operator passes it on. Nothing leaves the shop, so there is nothing to fail.
 */
export function createManualAdapter(): SupplierAdapter {
  return {
    id: 'manual',
    async testConnection() {
      return { ok: true, detail: 'manual' };
    },
    async forwardOrder(order) {
      return { externalId: String(order.orderNumber), status: 'sheet' };
    },
  };
}
