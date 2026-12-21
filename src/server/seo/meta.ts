import { cache } from 'react';
import {
  mergeSeoTemplates,
  resolveSeoMeta,
  type SeoPageType,
  type SeoTemplates,
  type SeoVars,
} from '@/domain/seo-templates';
import type { AppLocale } from '@/i18n/routing';
import { getSettings } from '@/server/settings';
import { getStoreInfo, SETTING_KEYS } from '@/server/store-settings';

/** `og:locale` per language (S5.1); English targets the UK/EU variant. */
export const OG_LOCALE: Record<AppLocale, string> = { ro: 'ro_RO', hu: 'hu_HU', en: 'en_GB' };

export const getSeoTemplates = cache(async (): Promise<SeoTemplates> => {
  const v = (await getSettings([SETTING_KEYS.seoTemplates]))[SETTING_KEYS.seoTemplates];
  return mergeSeoTemplates(v);
});

/**
 * Open Graph fields every page shares (site name, language and the other available languages as
 * `og:locale:alternate`); pages add title, description, url, image.
 */
export async function ogBase(locale: AppLocale, alternates: readonly AppLocale[] = []) {
  const { brandName } = await getStoreInfo();
  const other = alternates.filter((l) => l !== locale).map((l) => OG_LOCALE[l]);
  return {
    type: 'website' as const,
    siteName: brandName,
    locale: OG_LOCALE[locale],
    ...(other.length ? { alternateLocale: other } : {}),
  };
}

/** Languages whose page really exists (Romanian always, others only when translated). */
export function liveLocales(translated: Record<AppLocale, boolean>): AppLocale[] {
  return (['ro', 'hu', 'en'] as const).filter((l) => l === 'ro' || translated[l]);
}

/**
 * Title and description of a page through the SEO templates, plus matching Open Graph and Twitter
 * texts. The title is absolute (the template decides about the store name).
 */
export async function pageMeta(input: {
  type: SeoPageType;
  locale: AppLocale;
  vars: SeoVars;
  override?: { title?: string | null; description?: string | null };
}) {
  const { brandName } = await getStoreInfo();
  const r = resolveSeoMeta({
    type: input.type,
    locale: input.locale,
    templates: await getSeoTemplates(),
    vars: { ...input.vars, store: brandName },
    override: input.override,
  });
  return {
    ...r,
    metaTitle: { absolute: r.title },
    twitter: { card: 'summary_large_image' as const, title: r.title, description: r.description },
  };
}
