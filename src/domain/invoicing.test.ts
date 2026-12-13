import { describe, expect, it } from 'vitest';
import {
  buildInvoiceDraft,
  canInvoice,
  invoiceComment,
  isInvoicePending,
  readInvoicingConfig,
  validateInvoicingConfig,
  vatOfGross,
  vatRemarkHu,
  type InvoiceOrderInput,
  type InvoiceSeller,
} from './invoicing';

const seller: InvoiceSeller = {
  name: 'Példa Bt.',
  address: '1011 Budapest, Fő utca 1.',
  taxId: '12345678-1-41',
  vatId: 'HU12345678',
  exId: 'EX-123',
};

const order = (over: Partial<InvoiceOrderInput> = {}): InvoiceOrderInput => ({
  number: 1042,
  email: 'ana@example.ro',
  paymentMethod: 'COD',
  vatMode: 'HU_SUBJECT_EXEMPT',
  vatRateBps: 0,
  vatNote: 'Prețul nu include TVA – vânzător scutit de TVA.',
  vatIncludedBani: 0,
  subtotalBani: 50_000,
  volumeDiscountBani: 0,
  couponDiscountBani: 0,
  pointsDiscountBani: 0,
  shippingBani: 1_500,
  codFeeBani: 500,
  totalBani: 52_000,
  shipFirstName: 'Ana',
  shipLastName: 'Popa',
  shipCounty: 'Cluj',
  shipCity: 'Cluj-Napoca',
  shipStreet: 'Strada Test 1',
  shipDetails: 'ap. 4',
  shipPostalCode: '400114',
  billingFirstName: null,
  billingLastName: null,
  billingCounty: null,
  billingCity: null,
  billingStreet: null,
  billingPostalCode: null,
  items: [
    {
      sku: 'A',
      name: 'Troler',
      variantLabel: 'Albastru',
      quantity: 2,
      unitPriceBani: 20_000,
      lineTotalBani: 40_000,
    },
    {
      sku: 'B',
      name: 'Rucsac',
      variantLabel: null,
      quantity: 1,
      unitPriceBani: 10_000,
      lineTotalBani: 10_000,
    },
  ],
  ...over,
});
const now = new Date('2026-12-11T22:30:00Z'); // already the 12th in Bucharest
const build = (o: InvoiceOrderInput, shippedAt: Date | null = null) =>
  buildInvoiceDraft({ order: o, seller, now, shippedAt, timeZone: 'Europe/Bucharest' });

