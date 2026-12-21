import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import type { MetaField } from '@/domain/growth/seo-suggestions';
import { definePrompt } from './registry';
import { LANGUAGE, MOCK_FILLER, clip, fit } from './seo-text';

export type MetaInput = {
  locale: VoiceLocale;
  pageKind: 'product' | 'category';
  name: string;
  currentTitle: string | null;
  currentDescription: string | null;
  /** Plain-text facts from the catalogue (the only facts the text may use). */
  facts: string;
  /** What people searched for when this page was shown, most impressions first. */
  queries: string[];
  fields: MetaField[];
};
const variant = z.object({
  title: z.string().max(120).nullable(),
  description: z.string().max(400).nullable(),
});
export const metaOutput = z.object({ variants: z.array(variant).min(1).max(3) });
export type MetaOutput = z.infer<typeof metaOutput>;

/** Meta title and description variants for a product or category page (SPEC-GROWTH S8.2). */
export const metaV1 = definePrompt<MetaInput, MetaOutput>({
  kind: 'meta',
  version: 1,
  channel: 'meta',
  system: [
    'You write search-result titles and meta descriptions for a small online bags and travel shop.',
    'Write natively in the language requested, not as a translation. Give exactly three different variants.',
    'Title: at most 60 characters. Description: between 120 and 160 characters, one or two sentences, ending with a reason to click.',
    'Use only the facts given. Never invent sizes, materials, colours, prices, discounts, stock or delivery promises, and never write percentages or prices.',
    'Work the most important search query in naturally only when it is true for the page. No clickbait, no all caps, no emoji.',
    'Write only the fields listed under "Fields"; return null for the other one.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Page type: ${i.pageKind}`,
      `Name: ${i.name}`,
      `Fields: ${i.fields.join(', ')}`,
      `Current title: ${i.currentTitle ?? '(none)'}`,
      `Current description: ${i.currentDescription ?? '(none)'}`,
      `Search queries: ${i.queries.join(' | ') || '(none)'}`,
      `Facts:\n${i.facts}`,
    ].join('\n'),
  outputSchema: metaOutput,
  mockOutput: (i) => ({
    variants: [0, 1, 2].map((n) => ({
      title: i.fields.includes('seoTitle')
        ? clip(`${i.name}${n ? ` ${'·'.repeat(n)}` : ''}`.trim(), 60)
        : null,
      description: i.fields.includes('seoDescription')
        ? fit(`${i.name}.`, 125 + n, 158, MOCK_FILLER[i.locale])
        : null,
    })),
  }),
});
