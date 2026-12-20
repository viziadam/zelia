import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { buildAirlinePages } from '@/domain/airline-pages';
import { requireAdmin } from '@/server/admin-guard';
import { listGuideRows } from '@/server/admin/guides';
import { setAirlinePagesAction } from '@/server/admin/guides-actions';
import { prisma } from '@/server/db';
import { airlinePagesEnabled } from '@/server/guides';
import { buttonClasses } from '@/components/ui/button';

export default async function GuidesAdminPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const [rows, enabled, airlineRows] = await Promise.all([
    listGuideRows(),
    airlinePagesEnabled(),
    prisma.airlineCabinSize.findMany(),
  ]);
  const airlines = buildAirlinePages(airlineRows);
  const date = new Intl.DateTimeFormat(me.locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h3">{t('guides.title')}</h1>
          <p className="max-w-3xl text-body-sm text-text-muted">{t('guides.intro')}</p>
        </div>
        <Link href="/admin/guides/new" className={buttonClasses({ size: 'md' })}>
          {t('guides.new')}
        </Link>
      </header>

      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[36rem] text-left text-body-sm" data-testid="guides-table">
          <thead className="bg-surface-sand text-caption text-text-muted uppercase">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                {t('guides.col.title')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('guides.col.languages')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('guides.col.status')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('guides.col.updated')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-text-muted">
                  {t('guides.empty')}
                </td>
              </tr>
            ) : null}
            {rows.map((g) => (
              <tr key={g.id} className="border-t border-border-subtle" data-testid="guide-row">
                <th scope="row" className="px-4 py-2.5 font-medium">
                  <Link
                    href={`/admin/guides/${g.id}`}
                    className="text-primary underline underline-offset-2"
                  >
                    {g.title}
                  </Link>
                </th>
                <td className="px-4 py-2.5">{g.locales.map((l) => l.toUpperCase()).join(' · ')}</td>
                <td className="px-4 py-2.5">
                  {g.published ? t('guides.published') : t('guides.draft')}
                </td>
                <td className="px-4 py-2.5">{date.format(g.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section
        aria-labelledby="airline-pages"
        className="flex max-w-3xl flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5"
      >
        <h2 id="airline-pages" className="text-h5">
          {t('guides.airline.title')}
        </h2>
        <p className="text-body-sm text-text-muted">{t('guides.airline.intro')}</p>
        <p className="text-body-sm" data-testid="airline-count">
          {airlines.length
            ? t('guides.airline.ready', {
                count: airlines.length,
                names: airlines.map((a) => a.name).join(', '),
              })
            : t('guides.airline.none')}
        </p>
        <form action={setAirlinePagesAction} className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-body-sm">
            <input type="checkbox" name="enabled" defaultChecked={enabled} className="size-5" />
            {t('guides.airline.enabled')}
          </label>
          <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
            {t('guides.airline.save')}
          </button>
        </form>
      </section>
    </div>
  );
}