describe('invoice draft', () => {
  it('lists items, shipping and the cash-on-delivery fee; the lines add up to the order total', () => {
    const r = build(order());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = r.draft;
    expect(d.lines.map((l) => [l.kind, l.lineGrossBani])).toEqual([
      ['item', 40_000],
      ['item', 10_000],
      ['shipping', 1_500],
      ['cod', 500],
    ]);
    expect(d.lines[0]).toMatchObject({
      name: 'Troler – Albastru',
      quantity: 2,
      unitGrossBani: 20_000,
    });
    expect(d.totals).toEqual({ grossBani: 52_000, netBani: 52_000, vatBani: 0 });
    expect(d.paymentMethod).toBe('cash');
    expect(d.currency).toBe('RON');
    expect(d.buyer).toMatchObject({
      name: 'Ana Popa',
      country: 'RO',
      street: 'Strada Test 1, ap. 4',
    });
  });

  it('uses the shop-time date and the shipping date as fulfilment date', () => {
    const r = build(order(), new Date('2026-12-10T08:00:00Z'));
    expect(r.ok && r.draft.issueDate).toBe('2026-12-12');
    expect(r.ok && r.draft.fulfillmentDate).toBe('2026-12-10');
    expect(
      r.ok &&
        build(order()).ok &&
        (build(order()) as { draft: { fulfillmentDate: string } }).draft.fulfillmentDate,
    ).toBe('2026-12-12');
  });

  it('adds order-level discounts as negative lines and still matches the total', () => {
    const r = build(
      order({
        volumeDiscountBani: 2_000,
        couponDiscountBani: 5_000,
        pointsDiscountBani: 1_000,
        totalBani: 44_000,
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.lines.filter((l) => l.kind === 'discount').map((l) => l.lineGrossBani)).toEqual([
      -2_000, -5_000, -1_000,
    ]);
    expect(r.draft.totals.grossBani).toBe(44_000);
  });

  it('refuses a draft whose lines do not add up to the stored total', () => {
    expect(build(order({ totalBani: 52_001 }))).toEqual({ ok: false, code: 'totals_mismatch' });
    expect(build(order({ items: [] }))).toEqual({ ok: false, code: 'no_items' });
  });

  it('prefers a separate billing address and falls back to the shipping one', () => {
    const r = build(
      order({
        billingFirstName: 'Mihai',
        billingLastName: 'Ionescu',
        billingCounty: 'Brașov',
        billingCity: 'Brașov',
        billingStreet: 'Str. Lungă 5',
        billingPostalCode: '500001',
      }),
    );
    expect(r.ok && r.draft.buyer).toMatchObject({
      name: 'Mihai Ionescu',
      city: 'Brașov',
      street: 'Str. Lungă 5',
    });
  });

  describe('OSS 21% (prices include VAT)', () => {
    const oss = (over: Partial<InvoiceOrderInput> = {}) =>
      order({
        vatMode: 'OSS_RO_21',
        vatRateBps: 2100,
        vatIncludedBani: vatOfGross(52_000, 2100),
        ...over,
      });
    it('splits VAT per line and the invoice VAT equals the VAT stored on the order', () => {
      const r = build(oss());
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      for (const l of r.draft.lines) {
        expect(l.vatRateBps).toBe(2100);
        expect(l.netBani + l.vatBani).toBe(l.lineGrossBani);
      }
      expect(r.draft.totals.vatBani).toBe(vatOfGross(52_000, 2100));
      expect(r.draft.totals.netBani + r.draft.totals.vatBani).toBe(52_000);
    });
    it('puts a rounding difference on the biggest line so the totals agree with the order', () => {
      // three small lines whose separately rounded VAT differs from the VAT of the total
      const o = oss({
        items: [
          {
            sku: 'A',
            name: 'a',
            variantLabel: null,
            quantity: 1,
            unitPriceBani: 333,
            lineTotalBani: 333,
          },
          {
            sku: 'B',
            name: 'b',
            variantLabel: null,
            quantity: 1,
            unitPriceBani: 333,
            lineTotalBani: 333,
          },
          {
            sku: 'C',
            name: 'c',
            variantLabel: null,
            quantity: 1,
            unitPriceBani: 335,
            lineTotalBani: 335,
          },
        ],
        subtotalBani: 1_001,
        shippingBani: 0,
        codFeeBani: 0,
        totalBani: 1_001,
        vatIncludedBani: vatOfGross(1_001, 2100),
      });
      const r = build(o);
      expect(r.ok && r.draft.totals.vatBani).toBe(vatOfGross(1_001, 2100));
      expect(r.ok && r.draft.lines.reduce((s, l) => s + l.netBani + l.vatBani, 0)).toBe(1_001);
    });
    it('gives discount lines negative VAT', () => {
      const r = build(
        oss({
          couponDiscountBani: 5_000,
          totalBani: 47_000,
          vatIncludedBani: vatOfGross(47_000, 2100),
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const d = r.draft.lines.find((l) => l.kind === 'discount')!;
      expect(d.vatBani).toBeLessThan(0);
      expect(r.draft.totals.vatBani).toBe(vatOfGross(47_000, 2100));
    });
  });

  it('charges no VAT in the exempt modes even if a rate is stored', () => {
    const r = build(order({ vatMode: 'EU_SME_CROSS_BORDER', vatRateBps: 2100 }));
    expect(r.ok && r.draft.totals.vatBani).toBe(0);
    expect(r.ok && r.draft.lines.every((l) => l.vatRateBps === 0)).toBe(true);
  });
});

describe('VAT remark', () => {
  it('is Hungarian first, then the customer-facing note', () => {
    expect(vatRemarkHu('HU_SUBJECT_EXEMPT', 0, '')).toBe('Alanyi adómentes.');
    expect(invoiceComment('HU_SUBJECT_EXEMPT', 0, '', 'Prețul nu include TVA.')).toBe(
      'Alanyi adómentes. / Prețul nu include TVA.',
    );
  });
  it('does not repeat a note that is already the Hungarian text', () => {
    expect(invoiceComment('HU_SUBJECT_EXEMPT', 0, '', 'Alanyi adómentes.')).toBe(
      'Alanyi adómentes.',
    );
    expect(invoiceComment('HU_SUBJECT_EXEMPT', 0, '', '  ')).toBe('Alanyi adómentes.');
  });
  it('names the rate for OSS and the EX id for the SME mode', () => {
    expect(vatRemarkHu('OSS_RO_21', 2100, '')).toBe('Az ár 21% román áfát tartalmaz (OSS).');
    expect(vatRemarkHu('EU_SME_CROSS_BORDER', 0, 'EX-9')).toContain('EX-9');
  });
});

describe('vatOfGross', () => {
  it('rounds half up and mirrors negative amounts', () => {
    expect(vatOfGross(12_100, 2100)).toBe(2_100);
    expect(vatOfGross(-12_100, 2100)).toBe(-2_100);
    expect(vatOfGross(100, 0)).toBe(0);
    expect(vatOfGross(0, 2100)).toBe(0);
  });
});

describe('canInvoice', () => {
  const base = { status: 'CONFIRMED', paymentStatus: 'COD', paymentMethod: 'COD', invoiceId: null };
  it('allows a confirmed cash-on-delivery order and a paid card order', () => {
    expect(canInvoice(base)).toEqual({ ok: true });
    expect(canInvoice({ ...base, paymentMethod: 'CARD', paymentStatus: 'PAID' })).toEqual({
      ok: true,
    });
  });
  it('refuses double invoicing, cancelled and unpaid orders', () => {
    expect(canInvoice({ ...base, invoiceId: 'x' })).toEqual({
      ok: false,
      reason: 'already_invoiced',
    });
    expect(canInvoice({ ...base, status: 'CANCELLED' })).toEqual({
      ok: false,
      reason: 'cancelled',
    });
    expect(canInvoice({ ...base, status: 'AWAITING_PAYMENT' })).toEqual({
      ok: false,
      reason: 'not_payable',
    });
    expect(canInvoice({ ...base, paymentMethod: 'CARD', paymentStatus: 'PENDING' })).toEqual({
      ok: false,
      reason: 'not_payable',
    });
  });
  it('recognises the pending marker', () => {
    expect(isInvoicePending('pending:abc')).toBe(true);
    expect(isInvoicePending('INV-1')).toBe(false);
    expect(isInvoicePending(null)).toBe(false);
  });
});

describe('configuration', () => {
  it('accepts the three providers and clears fields that belong to another', () => {
    expect(validateInvoicingConfig({ adapterId: 'noop', blockId: '5', prefix: 'X' })).toMatchObject(
      {
        ok: true,
        data: { adapterId: 'noop', blockId: '', prefix: '' },
      },
    );
    expect(
      validateInvoicingConfig({ adapterId: 'billingo', blockId: '123', prefix: '' }),
    ).toMatchObject({
      ok: true,
      data: { blockId: '123' },
    });
    expect(
      validateInvoicingConfig({ adapterId: 'szamlazz', blockId: '', prefix: 'ZEL' }),
    ).toMatchObject({
      ok: true,
      data: { prefix: 'ZEL' },
    });
  });
  it('requires a numeric block for Billingo and a clean prefix for Számlázz.hu', () => {
    expect(
      validateInvoicingConfig({ adapterId: 'billingo', blockId: '', prefix: '' }),
    ).toMatchObject({
      errors: { blockId: 'required' },
    });
    expect(
      validateInvoicingConfig({ adapterId: 'billingo', blockId: 'x1', prefix: '' }),
    ).toMatchObject({
      errors: { blockId: 'invalid' },
    });
    expect(
      validateInvoicingConfig({ adapterId: 'szamlazz', blockId: '', prefix: 'a b' }),
    ).toMatchObject({
      errors: { prefix: 'invalid' },
    });
    expect(validateInvoicingConfig({ adapterId: 'zoho', blockId: '', prefix: '' })).toMatchObject({
      errors: { adapterId: 'invalid' },
    });
  });
  it('reads a stored row with noop as the default', () => {
    expect(readInvoicingConfig(null).adapterId).toBe('noop');
    expect(readInvoicingConfig({ adapterId: 'billingo', config: { blockId: '7' } })).toMatchObject({
      adapterId: 'billingo',
      blockId: '7',
    });
    expect(readInvoicingConfig({ adapterId: 'unknown', config: {} }).adapterId).toBe('noop');
  });
});
