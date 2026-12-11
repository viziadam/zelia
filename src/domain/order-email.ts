import { formatMoney, type Bani, type Locale } from './money';

export type OrderEmailKind = 'order_confirmation' | 'order_shipped' | 'order_cancelled';
export const ORDER_EMAIL_KINDS: readonly OrderEmailKind[] = [
  'order_confirmation',
  'order_shipped',
  'order_cancelled',
];
export const isOrderEmailKind = (v: unknown): v is OrderEmailKind =>
  typeof v === 'string' && (ORDER_EMAIL_KINDS as readonly string[]).includes(v);

/** Everything an order e-mail needs, taken from the order's own snapshot (never from live catalog data). */
export type OrderEmailData = {
  locale: Locale;
  number: number;
  firstName: string;
  paymentMethod: 'COD' | 'CARD';
  paid: boolean;
  items: { name: string; variantLabel: string | null; quantity: number; lineTotalBani: Bani }[];
  subtotalBani: Bani;
  discountBani: Bani;
  shippingBani: Bani;
  codFeeBani: Bani;
  totalBani: Bani;
  vatNote: string;
  /** Shipping address as printed lines. */
  addressLines: string[];
  /** ISO calendar date (YYYY-MM-DD) or null. */
  expectedDeliveryDate: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
};

export type OrderEmailContext = {
  brand: string;
  /** Absolute URL of the withdrawal form page and of the returns information page. */
  withdrawalFormUrl: string;
  returnsUrl: string;
  /** Looks up a message in the e-mail catalogue of the order's language; `{param}` placeholders are filled. */
  t: (key: string, params?: Record<string, string | number>) => string;
  /** Formats an ISO calendar date for the language. */
  formatDate: (iso: string) => string;
  /** Design token colours (hex). */
  colors: {
    bg: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    accent: string;
  };
};

export type RenderedEmail = { subject: string; preheader: string; html: string; text: string };

