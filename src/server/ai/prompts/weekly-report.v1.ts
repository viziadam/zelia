import { z } from 'zod';
import { weekFactLines, type WeekFacts } from '@/domain/growth/weekly-report';
import { definePrompt } from './registry';

export type WeeklyReportInput = { facts: WeekFacts };
export const weeklyReportOutput = z.object({ report: z.string().min(1).max(1500) });
export type WeeklyReportOutput = z.infer<typeof weeklyReportOutput>;

/** The short weekly SEO summary for the owner, in Hungarian. Aggregated numbers only; nothing is invented. */
export const weeklyReportV1 = definePrompt<WeeklyReportInput, WeeklyReportOutput>({
  kind: 'weekly_report',
  version: 1,
  system: [
    'You write the weekly search engine optimisation summary for the owner of a small online bags and travel shop.',
    'You get aggregated numbers of the last week and of the week before it, how many changes were applied, and how earlier changes turned out 28 days later.',
    'Write in Hungarian, four to six short sentences, plain language, no headings and no lists: what changed, what was applied, what earlier changes achieved, and what matters most next week.',
    'Use only the numbers given. Never invent a cause as a fact: say "valószínűleg" when you guess. If a number is unknown, leave it out.',
    'Do not name pages, products or addresses: you have none. Do not greet.',
  ].join('\n'),
  user: ({ facts }) => weekFactLines(facts).join('\n'),
  outputSchema: weeklyReportOutput,
  mockOutput: ({ facts: f }) => {
    const clicks = f.kpis.find((k) => k.key === 'clicks');
    const change =
      clicks?.deltaPercent === null || clicks === undefined
        ? 'A kattintások változása még nem ismert.'
        : `A kattintások ${clicks.deltaPercent >= 0 ? 'nőttek' : 'csökkentek'} az előző héthez képest (${clicks.deltaPercent > 0 ? '+' : ''}${clicks.deltaPercent}%).`;
    const applied = f.applied.reduce((n, a) => n + a.count, 0);
    return {
      report: [
        change,
        `A héten ${applied} változtatás lépett életbe.`,
        `A korábbi változtatások közül ${f.outcomes.improved} javult, ${f.outcomes.worsened} romlott.`,
        `${f.pending} javaslat vár a döntésedre.`,
      ].join(' '),
    };
  },
});
