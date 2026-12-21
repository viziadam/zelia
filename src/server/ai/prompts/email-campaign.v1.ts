import { z } from 'zod';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { LIMITS } from '@/domain/growth/email-campaign';
import { definePrompt } from './registry';
import { LANGUAGE } from './seo-text';

export type EmailCampaignInput = {
  locale: VoiceLocale;
  /** Campaign facts only: no recipient, no segment content, nothing personal. */
  campaignName: string;
  goal: string;
  /** Plain description of the offer ("coupon code X, 10 % off"), or empty. Only these facts may be claimed. */
  offer: string;
  /** The real product blocks of the mail: name, price as shown and the catalogue description. */
  products: { name: string; price: string; description: string }[];
};

export const emailCampaignOutput = z.object({
  subjects: z.array(z.string().min(1).max(120)).min(1).max(3),
  preheader: z.string().min(1).max(200),
  headline: z.string().min(1).max(160),
  intro: z.string().min(1).max(3000),
  cta: z.string().min(1).max(80),
});
export type EmailCampaignOutput = z.infer<typeof emailCampaignOutput>;

const MOCK: Record<
  VoiceLocale,
  { subjects: string[]; preheader: string; intro: string; cta: string }
> = {
  ro: {
    subjects: ['Noutăți pentru drumul tău', 'Pregătit pentru călătorie?', 'Ce am ales pentru tine'],
    preheader: 'O selecție atentă din colecția noastră de genți și bagaje.',
    intro:
      'Am adunat câteva modele care ne plac în mod deosebit.\n\nAlege-l pe cel potrivit pentru următoarea ta călătorie.',
    cta: 'Vezi selecția',
  },
  hu: {
    subjects: ['Újdonságok az utadra', 'Készen állsz az utazásra?', 'Amit neked választottunk'],
    preheader: 'Gondos válogatás táska- és bőröndkínálatunkból.',
    intro:
      'Összegyűjtöttünk néhány modellt, amelyeket különösen kedvelünk.\n\nVálaszd ki a következő utadhoz illőt.',
    cta: 'Megnézem a válogatást',
  },
  en: {
    subjects: ['New picks for your trip', 'Ready to travel?', 'What we chose for you'],
    preheader: 'A careful selection from our bags and luggage.',
    intro:
      'We gathered a few models we particularly like.\n\nPick the one that suits your next journey.',
    cta: 'See the selection',
  },
};

/** The e-mail of one campaign in one language: three subject lines, preheader, headline, intro and button text. */
export const emailCampaignV1 = definePrompt<EmailCampaignInput, EmailCampaignOutput>({
  kind: 'email',
  version: 1,
  channel: 'email',
  system: [
    'You write a marketing e-mail for a small online bags and travel shop. Write natively in the language requested, not as a translation.',
    `Give exactly three different subject lines of at most ${LIMITS.subject} characters, a preheader of at most ${LIMITS.preheader} characters that adds to the subject instead of repeating it, a headline of at most ${LIMITS.headline} characters, an intro of two short paragraphs (separated by a blank line) and a button text of at most ${LIMITS.cta} characters.`,
    'Use only the facts given. Never invent sizes, materials, colours, discounts, stock or delivery promises. State a price or a percentage only if it appears in the facts, exactly as written there. Never claim "lowest price".',
    'You do not know the recipient: no names, no "your order", no assumptions about past purchases. No clickbait, no all caps, no emoji, no urgency you cannot prove.',
    'Do not list the products: they are shown below the intro by the template. Do not write a greeting line or a signature, and do not mention unsubscribing: the template adds it.',
  ].join('\n'),
  user: (i) =>
    [
      `Language: ${LANGUAGE[i.locale]}`,
      `Campaign: ${i.campaignName}`,
      `Goal: ${i.goal}`,
      `Offer: ${i.offer || '(none)'}`,
      'Products:',
      ...i.products.map((p) => `- ${p.name} (${p.price}): ${p.description}`),
    ].join('\n'),
  outputSchema: emailCampaignOutput,
  mockOutput: (i) => {
    const m = MOCK[i.locale];
    return {
      subjects: m.subjects,
      preheader: m.preheader,
      headline: i.campaignName.slice(0, LIMITS.headline),
      intro: m.intro,
      cta: m.cta,
    };
  },
});