export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Only http(s) links are allowed in e-mails (tracking URLs come from a carrier / the admin). */
const safeUrl = (u: string | null): string | null => (u && /^https?:\/\//i.test(u) ? u : null);

type Block = { html: string; text: string };

const FONT = "Inter,'Helvetica Neue',Arial,sans-serif";

/** Builds subject, HTML and plain-text bodies. Pure: no I/O, no framework. */
export function renderOrderEmail(
  kind: OrderEmailKind,
  d: OrderEmailData,
  ctx: OrderEmailContext,
): RenderedEmail {
  const { t, colors: c } = ctx;
  const money = (b: Bani) => formatMoney(b, d.locale);
  const blocks: Block[] = [];
  const paragraph = (s: string, opts: { strong?: boolean } = {}) =>
    s &&
    blocks.push({
      html: `<p style="margin:0 0 16px;font-size:16px;line-height:24px;${opts.strong ? 'font-weight:600;' : ''}">${escapeHtml(s)}</p>`,
      text: s,
    });
  const link = (label: string, url: string) =>
    blocks.push({
      html: `<p style="margin:0 0 16px;font-size:16px;line-height:24px;"><a href="${escapeHtml(url)}" style="color:${c.accent};text-decoration:underline;">${escapeHtml(label)}</a></p>`,
      text: `${label}: ${url}`,
    });

  paragraph(t('greeting', { name: d.firstName }));

  if (kind === 'order_confirmation') {
    paragraph(t('confirmation.intro'));
    paragraph(
      d.paymentMethod === 'COD'
        ? t('confirmation.paymentCod', { amount: money(d.totalBani) })
        : d.paid
          ? t('confirmation.paymentCardPaid')
          : '',
    );
    if (d.expectedDeliveryDate) {
      paragraph(t('confirmation.delivery', { date: ctx.formatDate(d.expectedDeliveryDate) }), {
        strong: true,
      });
    }
  } else if (kind === 'order_shipped') {
    paragraph(t('shipped.intro'));
    if (d.carrier) paragraph(t('shipped.carrier', { carrier: d.carrier }));
    if (d.trackingNumber) paragraph(t('shipped.tracking', { tracking: d.trackingNumber }));
    const url = safeUrl(d.trackingUrl);
    if (url) link(t('shipped.trackLink'), url);
    if (d.expectedDeliveryDate) {
      paragraph(t('confirmation.delivery', { date: ctx.formatDate(d.expectedDeliveryDate) }), {
        strong: true,
      });
    }
  } else {
    paragraph(t('cancelled.intro'));
    if (d.paymentMethod === 'CARD') paragraph(t('cancelled.refundCard'));
    paragraph(t('cancelled.contact'));
  }

  // Order summary (also in the shipped and cancelled mails, so each one is self-contained).
  const rows = d.items.map((i) => {
    const name = i.variantLabel ? `${i.name} – ${i.variantLabel}` : i.name;
    return {
      name,
      qty: t('labels.quantity', { count: i.quantity }),
      total: money(i.lineTotalBani),
    };
  });
  const totals: { label: string; value: string; strong?: boolean }[] = [
    { label: t('labels.subtotal'), value: money(d.subtotalBani) },
  ];
  if (d.discountBani > 0)
    totals.push({ label: t('labels.discount'), value: `-${money(d.discountBani)}` });
  totals.push({
    label: t('labels.shipping'),
    value: d.shippingBani === 0 ? t('labels.free') : money(d.shippingBani),
  });
  if (d.codFeeBani > 0) totals.push({ label: t('labels.codFee'), value: money(d.codFeeBani) });
  totals.push({ label: t('labels.total'), value: money(d.totalBani), strong: true });

  const cell =
    'padding:8px 0;font-size:14px;line-height:20px;border-bottom:1px solid ' + c.border + ';';
  blocks.push({
    html:
      `<h2 style="margin:24px 0 8px;font-size:18px;line-height:24px;font-weight:600;">${escapeHtml(t('labels.order', { number: d.number }))}</h2>` +
      `<p style="margin:0 0 4px;font-size:14px;color:${c.muted};">${escapeHtml(t('labels.items'))}</p>` +
      `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">` +
      rows
        .map(
          (r) =>
            `<tr><td style="${cell}">${escapeHtml(r.name)}<br><span style="color:${c.muted};">${escapeHtml(r.qty)}</span></td>` +
            `<td align="right" style="${cell}white-space:nowrap;">${escapeHtml(r.total)}</td></tr>`,
        )
        .join('') +
      totals
        .map(
          (r) =>
            `<tr><td style="padding:6px 0;font-size:14px;${r.strong ? 'font-weight:600;font-size:16px;' : `color:${c.muted};`}">${escapeHtml(r.label)}</td>` +
            `<td align="right" style="padding:6px 0;font-size:14px;white-space:nowrap;${r.strong ? 'font-weight:600;font-size:16px;' : ''}">${escapeHtml(r.value)}</td></tr>`,
        )
        .join('') +
      `</table>`,
    text:
      `${t('labels.order', { number: d.number })}\n` +
      rows.map((r) => `- ${r.name} (${r.qty}) ${r.total}`).join('\n') +
      '\n' +
      totals.map((r) => `${r.label}: ${r.value}`).join('\n'),
  });
  if (d.vatNote) {
    blocks.push({
      html: `<p style="margin:8px 0 0;font-size:13px;line-height:18px;color:${c.muted};">${escapeHtml(d.vatNote)}</p>`,
      text: d.vatNote,
    });
  }

  if (d.addressLines.length > 0) {
    blocks.push({
      html:
        `<h3 style="margin:24px 0 4px;font-size:14px;font-weight:600;">${escapeHtml(t('labels.address'))}</h3>` +
        `<p style="margin:0;font-size:14px;line-height:20px;">${d.addressLines.map(escapeHtml).join('<br>')}</p>`,
      text: `${t('labels.address')}\n${d.addressLines.join('\n')}`,
    });
  }

  if (kind === 'order_confirmation') {
    blocks.push({
      html:
        `<h3 style="margin:24px 0 4px;font-size:14px;font-weight:600;">${escapeHtml(t('labels.withdrawalTitle'))}</h3>` +
        `<p style="margin:0;font-size:14px;line-height:20px;">${escapeHtml(t('labels.withdrawalText'))} ` +
        `<a href="${escapeHtml(ctx.withdrawalFormUrl)}" style="color:${c.accent};">${escapeHtml(t('labels.withdrawalForm'))}</a> · ` +
        `<a href="${escapeHtml(ctx.returnsUrl)}" style="color:${c.accent};">${escapeHtml(t('labels.returnsInfo'))}</a></p>`,
      text:
        `${t('labels.withdrawalTitle')}\n${t('labels.withdrawalText')}\n` +
        `${t('labels.withdrawalForm')}: ${ctx.withdrawalFormUrl}\n${t('labels.returnsInfo')}: ${ctx.returnsUrl}`,
    });
  }

  const subject = t(`subject.${kind}`, { number: d.number });
  const preheader = t(`preheader.${kind}`);
  const footer = t('footer', { brand: ctx.brand });
  const body = blocks.map((b) => b.html).join('');
  const html =
    `<!doctype html><html lang="${d.locale}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:${c.bg};font-family:${FONT};color:${c.text};">` +
    `<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:${c.surface};border:1px solid ${c.border};">` +
    `<tr><td style="padding:24px 24px 8px;font-size:22px;font-weight:600;letter-spacing:0.02em;">${escapeHtml(ctx.brand)}</td></tr>` +
    `<tr><td style="padding:8px 24px 24px;">${body}</td></tr></table>` +
    `<p style="max-width:600px;margin:16px 0 0;font-size:12px;line-height:18px;color:${c.muted};">${escapeHtml(footer)}</p>` +
    `</td></tr></table></body></html>`;
  const text = `${blocks
    .map((b) => b.text)
    .filter(Boolean)
    .join('\n\n')}\n\n-- \n${footer}\n`;
  return { subject, preheader, html, text };
}
