import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { Badge, Button, buttonClasses } from '@/components/ui';
import {
  CUSTOMER_PAGE_SIZE,
  NEWSLETTER_FILTERS,
  parseCustomerFilters,
  type CustomerFilters,
} from '@/domain/customer-admin';
import { formatMoney } from '@/domain/money';
import { listCustomers } from '@/server/admin/customers';
import { requireAdmin } from '@/server/admin-guard';

type SearchParams = Record<string, string | string[] | undefined>;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'customers' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const f = parseCustomerFilters(await searchParams);
  const list = await listCustomers(f);
  const date = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'medium',
    timeZone: 'Europe/Bucharest',
  });
  const pages = Math.max(1, Math.ceil(list.total / CUSTOMER_PAGE_SIZE));
  const href = (patch: Partial<CustomerFilters>) => {
    const n = { ...f, ...patch };
    const p = new URLSearchParams();
    if (n.q) p.set('q', n.q);
    if (n.newsletter) p.set('newsletter', n.newsletter);
    if (n.tag) p.set('tag', n.tag);
    if (n.view === 'deletion') p.set('view', 'deletion');
    if (n.page > 1) p.set('page', String(n.page));
    const qs = p.toString();
    return `/admin/customers${qs ? `?${qs}` : ''}`;
  };
  const controls = 'h-11 rounded-md border border-border-control bg-surface px-3 text-body-sm';
  const label = 'flex flex-col gap-1.5 text-body-sm font-medium';

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-h3">{t('customers.title')}</h1>
        <p className="text-body-sm text-text-muted">
          {t('customers.countLabel', { count: list.total })}
        </p>
      </header>

      <nav aria-label={t('customers.views')} className="flex flex-wrap gap-2">
        {(['all', 'deletion'] as const).map((v) => (
          <Link
            key={v}
            href={href({ view: v, page: 1 })}
            aria-current={f.view === v ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-body-sm ' +
              (f.view === v
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t(`customers.view.${v}`)}
            {v === 'deletion' ? (
              <span className="text-caption">{list.deletionRequests}</span>
            ) : null}
          </Link>
        ))}
      </nav>

      <form method="get" role="search" className="flex flex-wrap items-end gap-3">
        {f.view === 'deletion' ? <input type="hidden" name="view" value="deletion" /> : null}
        <label className={`${label} min-w-52 flex-1`}>
          {t('customers.search')}
          <input
            type="search"
            name="q"
            defaultValue={f.q}
            placeholder={t('customers.searchPlaceholder')}
            className={controls}
          />
        </label>
        <label className={label}>
          {t('customers.filter.newsletter')}
          <select name="newsletter" defaultValue={f.newsletter ?? ''} className={controls}>
            <option value="">{t('customers.filter.any')}</option>
            {NEWSLETTER_FILTERS.map((n) => (
              <option key={n} value={n}>
                {t(`customers.filter.${n}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('customers.filter.tag')}
          <input name="tag" defaultValue={f.tag} className={`${controls} w-36`} />
        </label>
        <Button type="submit">{t('customers.apply')}</Button>
        <Link href="/admin/customers" className={buttonClasses({ variant: 'ghost' })}>
          {t('customers.reset')}
        </Link>
      </form>

      {list.rows.length === 0 ? (
        <p className="rounded-lg border border-border-subtle bg-surface p-6 text-text-muted">
          {t('customers.empty')}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
          <table
            className="w-full min-w-[50rem] text-left text-body-sm"
            data-testid="customer-table"
          >
            <thead className="bg-surface-sand text-caption text-text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">
                  {t('customers.col.customer')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('customers.col.orders')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('customers.col.spent')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('customers.col.points')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('customers.col.newsletter')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('customers.col.tags')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('customers.col.since')}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((c) => (
                <tr key={c.id} className="border-t border-border-subtle hover:bg-surface-sand/50">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/customers/${c.id}`}
                      className="font-medium underline underline-offset-2"
                      data-testid={`customer-${c.email}`}
                    >
                      {[c.firstName, c.lastName].filter(Boolean).join(' ') || c.email}
                    </Link>
                    <div className="text-caption text-text-muted">{c.email}</div>
                    {c.deletionRequestedAt ? (
                      <Badge variant="sale" className="mt-1">
                        {t('customers.deletionBadge')}
                      </Badge>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right">{c.spend.orders}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {formatMoney(c.spend.spentBani, me.locale)}
                  </td>
                  <td className="px-4 py-3 text-right">{c.pointsAvailable}</td>
                  <td className="px-4 py-3">
                    <Badge variant={c.newsletterOptIn ? 'new' : 'info'}>
                      {t(c.newsletterOptIn ? 'customers.subscribed' : 'customers.notSubscribed')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">{c.tags.join(', ') || '–'}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{date.format(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 ? (
        <nav
          aria-label={t('customers.pagination')}
          className="flex items-center gap-3 text-body-sm"
        >
          {f.page > 1 ? (
            <Link href={href({ page: f.page - 1 })}>← {t('customers.prev')}</Link>
          ) : null}
          <span>{t('customers.page', { page: f.page, pages })}</span>
          {f.page < pages ? (
            <Link href={href({ page: f.page + 1 })}>{t('customers.next')} →</Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
