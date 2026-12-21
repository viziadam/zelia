import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { buildOverview } from '@/domain/growth/overview';
import {
  isReportDue,
  kpiFacts,
  limitReport,
  pickTodos,
  renderWeeklyMail,
  weekKey,
  type WeekFacts,
  type WeeklyReport,
} from '@/domain/growth/weekly-report';
import type { Opportunity } from '@/domain/growth/opportunities';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';
import { runAi, type AiDeps, type AiTaskDef } from '@/server/ai/runner';
import {
  weeklyReportV1,
  type WeeklyReportInput,
  type WeeklyReportOutput,
} from '@/server/ai/prompts/weekly-report.v1';
import { absoluteUrl } from '@/server/email/send-account-email';
import { emailColors } from '@/server/email/shared';
import { resolveMail } from '@/server/email/transport';
import { getStoreInfo } from '@/server/store-settings';
import { ownerEmails, getDigestSettings } from './digest';
import { bucharestDay, bucharestParts } from './gsc-run';
import { detectOpportunities } from './opportunities';
import { loadOverviewInput } from './overview';

const REPORT_KEY = 'growth.weeklyReport';
const DAY = 86_400_000;

export async function getWeeklyReport(): Promise<WeeklyReport | null> {
  const row = await prisma.setting.findUnique({ where: { key: REPORT_KEY } });
  const v = row?.value as Partial<WeeklyReport> | null | undefined;
  return v && typeof v.week === 'string' && v.facts && Array.isArray(v.todos)
    ? (v as WeeklyReport)
    : null;
}

async function saveWeeklyReport(r: WeeklyReport): Promise<void> {
  const value = r as unknown as Prisma.InputJsonValue;
  await prisma.setting.upsert({
    where: { key: REPORT_KEY },
    create: { key: REPORT_KEY, value },
    update: { value },
  });
}

/** What the report says: the last 7 days against the 7 before, what was applied and measured in them. */
export async function loadWeekFacts(now = new Date()): Promise<WeekFacts> {
  const overview = buildOverview(await loadOverviewInput(7, 'all', now));
  const since = new Date(now.getTime() - 7 * DAY);

  const appliedRows = await prisma.recommendation.groupBy({
    by: ['type'],
    where: { appliedAt: { gte: since, lte: now } },
    _count: { _all: true },
  });
  const measured = await prisma.recommendation.findMany({
    where: { status: 'measured' },
    select: { outcome: true },
    orderBy: { appliedAt: 'desc' },
    take: 200,
  });
  const outcomes = { improved: 0, neutral: 0, worsened: 0 };
  for (const m of measured) {
    const o = m.outcome as { result?: string; measuredAt?: string } | null;
    if (!o?.measuredAt || new Date(o.measuredAt) < since) continue;
    if (o.result === 'improved' || o.result === 'neutral' || o.result === 'worsened')
      outcomes[o.result]++;
  }
  return {
    range: overview.range,
    kpis: kpiFacts(overview.kpis),
    applied: appliedRows
      .map((r) => ({ type: r.type, count: r._count._all }))
      .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
    outcomes,
    pending: await prisma.recommendation.count({ where: { status: { in: ['new', 'approved'] } } }),
    learned: await prisma.learningNote.count({ where: { createdAt: { gte: since } } }),
  };
}

export type WeeklyDeps = {
  facts(now: Date): Promise<WeekFacts>;
  opportunities(now: Date): Promise<Opportunity[]>;
  save(report: WeeklyReport): Promise<void>;
  ai?: AiDeps;
};

export const liveWeeklyDeps: WeeklyDeps = {
  facts: loadWeekFacts,
  opportunities: async (now) => (await detectOpportunities(now)).list,
  save: saveWeeklyReport,
};

export type WeeklyOutcome = {
  report: WeeklyReport;
  /** Why there is no written summary: the AI is not connected or the month's budget is spent. */
  narrative: 'written' | 'not_connected' | 'budget' | 'failed';
};

/**
 * Makes the report of the week: the numbers and the to-dos from collected data, and (when the AI is connected and
 * within budget) a short Hungarian summary from Sonnet. Without the AI the numbers are still saved.
 */
export async function generateWeeklyReport(
  now = new Date(),
  deps: WeeklyDeps = liveWeeklyDeps,
): Promise<WeeklyOutcome> {
  const facts = await deps.facts(now);
  const todos = pickTodos(await deps.opportunities(now));
  const task: AiTaskDef<WeeklyReportInput, WeeklyReportOutput> = {
    kind: weeklyReportV1.kind,
    promptVersion: weeklyReportV1.version,
    prefix: () => [weeklyReportV1.system],
    user: weeklyReportV1.user,
    schema: weeklyReportV1.outputSchema,
    mockOutput: weeklyReportV1.mockOutput,
  };
  const out = await runAi(task, { facts }, { now: true, deps: deps.ai });
  const narrative =
    out.status === 'done'
      ? 'written'
      : out.status === 'skipped'
        ? out.reason === 'not_connected'
          ? 'not_connected'
          : 'budget'
        : 'failed';
  const report: WeeklyReport = {
    week: weekKey(bucharestDay(now)),
    generatedAt: now.toISOString(),
    narrative: out.status === 'done' ? limitReport(out.output.report) : null,
    facts,
    todos,
  };
  await deps.save(report);
  return { report, narrative };
}

/** E-mails the report to the owners; true when at least one message went out. */
export async function sendWeeklyReport(
  report: WeeklyReport,
  to?: string[],
): Promise<'sent' | 'no_transport' | 'no_recipient'> {
  const brand = (await getStoreInfo()).brandName;
  const { transport, from } = await resolveMail(brand);
  if (!transport) return 'no_transport';
  const recipients = to ?? (await ownerEmails());
  if (!recipients.length) return 'no_recipient';
  const t = createTranslator('hu', await loadAdminMessages('hu'));
  const mail = renderWeeklyMail({
    brand,
    report,
    reportUrl: await absoluteUrl('/admin/growth/seo-report'),
    opportunitiesUrl: await absoluteUrl('/admin/growth/opportunities'),
    settingsUrl: await absoluteUrl('/admin/growth/digest'),
    t,
    colors: emailColors,
  });
  for (const r of recipients)
    await transport.send({ to: r, from, subject: mail.subject, html: mail.html, text: mail.text });
  return 'sent';
}

/**
 * The worker's weekly step: from Monday 08:00 (Bucharest) the report of the week is made once, and e-mailed to
 * the owners when they have switched the e-mail summaries on (the same switch as the daily summary).
 */
export async function runWeeklyReportIfDue(now = new Date()): Promise<WeeklyOutcome | null> {
  const { day, hour } = bucharestParts(now);
  const last = await getWeeklyReport();
  if (!isReportDue(day, hour, last?.week ?? null)) return null;
  const out = await generateWeeklyReport(now);
  // TODO(owner-decision): a separate switch for the weekly e-mail (it shares the daily summary's switch for now).
  if ((await getDigestSettings()).enabled) await sendWeeklyReport(out.report);
  return out;
}
