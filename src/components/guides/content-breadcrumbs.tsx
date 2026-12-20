import type { ComponentProps } from 'react';
import { ChevronRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { JsonLd } from '@/components/seo/json-ld';
import { breadcrumbList } from '@/domain/structured-data';
import { Link } from '@/i18n/navigation';

type Href = ComponentProps<typeof Link>['href'];

/** Breadcrumb for content pages (guides): home, optional parents, current page. Emits BreadcrumbList data. */
export async function ContentBreadcrumbs({
  parents,
  current,
  schemaItems,
}: {
  parents: { name: string; href: Href }[];
  current: string;
  /** Absolute URLs for the structured data: home, each parent, the current page. */
  schemaItems: { name: string; url: string }[];
}) {
  const t = await getTranslations('catalog');
  return (
    <>
      <nav aria-label={t('breadcrumb')} className="text-caption text-text-muted">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {[{ name: t('home'), href: '/' as Href }, ...parents].map((p) => (
            <li key={p.name} className="flex items-center gap-1.5">
              <Link href={p.href} className="hover:underline">
                {p.name}
              </Link>
              <ChevronRight aria-hidden strokeWidth={1.5} className="size-3.5" />
            </li>
          ))}
          <li>
            <span aria-current="page" className="text-text">
              {current}
            </span>
          </li>
        </ol>
      </nav>
      <JsonLd data={{ '@context': 'https://schema.org', ...breadcrumbList(schemaItems) }} />
    </>
  );
}
