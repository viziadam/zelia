// Billingo API v3 adapter (skeleton, tested against the mock server). The shapes follow
// https://api.billingo.hu/v3/docs from memory, without a live account: every field that is not
// certain is marked TODO(verify-billingo-field).
import { baniToDecimalString } from '@/domain/vat';
import type { InvoiceDraft } from '@/domain/invoicing';
import { InvoicingError, callProvider, type InvoicingAdapter } from './adapter';

const BASE = 'https://api.billingo.hu/v3/';

/** Billingo VAT code of a line. TODO(verify-billingo-field): a Romanian 21% code may not exist. */
export const billingoVat = (rateBps: number): string =>
  rateBps === 0 ? 'AAM' : `${rateBps / 100}%`;

export function buildBillingoDocument(
  d: InvoiceDraft,
  partnerId: number,
  blockId: number,
): Record<string, unknown> {
  return {
    partner_id: partnerId,
    block_id: blockId,
    type: 'invoice',
    fulfillment_date: d.fulfillmentDate,
    due_date: d.dueDate,
    payment_method: d.paymentMethod === 'cash' ? 'cash' : 'bankcard', // TODO(verify-billingo-field)
    language: 'hu',
    currency: d.currency,
    // TODO(verify-billingo-field): a RON invoice from a Hungarian seller needs the HUF rate (MNB).
    conversion_rate: 1,
    electronic: true,
    paid: d.paymentMethod === 'card',
    comment: d.comment,
    items: d.lines.map((l) => ({
      name: l.name,
      unit_price: Number(baniToDecimalString(l.unitGrossBani)),
      unit_price_type: 'gross',
      quantity: l.quantity,
      unit: 'db',
      vat: billingoVat(l.vatRateBps),
    })),
  };
}

export function createBillingoAdapter(
  setup: { apiKey: string | null; blockId: string; baseUrl?: string },
  f: typeof fetch = fetch,
): InvoicingAdapter {
  const base = setup.baseUrl ? `${setup.baseUrl.replace(/\/+$/, '')}/billingo/v3/` : BASE;
  const call = async (method: 'GET' | 'POST', path: string, body?: unknown) => {
    if (!setup.apiKey) throw new InvoicingError('not_configured');
    const res = await callProvider(f, base + path, {
      method,
      headers: {
        'X-API-KEY': setup.apiKey,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 401 || res.status === 403) throw new InvoicingError('auth_failed');
    if (res.status === 429) throw new InvoicingError('rate_limited');
    if (!res.ok) throw new InvoicingError(`http_${res.status}`);
    return res;
  };
  const json = async (res: Response) =>
    (await res.json().catch(() => null)) as Record<string, unknown> | null;

  return {
    id: 'billingo',
    async testConnection() {
      try {
        if (!/^\d+$/.test(setup.blockId)) return { ok: false, detail: 'no_block' };
        await call('GET', 'document-blocks?per_page=1');
        return { ok: true, detail: 'billingo: connected' };
      } catch (e) {
        return { ok: false, detail: e instanceof InvoicingError ? e.code : 'error' };
      }
    },
    async createInvoice(draft) {
      if (!/^\d+$/.test(setup.blockId)) throw new InvoicingError('no_block');
      const partner = await json(
        await call('POST', 'partners', {
          name: draft.buyer.name,
          address: {
            country_code: draft.buyer.country,
            post_code: draft.buyer.postalCode,
            city: draft.buyer.city,
            address: draft.buyer.street,
          },
          emails: [draft.buyer.email],
          taxcode: '',
        }),
      );
      const partnerId = Number(partner?.id);
      if (!Number.isInteger(partnerId)) throw new InvoicingError('bad_response');
      const doc = await json(
        await call(
          'POST',
          'documents',
          buildBillingoDocument(draft, partnerId, Number(setup.blockId)),
        ),
      );
      const id = doc?.id;
      if (typeof id !== 'number' && typeof id !== 'string')
        throw new InvoicingError('bad_response');
      const number = typeof doc?.invoice_number === 'string' ? doc.invoice_number : null;
      return { status: 'issued', invoiceId: String(id), invoiceNumber: number, url: null };
    },
    async cancelInvoice(ref) {
      if (!/^\d+$/.test(ref.invoiceId)) throw new InvoicingError('invalid_id');
      const doc = await json(await call('POST', `documents/${ref.invoiceId}/cancel`));
      return { cancelNumber: typeof doc?.invoice_number === 'string' ? doc.invoice_number : null };
    },
    async getPdf(ref) {
      if (!/^\d+$/.test(ref.invoiceId)) throw new InvoicingError('invalid_id');
      const res = await call('GET', `documents/${ref.invoiceId}/download`);
      return {
        filename: `${(ref.invoiceNumber ?? `invoice-${ref.invoiceId}`).replace(/[^\w.-]+/g, '_')}.pdf`,
        content: new Uint8Array(await res.arrayBuffer()),
      };
    },
  };
}
