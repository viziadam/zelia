import { getLocale, getTranslations } from 'next-intl/server';
import { buildCategoryTree } from '@/data/categories';
import { STATIC_PAGE_KEYS, STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getReturnsInfo, getStoreInfo } from '@/server/store-settings';
import { NewsletterForm } from '@/components/newsletter/newsletter-form';
import { CookieSettingsButton } from '@/components/legal/cookie-settings-button';
import { CategoryLink } from './category-link';

const linkClass =
  'inline-block py-1 text-body-sm text-surface/80 hover:text-surface hover:underline';

export async function SiteFooter() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations('footer');
  const tn = await getTranslations('nav');
  const tnl = await getTranslations('newsletter');
  const { brandName: brand, seller, contactEmail, contactPhone } = await getStoreInfo();
  const { anpc } = await getReturnsInfo(locale);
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
          <section
            aria-labelledby="footer-newsletter"
            className="mt-3 flex max-w-xs flex-col gap-2"
          >
            <h2 id="footer-newsletter" className="text-eyebrow text-surface/70">
              {tnl('footerTitle')}
            </h2>
            <p className="text-body-sm text-surface/80">{tnl('footerText')}</p>
            <NewsletterForm source="footer" tone="dark" />
          </section>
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
          {/* Seller details come from the admin settings; the placeholder shows until they are filled in. */}
          <p>
            {seller.name || seller.address
              ? [seller.name, seller.address].filter(Boolean).join(', ')
              : t('sellerPlaceholder')}
          </p>
          <p>{seller.taxId ? t('taxIdLine', { value: seller.taxId }) : t('taxIdPlaceholder')}</p>
          {seller.vatId ? <p>{t('vatIdLine', { value: seller.vatId })}</p> : null}
          {seller.exId ? <p>{t('exIdLine', { value: seller.exId })}</p> : null}
          {contactEmail ? (
            <a href={`mailto:${contactEmail}`} className={linkClass}>
              {contactEmail}
            </a>
          ) : null}
          {contactPhone ? <p>{contactPhone}</p> : null}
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
          {/* The SAL pictogram (image and link) is set in Admin → Settings → Returns; the link text is the fallback. */}
          <a
            href={anpc.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center underline-offset-2 hover:text-surface hover:underline"
            data-testid="anpc-sal"
          >
            {anpc.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={anpc.imageUrl}
                alt={t('anpcAlt')}
                width={250}
                height={50}
                className="h-[50px] w-[250px] max-w-full object-contain"
              />
            ) : (
              t('anpc')
            )}
          </a>
          <p>{t('copyright', { year, brand })}</p>
          <CookieSettingsButton className="text-left underline underline-offset-2 hover:text-surface" />
        </div>
      </div>
    </footer>
  );
}
