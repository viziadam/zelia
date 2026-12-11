import { ChevronRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { JsonLd } from '@/components/seo/json-ld';
import { CategoryLink } from '@/components/layout/category-link';
import { Link, getPathname } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';
import type { CategoryView } from '@/server/catalog/categories';

/** Breadcrumb trail with BreadcrumbList structured data (SPEC 4.3, 4.4). */
export async function Breadcrumbs({
  trail,
  locale,
  leaf,
}: {
  trail: CategoryView[];
  locale: AppLocale;
  /** Current page (e.g. the product) when it is not itself a category. */
  leaf?: { name: string; url: string };
}) {
  const t = await getTranslations('catalog');
  const base = (await getStoreInfo()).siteUrl;
  const items = [
    {
      name: t('home'),
      url: `${base}${getPathname({ locale, href: '/' })}`.replace(/\/$/, '') || base,
    },
    ...trail.map((c) => ({
      name: c.name,
      url: `${base}${getPathname({ locale, href: { pathname: '/[...path]', params: { path: c.path } } as never })}`,
    })),
    ...(leaf ? [leaf] : []),
  ];
  return (
    <>
      <nav aria-label={t('breadcrumb')} className="text-caption text-text-muted">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <li className="flex items-center gap-1.5">
            <Link href="/" className="hover:underline">
              {t('home')}
            </Link>
            <ChevronRight aria-hidden strokeWidth={1.5} className="size-3.5" />
          </li>
          {trail.map((c, i) => {
            const last = !leaf && i === trail.length - 1;
            return (
              <li key={c.key} className="flex items-center gap-1.5">
                {last ? (
                  <span aria-current="page" className="text-text">
                    {c.name}
                  </span>
                ) : (
                  <>
                    <CategoryLink node={c} className="hover:underline" />
                    <ChevronRight aria-hidden strokeWidth={1.5} className="size-3.5" />
                  </>
                )}
              </li>
            );
          })}
          {leaf ? (
            <li>
              <span aria-current="page" className="text-text">
                {leaf.name}
              </span>
            </li>
          ) : null}
        </ol>
      </nav>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: items.map((it, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: it.name,
            item: it.url,
          })),
        }}
      />
    </>
  );
}
