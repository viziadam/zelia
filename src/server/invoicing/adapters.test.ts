import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildInvoiceDraft, type InvoiceDraft, type InvoiceOrderInput } from '@/domain/invoicing';
import { startInvoicingMock, type InvoicingMock } from '../../../tests/mocks/invoicing/server';
import { InvoicingError } from './adapter';
import { createBillingoAdapter, buildBillingoDocument, billingoVat } from './billingo';
import { createNoopAdapter } from './noop';
import { buildSzamlazzInvoiceXml, createSzamlazzAdapter, szamlazzVat } from './szamlazz';

const seller = { name: 'Példa Bt.', address: 'Budapest', taxId: '1', vatId: 'HU1', exId: '' };
const input = (over: Partial<InvoiceOrderInput> = {}): InvoiceOrderInput => ({
  number: 77,
  email: 'ana@example.ro',
  paymentMethod: 'CARD',
  vatMode: 'HU_SUBJECT_EXEMPT',
  vatRateBps: 0,
  vatNote: 'Prețul nu include TVA.',
  vatIncludedBani: 0,
  subtotalBani: 24_990,
  volumeDiscountBani: 0,
  couponDiscountBani: 0,
  pointsDiscountBani: 0,
  shippingBani: 1_500,
  codFeeBani: 0,
  totalBani: 26_490,
  shipFirstName: 'Ana',
  shipLastName: 'Popa & Fiii <test>',
  shipCounty: 'Cluj',
  shipCity: 'Cluj-Napoca',
  shipStreet: 'Strada Test 1',
  shipDetails: null,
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
      name: 'Troler "ABS"',
      variantLabel: 'Albastru',
      quantity: 1,
      unitPriceBani: 24_990,
      lineTotalBani: 24_990,
    },
  ],
  ...over,
});
const draft = (over: Partial<InvoiceOrderInput> = {}): InvoiceDraft => {
  const r = buildInvoiceDraft({
    order: input(over),
    seller,
    now: new Date('2026-12-11T10:00:00Z'),
    shippedAt: null,
    timeZone: 'Europe/Bucharest',
  });
  if (!r.ok) throw new Error(r.code);
  return r.draft;
};

let mock: InvoicingMock;
beforeAll(async () => {
  mock = await startInvoicingMock();
});
afterAll(() => mock.close());
beforeEach(() => {
  mock.state.documents.length = 0;
  mock.state.szamlak.length = 0;
  mock.state.partners.length = 0;
  mock.state.failNext = 0;
});

describe('NoopAdapter', () => {
  it('only marks the order: no number, no PDF', async () => {
    const a = createNoopAdapter();
    expect(await a.testConnection()).toMatchObject({ ok: true });
    expect(await a.createInvoice(draft())).toEqual({
      status: 'manual',
      invoiceId: 'manual-77',
      invoiceNumber: null,
      url: null,
    });
    expect(await a.getPdf({ invoiceId: 'manual-77', invoiceNumber: null })).toBeNull();
    expect(await a.cancelInvoice({ invoiceId: 'manual-77', invoiceNumber: null })).toEqual({
      cancelNumber: null,
    });
  });
});

describe('BillingoAdapter', () => {
  const adapter = (over: { apiKey?: string | null; blockId?: string } = {}) =>
    createBillingoAdapter({
      apiKey: over.apiKey === undefined ? mock.apiKey : over.apiKey,
      blockId: over.blockId ?? '5',
      baseUrl: mock.baseUrl,
    });

  it('tests the key and the block', async () => {
    expect(await adapter().testConnection()).toEqual({ ok: true, detail: 'billingo: connected' });
    expect(await adapter({ apiKey: 'wrong' }).testConnection()).toEqual({
      ok: false,
      detail: 'auth_failed',
    });
    expect(await adapter({ apiKey: null }).testConnection()).toEqual({
      ok: false,
      detail: 'not_configured',
    });
    expect(await adapter({ blockId: '' }).testConnection()).toEqual({
      ok: false,
      detail: 'no_block',
    });
  });

  it('creates the partner and the invoice with the draft lines, VAT remark and RON currency', async () => {
    const r = await adapter().createInvoice(draft());
    expect(r).toMatchObject({ status: 'issued', invoiceNumber: expect.stringMatching(/^BIL-/) });
    const doc = mock.state.documents[0]!.body as {
      currency: string;
      comment: string;
      block_id: number;
      items: { name: string; unit_price: number; vat: string; unit_price_type: string }[];
    };
    expect(doc).toMatchObject({ currency: 'RON', block_id: 5 });
    expect(doc.comment).toContain('Alanyi adómentes.');
    expect(doc.items.map((i) => [i.name, i.unit_price, i.vat, i.unit_price_type])).toEqual([
      ['Troler "ABS" – Albastru', 249.9, 'AAM', 'gross'],
      ['Szállítás / Transport', 15, 'AAM', 'gross'],
    ]);
    expect(mock.state.partners[0]).toMatchObject({
      emails: ['ana@example.ro'],
      address: { country_code: 'RO', city: 'Cluj-Napoca' },
    });
  });

  it('cancels and downloads the PDF', async () => {
    const a = adapter();
    const r = await a.createInvoice(draft());
    const pdf = await a.getPdf({ invoiceId: r.invoiceId, invoiceNumber: r.invoiceNumber });
    expect(Buffer.from(pdf!.content).toString()).toContain('%PDF');
    expect(pdf!.filename).toBe(`${r.invoiceNumber}.pdf`);
    expect(
      (await a.cancelInvoice({ invoiceId: r.invoiceId, invoiceNumber: r.invoiceNumber }))
        .cancelNumber,
    ).toBe(`${r.invoiceNumber}-ST`);
    expect(mock.state.documents[0]!.cancelled).toBe(true);
  });

  it('reports provider failures by code and refuses unsafe ids', async () => {
    mock.failNext(1);
    await expect(adapter().createInvoice(draft())).rejects.toMatchObject({ code: 'http_500' });
    await expect(
      adapter().getPdf({ invoiceId: '../x', invoiceNumber: null }),
    ).rejects.toBeInstanceOf(InvoicingError);
    await expect(adapter({ blockId: '' }).createInvoice(draft())).rejects.toMatchObject({
      code: 'no_block',
    });
  });

  it('maps VAT rates', () => {
    expect(billingoVat(0)).toBe('AAM');
    expect(billingoVat(2100)).toBe('21%');
    expect(buildBillingoDocument(draft(), 1, 2)).toMatchObject({
      partner_id: 1,
      block_id: 2,
      paid: true,
    });
  });
});

