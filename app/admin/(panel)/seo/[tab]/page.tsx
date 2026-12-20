import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { NotFoundTable } from '@/components/admin/seo/not-found-table';
import { requireAdmin } from '@/server/admin-guard';
import { listNotFound } from '@/server/admin/seo-404';

/** SEO hub tabs; later slices add the audit, keywords, pages, speed and merchant tabs. */
const TABS = ['404'] as const;
type Tab = (typeof TABS)[number];

export default async function SeoPage({ params }: { params: Promise<{ tab: string }> }) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { tab } = await params;
  if (!(TABS as readonly string[]).includes(tab)) notFound();
  const current = tab as Tab;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('seo.title')}</h1>
      <nav aria-label={t('seo.title')} className="flex flex-wrap gap-2">
        {TABS.map((key) => (
          <Link
            key={key}
            href={`/admin/seo/${key}`}
            aria-current={key === current ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center rounded-full border px-3.5 text-body-sm ' +
              (key === current
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t(`seo.tabs.${key}`)}
          </Link>
        ))}
      </nav>
      {current === '404' ? (
        <>
          <p className="text-body-sm text-text-muted">{t('seo.notFound.intro')}</p>
          <NotFoundTable
            rows={(await listNotFound()).map((r) => ({
              id: r.id,
              path: r.path,
              count: r.count,
              lastSeenAt: r.lastSeenAt.toISOString(),
              referrer: r.referrer,
            }))}
          />
        </>
      ) : null}
    </div>
  );
}
