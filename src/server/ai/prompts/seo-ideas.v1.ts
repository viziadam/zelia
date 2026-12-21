import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { definePrompt } from './registry';
import { LANGUAGE } from './seo-text';

export type SeoIdeasInput = {
  locale: VoiceLocale;
  url: string;
  name: string;
  queries: string[];
  /** Own pages the model may link to: it may not name any other address. */
  offered: { url: string; name: string }[];
};
export const seoIdeasOutput = z.object({
  internalLinks: z
    .array(z.object({ toUrl: z.string().max(300), anchor: z.string().max(120) }))
    .max(5),
  guideIdea: z
    .object({ title: z.string().max(160), outline: z.array(z.string().max(200)).max(10) })
    .nullable(),
});
export type SeoIdeasOutput = z.infer<typeof seoIdeasOutput>;

/** Internal-link suggestions and a guide idea for a page that stands just behind page 1. */
export const seoIdeasV1 = definePrompt<SeoIdeasInput, SeoIdeasOutput>({
  kind: 'seo_daily',
  version: 1,
  system: [
    'You help a small online bags and travel shop win more search traffic with content, not tricks.',
    'You get one page, the searches it is found by, and a list of other own pages you may link to.',
    'internalLinks: up to three links to pages from the offered list only (copy the address exactly), each with a short natural anchor text in the language requested. Link only where it genuinely helps a reader.',
    'guideIdea: a helpful guide that would answer the searches: a title and an outline of three to six points. Null if the searches are not a question a guide answers.',
    'Use no facts beyond what is given. Never promise prices, discounts or delivery times.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Page: ${i.url} (${i.name})`,
      `Search queries: ${i.queries.join(' | ') || '(none)'}`,
      `Offered pages:\n${i.offered.map((o) => `${o.url} | ${o.name}`).join('\n') || '(none)'}`,
    ].join('\n'),
  outputSchema: seoIdeasOutput,
  mockOutput: (i) => ({
    internalLinks: i.offered
      .slice(0, 1)
      .map((o) => ({ toUrl: o.url, anchor: o.name.slice(0, 60) })),
    guideIdea: {
      title: i.queries[0] ?? i.name,
      outline: ['1', '2', '3'].map((n) => `${i.name} ${n}`),
    },
  }),
});
