import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { definePrompt } from './registry';

export type TranslationInput = {
  from: VoiceLocale;
  to: VoiceLocale;
  /** Product text with tags and variables already swapped for `⟦n⟧` tokens. Empty fields are null. */
  name: string;
  descriptionShort: string | null;
  descriptionLong: string | null;
};
export const translationOutput = z.object({
  name: z.string().min(1).max(300),
  descriptionShort: z.string().max(2000).nullable(),
  descriptionLong: z.string().max(20000).nullable(),
});
export type TranslationOutput = z.infer<typeof translationOutput>;

const LANGUAGE: Record<VoiceLocale, string> = { ro: 'Romanian', hu: 'Hungarian', en: 'English' };

/** The marker the mock puts in front of every translated text, so tests can tell it from the source. */
export const MOCK_PREFIX: Record<VoiceLocale, string> = { ro: 'RO: ', hu: 'HU: ', en: 'EN: ' };

/**
 * Product text translation (S7.5). The model translates, it never adds: no new facts, numbers, materials or
 * claims. `⟦n⟧` tokens stand for markup and variables and must come back exactly once each.
 */
export const translationV1 = definePrompt<TranslationInput, TranslationOutput>({
  kind: 'translation',
  version: 1,
  system: [
    'You translate product texts of a small online bags and travel shop. Translate faithfully into the language requested, in the shop voice described below.',
    'Translate only. Never add or remove facts, numbers, sizes, materials, colours, prices, discounts or claims.',
    'The text contains tokens like ⟦0⟧, ⟦1⟧. They stand for markup and variables. Copy every token exactly once into the translation, in the right place; never change, translate or invent one.',
    'Keep the glossary terms exactly as given for the target language. Keep brand and product names untranslated.',
    'Use the correct diacritics of the target language (Romanian: ș ț with comma below, never ş ţ).',
    'If a field is null in the input, return null for it. Reply with the translation only: no comments, no notes.',
  ].join('\n'),
  user: (i) =>
    [
      `Translate from ${LANGUAGE[i.from]} to ${LANGUAGE[i.to]}.`,
      `name: ${i.name}`,
      `descriptionShort: ${i.descriptionShort ?? 'null'}`,
      `descriptionLong: ${i.descriptionLong ?? 'null'}`,
    ].join('\n'),
  outputSchema: translationOutput,
  mockOutput: (i) => ({
    name: MOCK_PREFIX[i.to] + i.name,
    descriptionShort: i.descriptionShort === null ? null : MOCK_PREFIX[i.to] + i.descriptionShort,
    descriptionLong: i.descriptionLong === null ? null : MOCK_PREFIX[i.to] + i.descriptionLong,
  }),
});
