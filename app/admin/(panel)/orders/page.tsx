import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { OrderStatusBadge } from '@/components/admin/orders/status-badge';
import { Badge, Button, buttonClasses } from '@/components/ui';
import { formatMoney } from '@/domain/money';
import {
  ORDER_SORTS,
  buildOrderListQuery,
  parseOrderListParams,
  type OrderListFilters,
} from '@/domain/order-list';
import { ORDER_STATUSES } from '@/domain/order-state';
import { listOrders, orderStatusCounts } from '@/server/admin/orders';
import { requireAdmin } from '@/server/admin-guard';

type SearchParams = Record<string, string | string[] | undefined>;

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'orders' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const filters = parseOrderListParams(await searchParams);
  const [list, counts] = await Promise.all([listOrders(filters), orderStatusCounts()]);

  const href = (patch: Partial<OrderListFilters>) => {
    const q = buildOrderListQuery({ ...filters, page: 1, ...patch });
    return `/admin/orders${q ? `?${q}` : ''}`;
  };
  const pageHref = (page: number) => {
    const q = buildOrderListQuery(filters, page);
    return `/admin/orders${q ? `?${q}` : ''}`;
  };
  const exportQuery = buildOrderListQuery({ ...filters, page: 1 });
  const exportHref = `/api/admin/orders/export${exportQuery ? `?${exportQuery}` : ''}`;
  const date = (d: Date) =>
    new Intl.DateTimeFormat(me.locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(d);
  const money = (bani: number) => formatMoney(bani, me.locale);

  const controls = 'h-11 rounded-md border border-border-control bg-surface px-3 text-body-sm';
  const label = 'flex flex-col gap-1.5 text-body-sm font-medium';
  const tabs: { key: OrderListFilters['status']; text: string; count?: number }[] = [
    { key: 'all', text: t('orders.filter.statusAll') },
    { key: 'open', text: t('orders.filter.statusOpen') },
    ...ORDER_STATUSES.filter((s) => counts[s]).map((s) => ({
      key: s,
      text: t(`orders.status.${s}`),
      count: counts[s],
    })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3">{t('orders.title')}</h1>
          <p className="text-body-sm text-text-muted">
            {t('orders.countLabel', { count: list.total })}
          </p>
        </div>
        <a href={exportHref} className={buttonClasses({ variant: 'secondary' })}>
          {t('orders.exportCsv')}
        </a>
      </header>

      <nav aria-label={t('orders.filter.statusTabs')} className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={href({ status: tab.key })}
            aria-current={filters.status === tab.key ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-body-sm ' +
              (filters.status === tab.key
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {tab.text}
            {tab.count !== undefined ? <span className="text-caption">{tab.count}</span> : null}
          </Link>
        ))}
      </nav>

      <form method="get" role="search" className="flex flex-wrap items-end gap-3">
        {filters.status !== 'all' ? (
          <input type="hidden" name="status" value={filters.status} />
        ) : null}
        <label className={`${label} min-w-52 flex-1`}>
          {t('orders.search')}
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder={t('orders.searchPlaceholder')}
            className={controls}
          />
        </label>
        <label className={label}>
          {t('orders.filter.method')}
          <select name="method" defaultValue={filters.method} className={controls}>
            <option value="all">{t('orders.filter.methodAll')}</option>
            <option value="CARD">{t('orders.method.CARD')}</option>
            <option value="COD">{t('orders.method.COD')}</option>
          </select>
        </label>
        <label className={label}>
          {t('orders.filter.from')}
          <input type="date" name="from" defaultValue={filters.from ?? ''} className={controls} />
        </label>
        <label className={label}>
          {t('orders.filter.to')}
          <input type="date" name="to" defaultValue={filters.to ?? ''} className={controls} />
        </label>
        <label className={label}>
          {t('orders.filter.sort')}
          <select name="sort" defaultValue={filters.sort} className={controls}>
            {ORDER_SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`orders.sort.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">{t('orders.apply')}</Button>
        <Link href="/admin/orders" className={buttonClasses({ variant: 'ghost' })}>
          {t('orders.reset')}
        </Link>
      </form>

      {list.items.length === 0 ? (
        <p className="rounded-lg border border-border-subtle bg-surface p-6 text-text-muted">
          {t('orders.empty')}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
          <table className="w-full min-w-[56rem] text-left text-body-sm" data-testid="order-table">
            <thead className="bg-surface-sand text-caption text-text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">
                  {t('orders.col.number')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('orders.col.date')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('orders.col.customer')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('orders.col.status')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('orders.col.payment')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('orders.col.items')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('orders.col.total')}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((o) => (
                <tr key={o.id} className="border-t border-border-subtle hover:bg-surface-sand/50">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      href={`/admin/orders/${o.id}`}
                      className="underline underline-offset-2"
                      data-testid={`order-${o.number}`}
                    >
                      #{o.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{date(o.placedAt)}</td>
                  <td className="px-4 py-3">
                    <div>{o.customerName}</div>
                    <div className="text-caption text-text-muted">{o.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <OrderStatusBadge status={o.status} label={t(`orders.status.${o.status}`)} />
                  </td>
                  <td className="px-4 py-3">
                    <div>{t(`orders.method.${o.paymentMethod}`)}</div>
                    <Badge variant={o.paymentStatus === 'PAID' ? 'new' : 'info'} className="mt-1">
                      {t(`orders.paymentStatus.${o.paymentStatus}`)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">{o.itemCount}</td>
                  <td className="px-4 py-3 text-right font-medium whitespace-nowrap">
                    {money(o.totalBani)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {list.pageCount > 1 ? (
        <nav aria-label={t('orders.pagination')} className="flex items-center justify-center gap-4">
          {list.page > 1 ? (
            <Link
              href={pageHref(list.page - 1)}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              {t('orders.prev')}
            </Link>
          ) : null}
          <span className="text-body-sm">
            {t('orders.pageOf', { page: list.page, pages: list.pageCount })}
          </span>
          {list.page < list.pageCount ? (
            <Link
              href={pageHref(list.page + 1)}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              {t('orders.next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
