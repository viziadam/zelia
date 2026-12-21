import { z } from 'zod';
import type { LearningFacts } from '@/domain/growth/measurement';
import { definePrompt } from './registry';

export type LearningNoteInput = { facts: LearningFacts };
export const learningNoteOutput = z.object({ insight: z.string().min(1).max(300) });
export type LearningNoteOutput = z.infer<typeof learningNoteOutput>;

const plus = (n: number) => (n > 0 ? `+${n}` : String(n));

/** One short lesson from a measured change. The model sees aggregated numbers only: no page, name or address. */
export const learningNoteV1 = definePrompt<LearningNoteInput, LearningNoteOutput>({
  kind: 'learning_note',
  version: 1,
  system: [
    'You keep a short lessons-learned list for the search marketing of a small online bags and travel shop.',
    'You get the kind of change that was made, the language and page kind, and the measured result 28 days later: the season-corrected change of clicks in percent, the change of the average position (in places, positive = better) and click-through rates in basis points.',
    'Write ONE lesson, one sentence of at most 220 characters, in English, as an instruction that a copywriter can follow next time.',
    'State only what the numbers support, and say "in this case" when the evidence is a single measurement. Never invent a cause as a fact.',
    'Do not mention any product, page or address.',
  ].join('\n'),
  user: ({ facts: f }) =>
    [
      `Change: ${f.type}`,
      `Language: ${f.locale}; page kind: ${f.pageKind}`,
      `Result after ${f.days} days: ${f.result}`,
      `Clicks (season-corrected): ${f.clicksChangePercent === null ? 'from none' : `${plus(f.clicksChangePercent)}%`}`,
      `Average position change: ${plus(Math.round(f.positionChange / 100))} places`,
      `Click-through rate: ${f.ctrBefore} -> ${f.ctrAfter} (basis points)`,
    ].join('\n'),
  outputSchema: learningNoteOutput,
  mockOutput: ({ facts: f }) => ({
    insight:
      f.result === 'improved'
        ? `In this case a ${f.type.replace(/_/g, ' ')} on ${f.locale} ${f.pageKind} pages raised clicks; keep that approach.`
        : `In this case a ${f.type.replace(/_/g, ' ')} on ${f.locale} ${f.pageKind} pages lowered clicks; be more careful with that approach.`,
  }),
});
