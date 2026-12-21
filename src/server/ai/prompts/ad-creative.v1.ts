import { z } from 'zod';
import type { AdPlatform } from '@/domain/growth/ads';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { definePrompt } from './registry';
import { LANGUAGE } from './seo-text';

export type AdCreativeInput = {
  locale: VoiceLocale;
  platform: AdPlatform;
  brand: string;
  goal: string;
  /** Reduction facts, or empty: only these may be claimed. */
  offer: string;
  /** Search: one entry per ad group. Performance Max and Meta: one entry holding all the products. */
  groups: {
    name: string;
    keywords: string[];
    products: { name: string; price: string; description: string }[];
  }[];
};

export const adCreativeOutput = z.object({
  /** Search: per ad group (same order as the input). Performance Max: a single entry. */
  groups: z
    .array(
      z.object({
        headlines: z.array(z.string()).max(30).default([]),
        descriptions: z.array(z.string()).max(12).default([]),
        longHeadlines: z.array(z.string()).max(12).default([]),
      }),
    )
    .max(20)
    .default([]),
  /** Meta: one entry per ad. */
  ads: z
    .array(
      z.object({
        primaryText: z.string(),
        headline: z.string(),
        description: z.string().default(''),
      }),
    )
    .max(10)
    .default([]),
});
export type AdCreativeOutput = z.infer<typeof adCreativeOutput>;

const MOCK: Record<VoiceLocale, { h: string[]; d: string[]; l: string; p: string }> = {
  ro: {
    h: [
      'Genți și trolere',
      'Alege modelul tău',
      'Livrare în România',
      'Pentru orice drum',
      'Comandă online',
    ],
    d: [
      'Modele practice pentru drumuri de zi cu zi și călătorii.',
      'Detalii clare pe pagina produsului.',
    ],
    l: 'Genți și trolere practice pentru fiecare drum, cu livrare în toată România',
    p: 'Un însoțitor de drum pe care îl vei folosi mereu.',
  },
  hu: {
    h: [
      'Táskák és bőröndök',
      'Válaszd a sajátod',
      'Szállítás Romániában',
      'Minden útra',
      'Rendelj online',
    ],
    d: ['Praktikus modellek a mindennapokra és az utazásokhoz.', 'A részletek a termékoldalon.'],
    l: 'Praktikus táskák és bőröndök minden útra, szállítás egész Romániába',
    p: 'Útitárs, amelyet mindig szívesen veszel majd elő.',
  },
  en: {
    h: [
      'Bags and suitcases',
      'Pick your model',
      'Delivery in Romania',
      'For every trip',
      'Order online',
    ],
    d: ['Practical models for everyday trips and travel.', 'Clear details on the product page.'],
    l: 'Practical bags and suitcases for every trip, delivered across Romania',
    p: 'A travel companion you will reach for every time.',
  },
};

/** Ad copy for one proposal: RSA headlines and descriptions, Performance Max assets, or Meta ad texts. */
export const adCreativeV1 = definePrompt<AdCreativeInput, AdCreativeOutput>({
  kind: 'ad_creative',
  version: 1,
  channel: 'ad_google',
  system: [
    'You write ad copy for a small online bags and travel shop. Write natively in the language requested, not as a translation.',
    'Google Search (responsive search ads): per ad group return 10 to 15 headlines of at most 30 characters each and 3 to 4 descriptions of at most 90 characters each. Headlines must differ clearly from each other, use the ad group keywords naturally, and contain no exclamation mark.',
    'Google Performance Max: return one entry with 10 to 15 headlines (at most 30 characters), 2 to 4 long headlines (at most 90 characters) and 3 to 5 descriptions (at most 90 characters; at least one at most 60).',
    'Meta (Facebook/Instagram): return up to 3 ads; each has a primaryText (at most 125 characters), a headline (at most 40) and a description (at most 30).',
    'Count the characters and stay within the limits; texts over the limit are discarded.',
    'Use only the facts given. Never invent sizes, materials, colours, discounts, stock, guarantees or delivery promises. State a price or percentage only if it appears in the facts, exactly as written there. Never claim "lowest price", "best", "number one" or similar superlatives.',
    'No clickbait, no all caps, no emoji, no fake urgency. Do not write links.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Platform: ${i.platform}`,
      `Brand: ${i.brand}`,
      `Goal: ${i.goal || '(none)'}`,
      `Offer: ${i.offer || '(none)'}`,
      ...i.groups.flatMap((g, n) => [
        `Group ${n + 1}: ${g.name}`,
        `  Keywords: ${g.keywords.join(', ') || '(none)'}`,
        ...g.products.map((p) => `  Product: ${p.name} (${p.price}) – ${p.description}`),
      ]),
    ].join('\n'),
  outputSchema: adCreativeOutput,
  mockOutput: (i) => {
    const m = MOCK[i.locale];
    return {
      groups: (i.platform === 'google_pmax' ? i.groups.slice(0, 1) : i.groups).map((g) => ({
        headlines: [...m.h, ...(g.name.length <= 30 ? [g.name] : [])],
        descriptions: m.d,
        longHeadlines: [m.l],
      })),
      ads: i.groups.slice(0, 1).flatMap((g) =>
        (g.products.length ? g.products : [{ name: g.name, price: '', description: '' }])
          .slice(0, 3)
          .map((p) => ({
            primaryText: m.p,
            headline: p.name.slice(0, 40),
            description: '',
          })),
      ),
    };
  },
});
