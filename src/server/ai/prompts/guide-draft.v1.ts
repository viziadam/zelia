import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { definePrompt } from './registry';
import { LANGUAGE } from './seo-text';

export type GuideDraftInput = {
  locale: VoiceLocale;
  /** The working title or topic of the guide. */
  topic: string;
  /** The points the guide should cover, or empty. */
  outline: string[];
  /** The searches the guide should answer (from Search Console), or empty. */
  queries: string[];
  /** Real products the guide may mention: name and catalogue description, no prices. */
  products: { name: string; description: string }[];
};

export const guideDraftOutput = z.object({
  title: z.string().min(1).max(200),
  excerpt: z.string().min(1).max(400),
  body: z.string().min(1).max(30_000),
  seoTitle: z.string().max(120),
  seoDescription: z.string().max(320),
});
export type GuideDraftOutput = z.infer<typeof guideDraftOutput>;

const MOCK: Record<VoiceLocale, { excerpt: string; intro: string; h: string; point: string }> = {
  ro: {
    excerpt: 'Un ghid scurt, cu ce merită să știi înainte de a alege.',
    intro: 'Alegerea potrivită începe de la felul în care călătorești.',
    h: 'Ce merită verificat',
    point: 'Verifică dimensiunile și greutatea indicate pe pagina produsului.',
  },
  hu: {
    excerpt: 'Rövid útmutató arról, mit érdemes tudni választás előtt.',
    intro: 'A jó választás attól függ, hogyan utazol.',
    h: 'Mit érdemes ellenőrizni',
    point: 'Nézd meg a termékoldalon megadott méreteket és súlyt.',
  },
  en: {
    excerpt: 'A short guide to what is worth knowing before you choose.',
    intro: 'The right choice starts with how you travel.',
    h: 'What to check',
    point: 'Check the dimensions and weight shown on the product page.',
  },
};

/** A guide article (blog post) in one language as a draft: title, excerpt, body in a small HTML subset, SEO texts. */
export const guideDraftV1 = definePrompt<GuideDraftInput, GuideDraftOutput>({
  kind: 'guide',
  version: 1,
  channel: 'guide',
  system: [
    'You write a helpful guide article for a small online bags and travel shop, for readers who are deciding what to buy. Write natively in the language requested, not as a translation.',
    'Use only the facts given about the products. Never invent sizes, materials, prices, discounts, stock, certifications or airline rules; if you do not know something, leave it out or tell the reader to check the product page or the airline.',
    'The body is HTML using only <h2>, <h3>, <p>, <ul>, <li>, <strong> and <a>. 500 to 900 words, a short intro, 3 to 6 sections with <h2> headings, practical and honest. No clickbait, no all caps, no fake urgency, no "lowest price" claims.',
    'Do not write links except to the products named in the facts. The excerpt is one or two sentences. seoTitle is at most 60 characters, seoDescription at most 155 characters.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Topic: ${i.topic}`,
      `Points to cover: ${i.outline.join('; ') || '(your choice)'}`,
      `Searches to answer: ${i.queries.join('; ') || '(none)'}`,
      `Products you may mention:\n${i.products.map((p) => `- ${p.name}: ${p.description}`).join('\n') || '(none)'}`,
    ].join('\n'),
  outputSchema: guideDraftOutput,
  mockOutput: (i) => {
    const m = MOCK[i.locale];
    const items = (i.outline.length ? i.outline : [m.point]).map((p) => `<li>${p}</li>`).join('');
    return {
      title: i.topic,
      excerpt: m.excerpt,
      body: `<p>${m.intro}</p><h2>${m.h}</h2><ul>${items}</ul><p>${m.point}</p>`,
      seoTitle: i.topic.slice(0, 60),
      seoDescription: m.excerpt.slice(0, 155),
    };
  },
});
