import { TRANSLATION_TYPES, missingLocales, type Locale } from '@/domain/translations';
import { prisma } from '@/server/db';
import type { TranslationRequest } from './translation-drafts';

const SOURCE: Locale = 'ro';

/**
 * The product translations that are missing, as requests with the Romanian text as source (Romanian is the
 * shop's base language; a product without a Romanian name or description is left out). Oldest SKUs first, at most `limit`
 * requests (one per product and language).
 */
export async function missingProductTranslations(limit: number): Promise<TranslationRequest[]> {
  const type = TRANSLATION_TYPES.find((t) => t.key === 'products')!;
  const rows = await prisma.product.findMany({
    where: { status: { not: 'ARCHIVED' } },
    orderBy: { sku: 'asc' },
    select: {
      id: true,
      translations: {
        select: { locale: true, name: true, descriptionShort: true, descriptionLong: true },
      },
    },
  });
  const out: TranslationRequest[] = [];
  for (const p of rows) {
    const ro = p.translations.find((t) => t.locale === SOURCE);
    // Nothing to translate beyond the name: the product would stay "incomplete" and be requested again.
    if (!ro?.name.trim() || !(ro.descriptionShort?.trim() || ro.descriptionLong?.trim())) continue;
    const byLocale = Object.fromEntries(p.translations.map((t) => [t.locale, t]));
    for (const to of missingLocales(byLocale, type.required, type.anyOf)) {
      if (to === SOURCE) continue;
      out.push({
        entityId: p.id,
        from: SOURCE,
        to,
        source: {
          name: ro.name,
          descriptionShort: ro.descriptionShort,
          descriptionLong: ro.descriptionLong,
        },
      });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** How many product translations are missing in total (for the button label). */
export async function countMissingProductTranslations(): Promise<number> {
  return (await missingProductTranslations(Number.MAX_SAFE_INTEGER)).length;
}
