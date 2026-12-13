import type { InvoicingAdapter } from './adapter';

/** Manual invoicing: the shop only marks the order; the invoice is made elsewhere by hand. */
export function createNoopAdapter(): InvoicingAdapter {
  return {
    id: 'noop',
    async testConnection() {
      return { ok: true, detail: 'noop: manual invoicing' };
    },
    async createInvoice(draft) {
      return {
        status: 'manual',
        invoiceId: `manual-${draft.orderNumber}`,
        invoiceNumber: null,
        url: null,
      };
    },
    async cancelInvoice() {
      return { cancelNumber: null };
    },
    async getPdf() {
      return null;
    },
  };
}
