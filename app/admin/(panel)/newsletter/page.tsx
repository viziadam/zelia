import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { NewsletterSettingsForm } from '@/components/admin/newsletter/settings-form';
import { Badge } from '@/components/ui';
import { loadSubscribers, SUBSCRIBER_STATUSES } from '@/server/admin/newsletter';
import { requireAdmin } from '@/server/admin-guard';

const STATUS_BADGE = { ACTIVE: 'new', PENDING: 'info', UNSUBSCRIBED: 'low-stock' } as const;

export default async function NewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const me = await requireAdmin({ area: 'marketing' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const status = SUBSCRIBER_STATUSES.find((s) => s === sp.status) ?? null;
  const q = (sp.q ?? '').slice(0, 100);
  const list = await loadSubscribers(status, q);
  const date = new Intl.DateTimeFormat(me.locale, { dateStyle: 'medium', timeStyle: 'short' });
  const exportHref = `/api/admin/newsletter/export${status ? `?status=${status}` : ''}`;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h3">{t('newsletter.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('newsletter.intro')}</p>
      <dl className="grid gap-3 sm:grid-cols-3" data-testid="newsletter-counts">
        {SUBSCRIBER_STATUSES.map((s) => (
          <div key={s} className="rounded-lg border border-border-subtle bg-surface p-4">
            <dt className="text-body-sm text-text-muted">{t(`newsletter.status.${s}`)}</dt>
            <dd className="text-h4 tabular-nums" data-testid={`count-${s}`}>
              {list.counts[s]}
            </dd>
          </div>
        ))}
      </dl>
      <NewsletterSettingsForm abandonedCartHours={list.config.abandonedCartHours} />
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-h5">{t('newsletter.subscribers')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <form action="/admin/newsletter" className="flex items-center gap-2" role="search">
              <select
                name="status"
                defaultValue={status ?? ''}
                aria-label={t('newsletter.filterStatus')}
                className="h-10 rounded-md border border-border-control bg-surface px-3 text-body-sm"
              >
                <option value="">{t('newsletter.allStatuses')}</option>
                {SUBSCRIBER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`newsletter.status.${s}`)}
                  </option>
                ))}
              </select>
              <input
                name="q"
                defaultValue={q}
                aria-label={t('newsletter.search')}
                placeholder={t('newsletter.search')}
                className="h-10 rounded-md border border-border-control bg-surface px-3 text-body-sm"
              />
              <button
                type="submit"
                className="h-10 rounded-md border border-border-control bg-surface px-3 text-body-sm"
              >
                {t('newsletter.filter')}
              </button>
            </form>
            <a
              href={exportHref}
              download
              data-testid="newsletter-export"
              className="inline-flex h-10 items-center rounded-md border border-border-control bg-surface px-3 text-body-sm font-medium"
            >
              {t('newsletter.export')}
            </a>
          </div>
        </div>
        {list.rows.length === 0 ? (
          <p className="rounded-lg border border-border-subtle bg-surface p-6 text-body-sm text-text-muted">
            {t('newsletter.empty')}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
            <table
              className="w-full min-w-[40rem] text-left text-body-sm"
              data-testid="newsletter-subscribers"
            >
              <thead className="border-b border-border-subtle text-text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('newsletter.email')}</th>
                  <th className="px-4 py-3 font-medium">{t('newsletter.statusLabel')}</th>
                  <th className="px-4 py-3 font-medium">{t('newsletter.locale')}</th>
                  <th className="px-4 py-3 font-medium">{t('newsletter.source')}</th>
                  <th className="px-4 py-3 font-medium">{t('newsletter.consentAt')}</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-4 py-3 font-medium">{r.email}</td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_BADGE[r.status]}>
                        {t(`newsletter.status.${r.status}`)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 uppercase">{r.locale}</td>
                    <td className="px-4 py-3">{t(`newsletter.sources.${r.source}`)}</td>
                    <td className="px-4 py-3 tabular-nums">{date.format(r.consentAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.total > list.rows.length ? (
          <p className="text-caption text-text-muted">
            {t('newsletter.limited', { shown: list.rows.length, total: list.total })}
          </p>
        ) : null}
      </section>
    </div>
  );
}
