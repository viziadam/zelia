import { emailShell, escapeHtml, type EmailColors } from './email-layout';

export type ReviewRequestContext = {
  locale: string;
  brand: string;
  firstName: string | null;
  /** One signed link per product that can be reviewed. */
  items: { name: string; url: string }[];
  t: (key: string, params?: Record<string, string | number>) => string;
  colors: EmailColors;
};

/** The request to review the products of a delivered order. Same frame as the other e-mails. */
export function renderReviewRequestEmail(ctx: ReviewRequestContext): {
  subject: string;
  html: string;
  text: string;
} {
  const { t, colors: c } = ctx;
  const subject = t('subject.review_request');
  const greeting = ctx.firstName ? t('greeting', { name: ctx.firstName }) : t('greetingAnonymous');
  const intro = t('review_request.intro');
  const link = t('review_request.link');
  const footer = t('footerReview', { brand: ctx.brand });
  const p = 'margin:0 0 16px;font-size:16px;line-height:24px;';
  const rows = ctx.items
    .map(
      (i) =>
        `<tr><td style="padding:10px 0;border-top:1px solid ${c.border};font-size:16px;">${escapeHtml(i.name)}</td>` +
        `<td align="right" style="padding:10px 0;border-top:1px solid ${c.border};"><a href="${escapeHtml(i.url)}" style="color:${c.accent};font-weight:600;">${escapeHtml(link)}</a></td></tr>`,
    )
    .join('');
  const html = emailShell({
    locale: ctx.locale,
    brand: ctx.brand,
    subject,
    preheader: t('preheader.review_request'),
    footer,
    colors: c,
    bodyHtml:
      `<p style="${p}">${escapeHtml(greeting)}</p><p style="${p}">${escapeHtml(intro)}</p>` +
      `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>`,
  });
  const text = `${greeting}\n\n${intro}\n\n${ctx.items.map((i) => `- ${i.name}\n  ${i.url}`).join('\n')}\n\n-- \n${footer}\n`;
  return { subject, html, text };
}
