import { getLocale, getTranslations } from 'next-intl/server';
import { buildCategoryTree } from '@/data/categories';
import { STATIC_PAGE_KEYS, STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';
import { CategoryLink } from './category-link';

const linkClass =
  'inline-block py-1 text-body-sm text-surface/80 hover:text-surface hover:underline';

export async function SiteFooter() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations('footer');
  const tn = await getTranslations('nav');
  const { brandName: brand } = await getStoreInfo();
  const tree = buildCategoryTree(locale);
  const year = new Date().getFullYear();
  const infoKeys = STATIC_PAGE_KEYS.filter((k) => k !== 'contact');

  return (
    <footer className="mt-24 bg-primary text-surface">
      <div className="container-shop grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-3">
          <p className="font-display text-[22px] leading-none font-medium tracking-wide uppercase">
            {brand}
          </p>
          <p className="max-w-xs text-body-sm text-surface/80">{t('tagline')}</p>
        </div>
        <nav aria-labelledby="footer-shop" className="flex flex-col">
          <h2 id="footer-shop" className="mb-2 text-eyebrow text-surface/70">
            {t('shop')}
          </h2>
          {tree.map((n) => (
            <CategoryLink key={n.key} node={n} className={linkClass} />
          ))}
          <Link href="/promotions" className={linkClass}>
            {tn('promotions')}
          </Link>
        </nav>
        <nav aria-labelledby="footer-info" className="flex flex-col">
          <h2 id="footer-info" className="mb-2 text-eyebrow text-surface/70">
            {t('info')}
          </h2>
          {infoKeys.map((k) => (
            <Link
              key={k}
              href={{ pathname: '/pages/[slug]', params: { slug: STATIC_PAGE_SLUGS[k][locale] } }}
              className={linkClass}
            >
              {t(`links.${k}`)}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col gap-1 text-body-sm text-surface/80">
          <h2 className="mb-2 text-eyebrow text-surface/70">{t('contact')}</h2>
          {/* Seller details come from the admin settings (S1.14); placeholders until then. */}
          <p>{t('sellerPlaceholder')}</p>
          <p>{t('taxIdPlaceholder')}</p>
          <Link
            href={{
              pathname: '/pages/[slug]',
              params: { slug: STATIC_PAGE_SLUGS.contact[locale] },
            }}
            className={linkClass}
          >
            {t('links.contact')}
          </Link>
        </div>
      </div>
      <div className="border-t border-surface/15">
        <div className="container-shop flex flex-col gap-2 py-5 text-caption text-surface/70 md:flex-row md:items-center md:justify-between">
          <p>{t('payments')}</p>
          <p>{t('shipping')}</p>
          {/* TODO(owner-decision): ANPC SAL pictogram and link, to be verified by the lawyer (S1.16) */}
          <p>{t('anpc')}</p>
          <p>{t('copyright', { year, brand })}</p>
        </div>
      </div>
    </footer>
  );
}