describe('SzamlazzHuAdapter', () => {
  const adapter = (over: { apiKey?: string | null; prefix?: string } = {}) =>
    createSzamlazzAdapter(
      {
        apiKey: over.apiKey === undefined ? mock.apiKey : over.apiKey,
        prefix: over.prefix ?? 'ZEL',
        baseUrl: mock.baseUrl,
      },
      fetch,
      () => '2026-12-12',
    );

  it('tests the key: a rejected key fails, an unknown probe invoice does not', async () => {
    expect(await adapter().testConnection()).toEqual({ ok: true, detail: 'szamlazz: connected' });
    expect(await adapter({ apiKey: 'wrong' }).testConnection()).toEqual({
      ok: false,
      detail: 'auth_failed',
    });
    expect(await adapter({ apiKey: null }).testConnection()).toEqual({
      ok: false,
      detail: 'not_configured',
    });
  });

  it('uploads an escaped XML invoice and reads the number from the answer', async () => {
    const r = await adapter().createInvoice(draft());
    expect(r).toMatchObject({
      status: 'issued',
      invoiceNumber: 'ZEL-2026-1',
      invoiceId: 'ZEL-2026-1',
    });
    const xml = mock.state.szamlak[0]!.xml;
    expect(xml).toContain('<megnevezes>Troler &quot;ABS&quot; – Albastru</megnevezes>');
    expect(xml).toContain('Popa &amp; Fiii &lt;test&gt;');
    expect(xml).toContain('<penznem>RON</penznem>');
    expect(xml).toContain('<bruttoErtek>249.90</bruttoErtek>');
    expect(xml).toContain('<megjegyzes>Alanyi adómentes. / Prețul nu include TVA.</megjegyzes>');
    expect(xml).toContain('<rendelesSzam>ZELIA-77</rendelesSzam>');
    expect(xml).toContain('<fizmod>Bankkártya</fizmod>');
  });

  it('cancels and downloads the PDF; an unknown invoice is a provider error', async () => {
    const a = adapter();
    const r = await a.createInvoice(draft());
    expect(
      (await a.cancelInvoice({ invoiceId: r.invoiceId, invoiceNumber: r.invoiceNumber }))
        .cancelNumber,
    ).toBe('ZEL-2026-1-ST');
    const pdf = await a.getPdf({ invoiceId: r.invoiceId, invoiceNumber: r.invoiceNumber });
    expect(Buffer.from(pdf!.content).toString()).toContain('%PDF');
    await expect(a.getPdf({ invoiceId: 'NOPE-1', invoiceNumber: 'NOPE-1' })).rejects.toMatchObject({
      code: 'provider_7',
    });
  });

  it('never puts the key into an error', async () => {
    const e = await adapter({ apiKey: 'wrong-secret-key' })
      .createInvoice(draft())
      .catch((x: unknown) => x);
    expect(String(e)).not.toContain('wrong-secret-key');
  });

  it('builds the XML for an OSS invoice with per-line VAT', () => {
    const d = draft({ vatMode: 'OSS_RO_21', vatRateBps: 2100, vatIncludedBani: 4_598 });
    const xml = buildSzamlazzInvoiceXml(d, { apiKey: 'k', prefix: '' });
    expect(xml).toContain('<afakulcs>21</afakulcs>');
    expect(xml).not.toContain('szamlaszamElotag');
    expect(szamlazzVat(0)).toBe('AAM');
  });
});
