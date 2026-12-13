import { getLocale, getTranslations } from 'next-intl/server';
import { getMenuTree } from '@/server/catalog/categories';
import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';
import { HeaderBar } from './header-bar';

export async function SiteHeader() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations('header');
  const tree = await getMenuTree(locale);
  const { brandName: brand } = await getStoreInfo();
  return <HeaderBar brand={brand} homeLabel={t('home', { brand })} tree={tree} />;
}
