import type { InvoiceDraft, InvoicingAdapterId } from '@/domain/invoicing';

export type HealthResult = { ok: boolean; detail: string };

export type InvoiceResult = {
  /** `issued`: the provider created it; `manual`: only marked, the operator invoices by hand. */
  status: 'issued' | 'manual';
  /** The provider's reference (Számlázz.hu: the invoice number; Billingo: the document id). */
  invoiceId: string;
  invoiceNumber: string | null;
  /** A link the provider gives for the document, when it has one. */
  url: string | null;
};

export type InvoicePdf = { filename: string; content: Uint8Array };

/** The shop talks to the invoicing service through this interface only (SPEC 6.4). */
export interface InvoicingAdapter {
  readonly id: InvoicingAdapterId;
  testConnection(): Promise<HealthResult>;
  createInvoice(draft: InvoiceDraft): Promise<InvoiceResult>;
  /** Issues the cancelling (storno) document. */
  cancelInvoice(ref: {
    invoiceId: string;
    invoiceNumber: string | null;
  }): Promise<{ cancelNumber: string | null }>;
  /** The document as a PDF, or null when the adapter has none (manual invoicing). */
  getPdf(ref: { invoiceId: string; invoiceNumber: string | null }): Promise<InvoicePdf | null>;
}

/** A failure with a short, stable code (never a response body or the key). */
export class InvoicingError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'InvoicingError';
  }
}

export const PROVIDER_TIMEOUT_MS = 20_000;

/** One provider call: time limit, no redirects, and the failure reduced to a code. */
export async function callProvider(
  f: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await f(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
  } catch (e) {
    throw new InvoicingError(
      e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network',
    );
  }
}
