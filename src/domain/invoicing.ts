// Invoicing (SPEC 6.4): the invoice is drafted from the order's own snapshot (never from live
// catalogue or settings), so it always shows what the customer was charged. The providers
// (Számlázz.hu, Billingo) only receive this draft. Money is integer bani throughout.
import type { Bani } from './money';
import { formatRatePercent, type VatMode } from './vat';

export const INVOICING_ADAPTER_IDS = ['noop', 'szamlazz', 'billingo'] as const;
export type InvoicingAdapterId = (typeof INVOICING_ADAPTER_IDS)[number];

// ───────────── Configuration ─────────────

export type InvoicingConfig = {
  adapterId: InvoicingAdapterId;
  /** Billingo document block id (numeric); empty for the others. */
  blockId: string;
  /** Számlázz.hu invoice number prefix; empty for the others. */
  prefix: string;
  /** Replaces the provider address; honoured outside production only (the mock server). */
  testBaseUrl: string;
};

export const INVOICING_DEFAULTS: InvoicingConfig = {
  adapterId: 'noop',
  blockId: '',
  prefix: '',
  testBaseUrl: '',
};

export type InvoicingConfigInput = {
  adapterId: string;
  blockId: string;
  prefix: string;
};
export type InvoicingConfigErrors = Partial<
  Record<'adapterId' | 'blockId' | 'prefix', 'invalid' | 'required'>
>;

const PREFIX = /^[A-Za-z0-9-]{1,12}$/;

export function validateInvoicingConfig(
  i: InvoicingConfigInput,
  keep: { testBaseUrl?: string } = {},
): { ok: true; data: InvoicingConfig } | { ok: false; errors: InvoicingConfigErrors } {
  const errors: InvoicingConfigErrors = {};
  const adapterId = INVOICING_ADAPTER_IDS.find((a) => a === i.adapterId);
  if (!adapterId) errors.adapterId = 'invalid';
  const blockId = i.blockId.trim();
  const prefix = i.prefix.trim();
  if (adapterId === 'billingo') {
    if (!blockId) errors.blockId = 'required';
    else if (!/^\d{1,12}$/.test(blockId)) errors.blockId = 'invalid';
  }
  if (adapterId === 'szamlazz' && prefix && !PREFIX.test(prefix)) errors.prefix = 'invalid';
  if (!adapterId || Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      adapterId,
      blockId: adapterId === 'billingo' ? blockId : '',
      prefix: adapterId === 'szamlazz' ? prefix : '',
      testBaseUrl: keep.testBaseUrl ?? '',
    },
  };
}

export function readInvoicingConfig(
  row: { adapterId: string; config: unknown } | null | undefined,
): InvoicingConfig {
  const c = (row?.config ?? {}) as Record<string, unknown>;
  const adapterId =
    INVOICING_ADAPTER_IDS.find((a) => a === row?.adapterId) ?? INVOICING_DEFAULTS.adapterId;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    adapterId,
    blockId: str(c.blockId),
    prefix: str(c.prefix),
    testBaseUrl: str(c.testBaseUrl),
  };
}

// ───────────── The draft ─────────────

/** The order as the invoice needs it (a subset of the stored order and its items). */
export type InvoiceOrderInput = {
  number: number;
  email: string;
  paymentMethod: 'COD' | 'CARD';
  vatMode: VatMode;
  vatRateBps: number;
  /** The VAT note the customer saw at checkout, in the order's language. */
  vatNote: string;
  vatIncludedBani: Bani;
  subtotalBani: Bani;
  volumeDiscountBani: Bani;
  couponDiscountBani: Bani;
  pointsDiscountBani: Bani;
  shippingBani: Bani;
  codFeeBani: Bani;
  totalBani: Bani;
  shipFirstName: string;
  shipLastName: string;
  shipCounty: string;
  shipCity: string;
  shipStreet: string;
  shipDetails: string | null;
  shipPostalCode: string;
  billingFirstName: string | null;
  billingLastName: string | null;
  billingCounty: string | null;
  billingCity: string | null;
  billingStreet: string | null;
  billingPostalCode: string | null;
  items: {
    sku: string;
    name: string;
    variantLabel: string | null;
    quantity: number;
    unitPriceBani: Bani;
    lineTotalBani: Bani;
  }[];
};

export type InvoiceSeller = {
  name: string;
  address: string;
  taxId: string;
  vatId: string;
  exId: string;
};

