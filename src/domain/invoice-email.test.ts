import { describe, expect, it } from 'vitest';
import { renderInvoiceEmail } from './invoice-email';

const t = (key: string, params: Record<string, string | number> = {}) =>
  `${key}${params.number !== undefined ? `#${params.number}` : ''}${params.name ? `:${params.name}` : ''}`;
const colors = {
  bg: '#fff',
  surface: '#fff',
  text: '#000',
  muted: '#666',
  border: '#ccc',
  accent: '#a00',
};
const base = {
  locale: 'ro',
  brand: 'Brand <&>',
  orderNumber: 12,
  firstName: 'Ana',
  invoiceNumber: 'ZEL-1',
  hasPdf: true,
  t,
  colors,
};

describe('renderInvoiceEmail', () => {
  it('says the PDF is attached and shows the invoice number', () => {
    const r = renderInvoiceEmail(base);
    expect(r.subject).toBe('subject.invoice#12');
    expect(r.text).toContain('invoice.intro#12');
    expect(r.text).toContain('invoice.numberLabel: ZEL-1');
    expect(r.html).toContain('ZEL-1');
  });
  it('uses the no-PDF wording and omits the number line when there is none', () => {
    const r = renderInvoiceEmail({ ...base, hasPdf: false, invoiceNumber: null });
    expect(r.text).toContain('invoice.introNoPdf#12');
    expect(r.text).not.toContain('numberLabel');
  });
  it('escapes the brand in HTML', () => {
    expect(renderInvoiceEmail(base).html).toContain('Brand &lt;&amp;&gt;');
  });
});
