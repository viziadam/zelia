import { emailShell, escapeHtml, type EmailColors } from './email-layout';

export type AccountEmailKind = 'password_reset';

export type AccountEmailContext = {
  locale: string;
  brand: string;
  firstName: string | null;
  /** Absolute, one-time link. */
  url: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  colors: EmailColors;
};

/** Account e-mails (password reset). Same frame and language catalogue as the order e-mails. */
export function renderAccountEmail(
  kind: AccountEmailKind,
  ctx: AccountEmailContext,
): { subject: string; html: string; text: string } {
  const { t, colors: c } = ctx;
  const subject = t(`subject.${kind}`);
  const greeting = ctx.firstName ? t('greeting', { name: ctx.firstName }) : t('greetingAnonymous');
  const intro = t(`${kind}.intro`);
  const button = t(`${kind}.button`);
  const expiry = t(`${kind}.expiry`);
  const ignore = t(`${kind}.ignore`);
  const p = 'margin:0 0 16px;font-size:16px;line-height:24px;';
  const html = emailShell({
    locale: ctx.locale,
    brand: ctx.brand,
    subject,
    preheader: t(`preheader.${kind}`),
    footer: t('footerAccount', { brand: ctx.brand }),
    colors: c,
    bodyHtml:
      `<p style="${p}">${escapeHtml(greeting)}</p><p style="${p}">${escapeHtml(intro)}</p>` +
      `<p style="${p}"><a href="${escapeHtml(ctx.url)}" style="display:inline-block;padding:12px 20px;background:${c.text};color:${c.surface};text-decoration:none;font-weight:600;">${escapeHtml(button)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;line-height:18px;color:${c.muted};">${escapeHtml(expiry)}<br>${escapeHtml(ignore)}</p>` +
      `<p style="margin:0;font-size:13px;line-height:18px;color:${c.muted};word-break:break-all;">${escapeHtml(ctx.url)}</p>`,
  });
  const text = `${greeting}\n\n${intro}\n${ctx.url}\n\n${expiry}\n${ignore}\n\n-- \n${t('footerAccount', { brand: ctx.brand })}\n`;
  return { subject, html, text };
}
