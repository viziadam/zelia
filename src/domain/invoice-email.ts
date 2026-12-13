import { emailShell, escapeHtml, type EmailColors } from './email-layout';

export type InvoiceEmailContext = {
  locale: string;
  brand: string;
  orderNumber: number;
  firstName: string;
  /** The provider's invoice number, when there is one. */
  invoiceNumber: string | null;
  /** Whether the PDF is attached (the text then says so). */
  hasPdf: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  colors: EmailColors;
};

/** The e-mail that carries the invoice to the customer. Same frame as the other e-mails. */
export function renderInvoiceEmail(ctx: InvoiceEmailContext): {
  subject: string;
  html: string;
  text: string;
} {
  const { t, colors: c } = ctx;
  const params = { number: ctx.orderNumber };
  const subject = t('subject.invoice', params);
  const greeting = t('greeting', { name: ctx.firstName });
  const intro = t(ctx.hasPdf ? 'invoice.intro' : 'invoice.introNoPdf', params);
  const numberLine = ctx.invoiceNumber ? `${t('invoice.numberLabel')}: ${ctx.invoiceNumber}` : null;
  const footer = t('footerInvoice', { brand: ctx.brand });
  const p = 'margin:0 0 16px;font-size:16px;line-height:24px;';
  const html = emailShell({
    locale: ctx.locale,
    brand: ctx.brand,
    subject,
    preheader: t('preheader.invoice'),
    footer,
    colors: c,
    bodyHtml:
      `<p style="${p}">${escapeHtml(greeting)}</p><p style="${p}">${escapeHtml(intro)}</p>` +
      (numberLine ? `<p style="${p}font-weight:600;">${escapeHtml(numberLine)}</p>` : ''),
  });
  const text = `${greeting}\n\n${intro}\n${numberLine ? `\n${numberLine}\n` : ''}\n-- \n${footer}\n`;
  return { subject, html, text };
}
