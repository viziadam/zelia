import { limitSentences, summaryFacts } from '@/domain/growth/daily-summary';
import { prisma } from '@/server/db';
import { bucharestDay } from '@/server/growth/gsc-run';
import { getOverview } from '@/server/growth/overview';
import {
  dailySummaryV1,
  type DailySummaryInput,
  type DailySummaryOutput,
} from './prompts/daily-summary.v1';
import { runAi, type AiDeps, type AiTaskDef } from './runner';

export type StoredSummary = { day: string; text: string };
const key = (locale: string) => `growth.summary.${locale}`;
const PERIOD_DAYS = 28;

export async function getDailySummary(locale: 'hu' | 'en'): Promise<StoredSummary | null> {
  const row = await prisma.setting.findUnique({ where: { key: key(locale) } });
  const v = row?.value as Partial<StoredSummary> | null | undefined;
  return v && typeof v.day === 'string' && typeof v.text === 'string'
    ? { day: v.day, text: v.text }
    : null;
}

export type SummaryOutcome = 'done' | 'not_connected' | 'budget' | 'failed';

/**
 * Writes (or refreshes) the summary of today for one admin language. Sync, Haiku, a few hundred tokens: the
 * cost is a fraction of a cent. The model gets aggregated numbers only.
 */
export async function generateDailySummary(
  locale: 'hu' | 'en',
  opts: { deps?: AiDeps; now?: Date } = {},
): Promise<SummaryOutcome> {
  const now = opts.now ?? new Date();
  const { overview, todos } = await getOverview(PERIOD_DAYS, 'all', locale, now);
  const facts = summaryFacts(overview.kpis, todos.pendingRecommendations, todos.autoApplied);
  // An internal text for the owner: the customer-facing brand voice does not belong in its prompt.
  const task: AiTaskDef<DailySummaryInput, DailySummaryOutput> = {
    kind: dailySummaryV1.kind,
    promptVersion: dailySummaryV1.version,
    prefix: () => [dailySummaryV1.system],
    user: dailySummaryV1.user,
    schema: dailySummaryV1.outputSchema,
    mockOutput: dailySummaryV1.mockOutput,
  };
  const out = await runAi(
    task,
    { locale, period: `${overview.range.from} to ${overview.range.to}`, facts },
    { now: true, deps: opts.deps },
  );
  if (out.status === 'skipped') return out.reason === 'not_connected' ? 'not_connected' : 'budget';
  if (out.status !== 'done') return 'failed';
  const value = { day: bucharestDay(now), text: limitSentences(out.output.summary) };
  await prisma.setting.upsert({
    where: { key: key(locale) },
    create: { key: key(locale), value },
    update: { value },
  });
  return 'done';
}
