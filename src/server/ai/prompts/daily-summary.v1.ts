import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import type { SummaryFacts } from '@/domain/growth/daily-summary';
import { definePrompt } from './registry';

export type DailySummaryInput = { locale: VoiceLocale; period: string; facts: SummaryFacts };
export const dailySummaryOutput = z.object({ summary: z.string().min(1).max(1200) });
export type DailySummaryOutput = z.infer<typeof dailySummaryOutput>;

const LANGUAGE: Record<VoiceLocale, string> = { ro: 'Romanian', hu: 'Hungarian', en: 'English' };

/** The five-sentence morning summary of the growth overview. Numbers only; nothing is invented. */
export const dailySummaryV1 = definePrompt<DailySummaryInput, DailySummaryOutput>({
  kind: 'daily_summary',
  version: 1,
  system: [
    'You write the morning summary for the owner of a small online bags and travel shop.',
    'You get aggregated numbers of the last period and of the period before it.',
    'Write exactly five short sentences: what changed most, what likely matters, one thing to do today.',
    'Use only the numbers given. Never invent a cause as a fact: say "possibly" when you guess.',
    'No headings, no lists, no greetings. Write in the language requested.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Period: ${i.period}`,
      ...i.facts.lines,
      `Recommendations waiting for a decision: ${i.facts.pendingRecommendations}`,
      `Recommendations applied in the last 7 days: ${i.facts.appliedLast7Days}`,
    ].join('\n'),
  outputSchema: dailySummaryOutput,
  mockOutput: (i) => ({
    summary:
      i.locale === 'en'
        ? 'Clicks changed against the previous period. Impressions moved with them. Click-through rate is the number to watch. Some recommendations are waiting for you. Decide on them today.'
        : 'A kattintások az előző időszakhoz képest változtak. A megjelenések együtt mozogtak velük. A találati arány a figyelendő szám. Néhány javaslat vár a döntésedre. Ma érdemes dönteni róluk.',
  }),
});
