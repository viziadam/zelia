/** The frame shared by every transactional e-mail: brand header, white card, footer line. Pure. */

export type EmailColors = {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
};

export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const FONT = "Inter,'Helvetica Neue',Arial,sans-serif";

export function emailShell(a: {
  locale: string;
  brand: string;
  subject: string;
  preheader: string;
  footer: string;
  /** Already escaped HTML. */
  bodyHtml: string;
  colors: EmailColors;
}): string {
  const c = a.colors;
  return (
    `<!doctype html><html lang="${escapeHtml(a.locale)}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(a.subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:${c.bg};font-family:${FONT};color:${c.text};">` +
    `<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(a.preheader)}</span>` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:${c.surface};border:1px solid ${c.border};">` +
    `<tr><td style="padding:24px 24px 8px;font-size:22px;font-weight:600;letter-spacing:0.02em;">${escapeHtml(a.brand)}</td></tr>` +
    `<tr><td style="padding:8px 24px 24px;">${a.bodyHtml}</td></tr></table>` +
    `<p style="max-width:600px;margin:16px 0 0;font-size:12px;line-height:18px;color:${c.muted};">${escapeHtml(a.footer)}</p>` +
    `</td></tr></table></body></html>`
  );
}
