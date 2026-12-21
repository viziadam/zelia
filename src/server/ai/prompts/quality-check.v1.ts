import { z } from 'zod';
import type { Channel, VoiceLocale } from '@/domain/growth/brand-voice';
import { definePrompt } from './registry';

export type QualityCheckInput = {
  channel: Channel;
  field: string;
  locale: VoiceLocale;
  text: string;
};

export const qualityCheckOutput = z.object({
  naturalness: z.number().int().min(1).max(5),
  brandVoice: z.number().int().min(1).max(5),
  clarity: z.number().int().min(1).max(5),
  persuasiveness: z.number().int().min(1).max(5),
  /** At most three short, concrete things to change (in English, for the rewriting model). */
  notes: z.array(z.string().max(240)).max(3),
});
export type QualityCheckOutput = z.infer<typeof qualityCheckOutput>;

/**
 * The AI editor of the quality gate (SPEC-GROWTH ch. 5): scores a finished text 1-5 on four criteria. Facts are
 * checked deterministically elsewhere; this only judges how the text reads.
 */
export const qualityCheckV1 = definePrompt<QualityCheckInput, QualityCheckOutput>({
  kind: 'quality_check',
  version: 1,
  system: [
    'You are the editor of an online bags and travel shop. You judge one finished text at a time.',
    'Score each criterion from 1 (poor) to 5 (excellent):',
    '- naturalness: reads like a native speaker wrote it for a person, not like a translation or a template',
    '- brandVoice: matches the brand voice and the form of address given above',
    '- clarity: says plainly what the product or offer is and who it suits; no filler',
    '- persuasiveness: gives a concrete reason to act, without hype or unverifiable claims',
    'Be strict: 4 means good enough to publish unchanged. Judge only the text in the language it is written in.',
    'Add at most three short, concrete notes on what to change, written in English. Do not rewrite the text.',
  ].join('\n'),
  user: (i) =>
    `Channel: ${i.channel}\nField: ${i.field}\nLanguage: ${i.locale}\n\nText:\n${i.text}`,
  outputSchema: qualityCheckOutput,
  // The mock editor is happy unless the text carries the marker the tests use to provoke a low score.
  mockOutput: (i) =>
    i.text.includes('[[low]]')
      ? {
          naturalness: 3,
          brandVoice: 4,
          clarity: 4,
          persuasiveness: 2,
          notes: ['Sounds like a template', 'No concrete reason to act'],
        }
      : { naturalness: 5, brandVoice: 5, clarity: 5, persuasiveness: 4, notes: [] },
});
