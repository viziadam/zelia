/**
 * The e-mail to the owner when the monthly AI budget reaches 80 % or is used up (S7.1). Always Hungarian, from
 * the admin catalogue through `t`. Pure.
 */
import { emailShell, escapeHtml, type EmailColors } from '../email-layout';
import type { BudgetAlertLevel } from './ai-cost';

type T = (key: string, params?: Record<string, string | number>) => string;

export function renderBudgetAlert(a: {
  brand: string;
  level: BudgetAlertLevel;
  spentUsd: string;
  budgetUsd: string;
  percent: number;
  url: string;
  t: T;
  colors: EmailColors;
}): { subject: string; html: string; text: string } {
  const { t, colors: c } = a;
  const params = { spent: a.spentUsd, budget: a.budgetUsd, percent: a.percent };
  const subject = t(`ai.alert.${a.level}.subject`, params);
  const lead = t(`ai.alert.${a.level}.lead`, params);
  const advice = t(`ai.alert.${a.level}.advice`);
  const text = `${lead}\n\n${advice}\n\n${a.url}\n`;
  const html = emailShell({
    locale: 'hu',
    brand: a.brand,
    subject,
    preheader: lead,
    footer: t('ai.alert.footer'),
    bodyHtml:
      `<p style="margin:0 0 12px;font-size:15px;line-height:22px;">${escapeHtml(lead)}</p>` +
      `<p style="margin:0 0 16px;font-size:14px;line-height:21px;color:${c.muted};">${escapeHtml(advice)}</p>` +
      `<p style="margin:0;"><a href="${escapeHtml(a.url)}" style="display:inline-block;padding:10px 18px;background:${c.text};color:${c.surface};text-decoration:none;font-size:14px;">${escapeHtml(t('ai.alert.open'))}</a></p>`,
    colors: c,
  });
  return { subject, html, text };
}
