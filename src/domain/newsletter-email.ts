import { emailShell, escapeHtml, type EmailColors } from './email-layout';

export type NewsletterEmailKind = 'newsletter_confirm' | 'abandoned_cart';

type Translate = (key: string, params?: Record<string, string | number>) => string;

export type NewsletterEmailContext = {
  locale: string;
  brand: string;
  /** Absolute one-click link: the confirmation link, or the cart. */
  url: string;
  /** Absolute unsubscribe link (marketing mail only). */
  unsubscribeUrl?: string;
  /** Cart contents for the reminder. */
  items?: { name: string; quantity: number }[];
  t: Translate;
  colors: EmailColors;
};

const p = 'margin:0 0 16px;font-size:16px;line-height:24px;';

/** The double opt-in confirmation and the abandoned-cart reminder. Same frame as the other e-mails. */
export function renderNewsletterEmail(
  kind: NewsletterEmailKind,
  ctx: NewsletterEmailContext,
): { subject: string; html: string; text: string } {
  const { t, colors: c } = ctx;
  const subject = t(`subject.${kind}`);
  const intro = t(`${kind}.intro`);
  const button = t(`${kind}.button`);
  const footer = t(kind === 'newsletter_confirm' ? 'footerNewsletter' : 'footerMarketing', {
    brand: ctx.brand,
  });
  const link = `<p style="${p}"><a href="${escapeHtml(ctx.url)}" style="display:inline-block;padding:12px 20px;background:${c.text};color:${c.surface};text-decoration:none;font-weight:600;">${escapeHtml(button)}</a></p>`;
  const small = (s: string) =>
    `<p style="margin:0 0 16px;font-size:13px;line-height:18px;color:${c.muted};">${s}</p>`;

  let bodyHtml = `<p style="${p}">${escapeHtml(intro)}</p>`;
  let text = `${intro}\n\n`;
  if (kind === 'newsletter_confirm') {
    bodyHtml += link;
    bodyHtml += small(
      `${escapeHtml(t('newsletter_confirm.expiry'))}<br>${escapeHtml(t('newsletter_confirm.ignore'))}`,
    );
    bodyHtml += `<p style="margin:0;font-size:13px;line-height:18px;color:${c.muted};word-break:break-all;">${escapeHtml(ctx.url)}</p>`;
    text += `${ctx.url}\n\n${t('newsletter_confirm.expiry')}\n${t('newsletter_confirm.ignore')}\n`;
  } else {
    const items = ctx.items ?? [];
    bodyHtml += `<ul style="margin:0 0 16px;padding-left:20px;font-size:16px;line-height:24px;">${items
      .map(
        (i) =>
          `<li>${escapeHtml(i.name)} <span style="color:${c.muted};">${escapeHtml(t('abandoned_cart.quantity', { count: i.quantity }))}</span></li>`,
      )
      .join('')}</ul>`;
    bodyHtml += link;
    text += `${items.map((i) => `- ${i.name} ${t('abandoned_cart.quantity', { count: i.quantity })}`).join('\n')}\n\n${ctx.url}\n`;
    if (ctx.unsubscribeUrl) {
      bodyHtml += small(
        `<a href="${escapeHtml(ctx.unsubscribeUrl)}" style="color:${c.muted};">${escapeHtml(t('abandoned_cart.unsubscribe'))}</a>`,
      );
      text += `\n${t('abandoned_cart.unsubscribe')}: ${ctx.unsubscribeUrl}\n`;
    }
  }
  const html = emailShell({
    locale: ctx.locale,
    brand: ctx.brand,
    subject,
    preheader: t(`preheader.${kind}`),
    footer,
    colors: c,
    bodyHtml,
  });
  return { subject, html, text: `${text}\n-- \n${footer}\n` };
}