export type InvoiceLine = {
  kind: 'item' | 'discount' | 'shipping' | 'cod';
  name: string;
  sku: string;
  quantity: number;
  /** Gross unit price (negative for a discount line). */
  unitGrossBani: Bani;
  lineGrossBani: Bani;
  vatRateBps: number;
  vatBani: Bani;
  netBani: Bani;
};

export type InvoiceDraft = {
  orderNumber: number;
  /** Calendar dates (YYYY-MM-DD) in the shop's time zone. */
  issueDate: string;
  fulfillmentDate: string;
  dueDate: string;
  paymentMethod: 'cash' | 'card';
  currency: 'RON';
  seller: InvoiceSeller;
  buyer: {
    name: string;
    email: string;
    country: 'RO';
    county: string;
    city: string;
    postalCode: string;
    street: string;
  };
  lines: InvoiceLine[];
  vat: { mode: VatMode; rateBps: number; includedBani: Bani };
  totals: { grossBani: Bani; netBani: Bani; vatBani: Bani };
  /** Bilingual (Hungarian + Romanian) remark about the VAT mode, printed on the invoice. */
  comment: string;
};

export type DraftResult =
  { ok: true; draft: InvoiceDraft } | { ok: false; code: 'no_items' | 'totals_mismatch' };

/** Hungarian wording per VAT mode (the seller's language); the Romanian part is the order's snapshot. */
export function vatRemarkHu(mode: VatMode, rateBps: number, exId: string): string {
  switch (mode) {
    case 'HU_SUBJECT_EXEMPT':
      return 'Alanyi adómentes.';
    case 'EU_SME_CROSS_BORDER':
      return `Áfamentes értékesítés${exId ? ` (EX azonosító: ${exId})` : ''}.`;
    case 'OSS_RO_21':
      return `Az ár ${formatRatePercent(rateBps)}% román áfát tartalmaz (OSS).`;
  }
}

/** The remark: Hungarian first, then the customer-facing note unless it only repeats it. */
export function invoiceComment(
  mode: VatMode,
  rateBps: number,
  exId: string,
  snapshotNote: string,
): string {
  const hu = vatRemarkHu(mode, rateBps, exId);
  const note = snapshotNote.trim();
  return note && note !== hu ? `${hu} / ${note}` : hu;
}

/** VAT contained in a gross amount (half up, integer math); negative amounts mirror the positive. */
export function vatOfGross(grossBani: Bani, rateBps: number): Bani {
  if (rateBps <= 0 || grossBani === 0) return 0;
  const sign = grossBani < 0 ? -1 : 1;
  const g = Math.abs(grossBani);
  const d = 10_000 + rateBps;
  return sign * Math.floor((g * rateBps * 2 + d) / (d * 2));
}

export const isoDate = (d: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)!.value;
  return `${p('year')}-${p('month')}-${p('day')}`;
};

