import { z } from 'zod';
import type { ReviewFacts } from '@/domain/growth/campaign-report';
import { definePrompt } from './registry';

export type CampaignReviewInput = { facts: ReviewFacts };
export const campaignReviewOutput = z.object({ insight: z.string().min(1).max(300) });
export type CampaignReviewOutput = z.infer<typeof campaignReviewOutput>;

const ron = (bani: number) => (bani / 100).toFixed(2);
const roas = (v: number | null) => (v === null ? 'n/a' : `${v}%`);

/** One lesson for next month's plan from a month's campaign numbers. The model sees aggregates only. */
export const campaignReviewV1 = definePrompt<CampaignReviewInput, CampaignReviewOutput>({
  kind: 'campaign_review',
  version: 1,
  system: [
    'You review the marketing results of one month for a small online bags and travel shop in Romania.',
    'You get totals and per channel (e-mail, social, Google ads, Meta ads, other) the number of orders, revenue and cost in RON, and the return on ad spend (ROAS, revenue divided by cost in percent; only ads have a cost), plus the best campaigns.',
    'Write ONE lesson for planning next month: one sentence of at most 250 characters, in English, as an instruction the planner can follow.',
    'State only what the numbers support; with few orders say "in this case". Never invent a cause as a fact, and never advise raising a budget without naming the channel that earned it.',
    'Do not mention any person, address or order.',
  ].join('\n'),
  user: ({ facts: f }) =>
    [
      `Month: ${f.month}`,
      `Total: ${f.orders} orders, revenue ${ron(f.revenueBani)} RON, ad and other cost ${ron(f.costBani)} RON, ROAS ${roas(f.roas)}`,
      ...f.channels.map(
        (c) =>
          `Channel ${c.channel}: ${c.orders} orders, revenue ${ron(c.revenueBani)} RON, cost ${ron(c.costBani)} RON, ROAS ${roas(c.roas)}`,
      ),
      ...f.campaigns.map(
        (c) =>
          `Campaign "${c.name}": ${c.orders} orders, revenue ${ron(c.revenueBani)} RON, cost ${ron(c.costBani)} RON, ROAS ${roas(c.roas)}`,
      ),
    ].join('\n'),
  outputSchema: campaignReviewOutput,
  mockOutput: ({ facts: f }) => {
    const ads = f.channels
      .filter((c) => c.roas !== null)
      .sort((a, b) => (b.roas ?? 0) - (a.roas ?? 0));
    const best = ads[0];
    return {
      insight: best
        ? `In this case ${best.channel.replace('_', ' ')} returned ${best.roas}% of its cost; give it the next test budget before the others.`
        : 'In this case no ad cost was recorded; tag every campaign link so the next month can be compared.',
    };
  },
});
