import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import type { Platform } from '@/domain/growth/social';
import { definePrompt } from './registry';
import { LANGUAGE } from './seo-text';

export type SocialPostInput = {
  locale: VoiceLocale;
  platform: Platform;
  campaignName: string;
  goal: string;
  /** The facts of the product the post is about: the only facts the text may use. */
  product: { name: string; price: string; description: string };
  /** Reduction facts, or empty: only these may be claimed. */
  offer: string;
};

export const socialPostOutput = z.object({
  caption: z.string().min(1).max(2000),
  hashtags: z.array(z.string().min(1).max(40)).max(10),
});
export type SocialPostOutput = z.infer<typeof socialPostOutput>;

const MOCK: Record<VoiceLocale, { caption: string; tags: string[] }> = {
  ro: {
    caption: 'Un însoțitor de drum pe care îl vei folosi mereu.\nAlege modelul care ți se potrivește.',
    tags: ['voiaj', 'genti'],
  },
  hu: {
    caption: 'Útitárs, amelyet mindig szívesen veszel majd elő.\nVálaszd ki a hozzád illő modellt.',
    tags: ['utazas', 'taska'],
  },
  en: {
    caption: 'A travel companion you will reach for every time.\nPick the model that suits you.',
    tags: ['travel', 'bags'],
  },
};

/** A Facebook or Instagram caption for one product in one language, plus hashtags (added by the template). */
export const socialPostV1 = definePrompt<SocialPostInput, SocialPostOutput>({
  kind: 'social',
  version: 1,
  channel: 'social_ig',
  system: [
    'You write a social media caption for a small online bags and travel shop. Write natively in the language requested, not as a translation.',
    'Facebook: two to four short sentences, at most one hashtag. Instagram: a short hook line, then two or three sentences; hashtags are returned separately.',
    'Use only the facts given. Never invent sizes, materials, colours, discounts, stock or delivery promises. State a price or percentage only if it appears in the facts, exactly as written there. Never claim "lowest price".',
    'The image already shows the brand and the price: do not repeat them. No clickbait, no all caps, no emoji, no fake urgency. Do not write links.',
    'Return the caption without hashtags, and up to eight relevant hashtags (single words, no # sign needed).',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Platform: ${i.platform}`,
      `Campaign: ${i.campaignName || '(none)'}`,
      `Goal: ${i.goal || '(none)'}`,
      `Offer: ${i.offer || '(none)'}`,
      `Product: ${i.product.name} (${i.product.price})`,
      `Description: ${i.product.description}`,
    ].join('\n'),
  outputSchema: socialPostOutput,
  mockOutput: (i) => ({
    caption: `${i.product.name}\n${MOCK[i.locale].caption}`,
    hashtags: MOCK[i.locale].tags,
  }),
});
