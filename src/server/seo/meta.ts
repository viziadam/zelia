import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';

const OG_LOCALE: Record<AppLocale, string> = { ro: 'ro_RO', hu: 'hu_HU', en: 'en_US' };

/** Open Graph fields every page shares (site name, language); pages add title, description, url, image. */
export async function ogBase(locale: AppLocale) {
  const { brandName } = await getStoreInfo();
  return { type: 'website' as const, siteName: brandName, locale: OG_LOCALE[locale] };
}