export function buildInvoiceDraft(a: {
  order: InvoiceOrderInput;
  seller: InvoiceSeller;
  now: Date;
  /** When the goods left (the fulfilment date); the issue date when not yet shipped. */
  shippedAt: Date | null;
  timeZone: string;
}): DraftResult {
  const o = a.order;
  if (o.items.length === 0) return { ok: false, code: 'no_items' };
  const rate = o.vatMode === 'OSS_RO_21' ? o.vatRateBps : 0;

  const lines: InvoiceLine[] = [];
  const add = (
    kind: InvoiceLine['kind'],
    name: string,
    sku: string,
    quantity: number,
    unitGross: Bani,
    lineGross: Bani,
  ) => {
    if (lineGross === 0) return;
    const vat = vatOfGross(lineGross, rate);
    lines.push({
      kind,
      name,
      sku,
      quantity,
      unitGrossBani: unitGross,
      lineGrossBani: lineGross,
      vatRateBps: rate,
      vatBani: vat,
      netBani: lineGross - vat,
    });
  };
  for (const i of o.items)
    add(
      'item',
      i.variantLabel ? `${i.name} – ${i.variantLabel}` : i.name,
      i.sku,
      i.quantity,
      i.unitPriceBani,
      i.lineTotalBani,
    );
  // Order-level discounts are separate negative lines, so the item prices stay as the customer saw them.
  add(
    'discount',
    'Kedvezmény / Reducere – volum',
    '',
    1,
    -o.volumeDiscountBani,
    -o.volumeDiscountBani,
  );
  add(
    'discount',
    'Kedvezmény / Reducere – cupon',
    '',
    1,
    -o.couponDiscountBani,
    -o.couponDiscountBani,
  );
  add(
    'discount',
    'Kedvezmény / Reducere – puncte',
    '',
    1,
    -o.pointsDiscountBani,
    -o.pointsDiscountBani,
  );
  add('shipping', 'Szállítás / Transport', '', 1, o.shippingBani, o.shippingBani);
  add('cod', 'Utánvétdíj / Taxă ramburs', '', 1, o.codFeeBani, o.codFeeBani);

  const gross = lines.reduce((s, l) => s + l.lineGrossBani, 0);
  if (gross !== o.totalBani) return { ok: false, code: 'totals_mismatch' };

  // The order stored the VAT of the whole total; line rounding may differ by a few bani, so the
  // difference goes to the biggest line and the invoice total matches the order exactly.
  if (rate > 0) {
    const diff = o.vatIncludedBani - lines.reduce((s, l) => s + l.vatBani, 0);
    if (diff !== 0) {
      const big = lines.reduce((m, l) =>
        Math.abs(l.lineGrossBani) > Math.abs(m.lineGrossBani) ? l : m,
      );
      big.vatBani += diff;
      big.netBani -= diff;
    }
  }
  const vatTotal = lines.reduce((s, l) => s + l.vatBani, 0);
  const issueDate = isoDate(a.now, a.timeZone);
  const b = o.billingStreet
    ? {
        first: o.billingFirstName ?? o.shipFirstName,
        last: o.billingLastName ?? o.shipLastName,
        county: o.billingCounty ?? o.shipCounty,
        city: o.billingCity ?? o.shipCity,
        postal: o.billingPostalCode ?? o.shipPostalCode,
        street: o.billingStreet,
      }
    : {
        first: o.shipFirstName,
        last: o.shipLastName,
        county: o.shipCounty,
        city: o.shipCity,
        postal: o.shipPostalCode,
        street: [o.shipStreet, o.shipDetails].filter(Boolean).join(', '),
      };
  return {
    ok: true,
    draft: {
      orderNumber: o.number,
      issueDate,
      fulfillmentDate: a.shippedAt ? isoDate(a.shippedAt, a.timeZone) : issueDate,
      dueDate: issueDate,
      paymentMethod: o.paymentMethod === 'COD' ? 'cash' : 'card',
      currency: 'RON',
      seller: a.seller,
      buyer: {
        name: `${b.first} ${b.last}`.trim(),
        email: o.email,
        country: 'RO',
        county: b.county,
        city: b.city,
        postalCode: b.postal,
        street: b.street,
      },
      lines,
      vat: { mode: o.vatMode, rateBps: rate, includedBani: vatTotal },
      totals: { grossBani: gross, netBani: gross - vatTotal, vatBani: vatTotal },
      comment: invoiceComment(o.vatMode, rate, a.seller.exId, o.vatNote),
    },
  };
}

/** Whether an order may be invoiced now: placed and not cancelled, paid by card or cash on delivery. */
export function canInvoice(o: {
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  invoiceId: string | null;
}): { ok: true } | { ok: false; reason: 'already_invoiced' | 'not_payable' | 'cancelled' } {
  if (o.invoiceId) return { ok: false, reason: 'already_invoiced' };
  if (o.status === 'CANCELLED') return { ok: false, reason: 'cancelled' };
  if (o.status === 'NEW' || o.status === 'AWAITING_PAYMENT')
    return { ok: false, reason: 'not_payable' };
  if (
    o.paymentMethod === 'CARD' &&
    o.paymentStatus !== 'PAID' &&
    o.paymentStatus !== 'PARTIALLY_REFUNDED'
  )
    return { ok: false, reason: 'not_payable' };
  return { ok: true };
}

/** Stored as a placeholder while one request is creating the invoice (a second request is refused). */
export const INVOICE_PENDING_PREFIX = 'pending:';
export const isInvoicePending = (id: string | null) =>
  !!id && id.startsWith(INVOICE_PENDING_PREFIX);

/** The no-op adapter only marks the order: there is no provider document and no PDF. */
export const isManualInvoice = (id: string | null) => !!id && id.startsWith('manual-');

export type InvoiceState = 'none' | 'pending' | 'manual' | 'issued' | 'cancelled';
export function invoiceState(o: {
  invoiceId: string | null;
  invoiceCancelledAt: Date | string | null;
}): InvoiceState {
  if (!o.invoiceId) return 'none';
  if (isInvoicePending(o.invoiceId)) return 'pending';
  if (o.invoiceCancelledAt) return 'cancelled';
  return isManualInvoice(o.invoiceId) ? 'manual' : 'issued';
}
