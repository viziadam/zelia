import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { renderBudgetAlert } from '@/domain/growth/ai-budget-email';
import {
  alertToSend,
  budgetState,
  microToUsd,
  type BudgetAlertLevel,
  type BudgetState,
} from '@/domain/growth/ai-cost';
import { prisma } from '@/server/db';
import { absoluteUrl } from '@/server/email/send-account-email';
import { emailColors } from '@/server/email/shared';
import { resolveMail } from '@/server/email/transport';
import { ownerEmails } from '@/server/growth/digest';
import { getStoreInfo } from '@/server/store-settings';
import { liveDeps, monthKey, monthSpend } from './runner';

export type BudgetStatus = {
  month: string;
  spentMicro: number;
  budgetMicro: number;
  state: BudgetState;
  percent: number;
};

export async function getBudgetStatus(now = new Date()): Promise<BudgetStatus> {
  const deps = { ...(await liveDeps()), now: () => now };
  const spentMicro = await monthSpend(deps);
  return {
    month: monthKey(now),
    spentMicro,
    budgetMicro: deps.settings.budgetMicro,
    ...budgetState(spentMicro, deps.settings.budgetMicro),
  };
}

const NOTIFIED_KEY = 'ai.budget.notified';

async function lastNotified(): Promise<{ month: string; level: BudgetAlertLevel } | null> {
  const row = await prisma.setting.findUnique({ where: { key: NOTIFIED_KEY } });
  const v = row?.value as { month?: unknown; level?: unknown } | null;
  return v && typeof v.month === 'string' && (v.level === 'warn' || v.level === 'exhausted')
    ? { month: v.month, level: v.level }
    : null;
}

const usd = (micro: number) => microToUsd(micro).toFixed(2);

/** Sends the 80 % warning / stop notice to the owners, once each per month. Returns what was sent. */
export async function checkBudgetAlert(now = new Date()): Promise<BudgetAlertLevel | null> {
  const status = await getBudgetStatus(now);
  const level = alertToSend(status.state, await lastNotified(), status.month);
  if (!level) return null;
  const brand = (await getStoreInfo()).brandName;
  const { transport, from } = await resolveMail(brand);
  const recipients = await ownerEmails();
  if (!transport || !recipients.length) return null; // tried again on the next tick
  const t = createTranslator('hu', await loadAdminMessages('hu'));
  const mail = renderBudgetAlert({
    brand,
    level,
    spentUsd: usd(status.spentMicro),
    budgetUsd: usd(status.budgetMicro),
    percent: status.percent,
    url: await absoluteUrl('/admin/growth/ai'),
    t,
    colors: emailColors,
  });
  for (const to of recipients)
    await transport.send({ to, from, subject: mail.subject, html: mail.html, text: mail.text });
  const value = { month: status.month, level };
  await prisma.setting.upsert({
    where: { key: NOTIFIED_KEY },
    create: { key: NOTIFIED_KEY, value },
    update: { value },
  });
  return level;
}
