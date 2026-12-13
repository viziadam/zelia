import { emailShell, escapeHtml, type EmailColors } from './email-layout';
import type { CostBearer } from './withdrawal';

export type WithdrawalEmailContext = {
  locale: string;
  brand: string;
  orderNumber: number;
  /** The customer's name when known; the greeting is then personal. */
  name: string | null;
  /** The shop's return address (empty until the owner sets it) and instructions (empty = the default text). */
  returnAddress: string;
  instructions: string;
  costBearer: CostBearer;
  t: (key: string, params?: Record<string, string | number>) => string;
  colors: EmailColors;
};

const p = 'margin:0 0 16px;font-size:16px;line-height:24px;';

/**
 * The e-mail that confirms a withdrawal notice (S4.3): the confirmation of receipt, the 14-day
 * period for sending the goods back, the return address and instructions, and who bears the cost.
 */
export function renderWithdrawalEmail(ctx: WithdrawalEmailContext): {
  subject: string;
  html: string;
  text: string;
} {
  const { t, colors: c } = ctx;
  const subject = t('subject.withdrawal_received', { number: ctx.orderNumber });
  const greeting = ctx.name ? t('greeting', { name: ctx.name }) : t('greetingAnonymous');
  const intro = t('withdrawal_received.intro', { number: ctx.orderNumber });
  const deadline = t('withdrawal_received.deadline');
  const cost =
    ctx.costBearer === 'SELLER'
      ? t('withdrawal_received.costSeller', { brand: ctx.brand })
      : t('withdrawal_received.costCustomer');
  const instructions = ctx.instructions.trim() || t('withdrawal_received.instructionsDefault');
  const address = ctx.returnAddress.trim();
  const footer = t('footerWithdrawal', { brand: ctx.brand });
  const heading = (s: string) =>
    `<p style="margin:0 0 6px;font-size:16px;line-height:24px;font-weight:600;">${escapeHtml(s)}</p>`;
  const multiline = (s: string) => escapeHtml(s).replace(/\r?\n/g, '<br>');

  const html = emailShell({
    locale: ctx.locale,
    brand: ctx.brand,
    subject,
    preheader: t('preheader.withdrawal_received'),
    footer,
    colors: c,
    bodyHtml:
      `<p style="${p}">${escapeHtml(greeting)}</p><p style="${p}">${escapeHtml(intro)}</p>` +
      `<p style="${p}font-weight:600;">${escapeHtml(deadline)}</p>` +
      (address
        ? heading(t('withdrawal_received.addressTitle')) +
          `<p style="${p}">${multiline(address)}</p>`
        : '') +
      heading(t('withdrawal_received.instructionsTitle')) +
      `<p style="${p}">${multiline(instructions)}</p>` +
      `<p style="${p}">${escapeHtml(cost)}</p>`,
  });
  const text =
    `${greeting}\n\n${intro}\n\n${deadline}\n\n` +
    (address ? `${t('withdrawal_received.addressTitle')}:\n${address}\n\n` : '') +
    `${t('withdrawal_received.instructionsTitle')}:\n${instructions}\n\n${cost}\n\n-- \n${footer}\n`;
  return { subject, html, text };
}
