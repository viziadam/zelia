import type { Prisma } from '@/generated/prisma/client';
import {
  VOICE_LOCALES,
  isChannel,
  isMeaningfulEdit,
  isVoiceLocale,
  parseBrandVoice,
  parseGlossary,
  selectExamples,
  type BrandVoice,
  type Channel,
  type GlossaryRow,
  type VoiceLocale,
} from '@/domain/growth/brand-voice';
import { prisma } from '@/server/db';

const GLOSSARY_KEY = 'ai.glossary';

export async function getBrandVoice(locale: VoiceLocale): Promise<BrandVoice> {
  const row = await prisma.brandVoice.findUnique({ where: { locale } });
  return parseBrandVoice(locale, row);
}

export async function getAllBrandVoices(): Promise<Record<VoiceLocale, BrandVoice>> {
  const rows = await prisma.brandVoice.findMany();
  return Object.fromEntries(
    VOICE_LOCALES.map((l) => [
      l,
      parseBrandVoice(
        l,
        rows.find((r) => r.locale === l),
      ),
    ]),
  ) as Record<VoiceLocale, BrandVoice>;
}

export async function saveBrandVoice(v: BrandVoice): Promise<void> {
  const data = {
    tone: v.tone,
    addressForm: v.addressForm,
    doList: v.doList as Prisma.InputJsonValue,
    dontList: v.dontList as Prisma.InputJsonValue,
    bannedPhrases: v.bannedPhrases as Prisma.InputJsonValue,
    aiCliches: v.aiCliches as Prisma.InputJsonValue,
    examples: v.examples as Prisma.InputJsonValue,
  };
  await prisma.brandVoice.upsert({
    where: { locale: v.locale },
    create: { locale: v.locale, ...data },
    update: data,
  });
}

export async function getGlossary(): Promise<GlossaryRow[]> {
  const row = await prisma.setting.findUnique({ where: { key: GLOSSARY_KEY } });
  return parseGlossary(row?.value);
}

export async function saveGlossary(rows: GlossaryRow[]): Promise<void> {
  const value = rows as unknown as Prisma.InputJsonValue;
  await prisma.setting.upsert({
    where: { key: GLOSSARY_KEY },
    create: { key: GLOSSARY_KEY, value },
    update: { value },
  });
}

/**
 * Keeps the owner's correction of an AI text, so later prompts can learn from it. Edits that only changed
 * whitespace, or that emptied the text, are not kept. Returns whether a row was written.
 */
export async function recordEditFeedback(e: {
  channel: string;
  locale: string;
  before: string;
  after: string;
  entityRef?: string | null;
}): Promise<boolean> {
  if (!isChannel(e.channel) || !isVoiceLocale(e.locale)) return false;
  if (!isMeaningfulEdit(e.before, e.after)) return false;
  await prisma.editFeedback.create({
    data: {
      channel: e.channel,
      locale: e.locale,
      before: e.before.slice(0, 20_000),
      after: e.after.slice(0, 20_000),
      entityRef: e.entityRef ?? null,
    },
  });
  return true;
}

/** The few-shot examples for a channel and language: newest corrections first, then approved samples. */
export async function loadExamples(
  channel: Channel,
  locale: VoiceLocale,
  limit = 3,
): Promise<string[]> {
  const feedback = await prisma.editFeedback.findMany({
    where: { channel, locale },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  const voice = await getBrandVoice(locale);
  return selectExamples(feedback, voice.examples[channel] ?? [], { channel, locale, limit });
}
