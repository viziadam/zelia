import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { definePrompt } from './registry';
import { LANGUAGE, MOCK_FILLER, fit } from './seo-text';

export type CategoryTextInput = {
  locale: VoiceLocale;
  name: string;
  existingText: string | null;
  queries: string[];
  /** Names of some products of the category: the only products the text may mention. */
  productNames: string[];
};
export const categoryTextOutput = z.object({ text: z.string().min(1).max(3000) });
export type CategoryTextOutput = z.infer<typeof categoryTextOutput>;

/** The text below a category's product list, extended for the searches the page is found by. */
export const categoryTextV1 = definePrompt<CategoryTextInput, CategoryTextOutput>({
  kind: 'category_text',
  version: 1,
  channel: 'category_text',
  system: [
    'You write the text below the product list of a category page of a small online bags and travel shop.',
    'Write natively in the language requested. Plain text, two to four short paragraphs, 400 to 1200 characters.',
    'Answer what a shopper searching for the given queries wants to know: how to choose, what to look at, who it is for. Use only the facts given.',
    'Never invent sizes, materials, colours, prices, discounts, stock, delivery promises or percentages. Mention only the products listed.',
    'Keep what is good in the existing text and extend it. No headings, no lists, no emoji, no sales pressure.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Category: ${i.name}`,
      `Search queries: ${i.queries.join(' | ') || '(none)'}`,
      `Products: ${i.productNames.join(' | ') || '(none)'}`,
      `Existing text: ${i.existingText ?? '(none)'}`,
    ].join('\n'),
  outputSchema: categoryTextOutput,
  mockOutput: (i) => ({
    text: fit(i.existingText ? `${i.existingText}\n\n${i.name}.` : `${i.name}.`, 420, 1100, [
      ...MOCK_FILLER[i.locale],
      ...MOCK_FILLER[i.locale],
      ...MOCK_FILLER[i.locale],
    ]),
  }),
});
