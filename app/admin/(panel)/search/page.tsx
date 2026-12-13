import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { OrderStatusBadge } from '@/components/admin/orders/status-badge';
import { Badge } from '@/components/ui';
import { formatMoney } from '@/domain/money';
import type { OrderStatus } from '@/domain/order-state';
import { searchAdmin, SEARCH_LIMIT } from '@/server/admin/search';
import { requireAdmin } from '@/server/admin-guard';

export const metadata = { robots: { index: false } };

export default async function AdminSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const me = await requireAdmin();
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q) ?? '';
  const r = await searchAdmin(me.role, q);
  const total = r.orders.length + r.products.length + r.customers.length;

  const block = (
    key: 'orders' | 'products' | 'customers',
    count: number,
    children: React.ReactNode,
  ) =>
    count > 0 ? (
      <section aria-label={t(`search.${key}`)} className="flex flex-col gap-2">
        <h2 className="text-h5">
          {t(`search.${key}`)} <span className="text-body-sm text-text-muted">({count})</span>
        </h2>
        <ul className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
          {children}
        </ul>
        {count >= SEARCH_LIMIT ? (
          <p className="text-caption text-text-muted">
            {t('search.limited', { count: SEARCH_LIMIT })}
          </p>
        ) : null}
      </section>
    ) : null;
  const item =
    'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-body-sm hover:bg-surface-sand/50';

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('search.title')}</h1>
      <form action="/admin/search" method="get" role="search" className="flex gap-3">
        <input
          type="search"
          name="q"
          defaultValue={r.q}
          aria-label={t('topbar.search')}
          placeholder={t('topbar.search')}
          className="h-11 w-full max-w-xl rounded-md border border-border-control bg-surface px-3 text-body-sm"
        />
        <button
          type="submit"
          className="h-11 rounded-md bg-primary px-5 text-body-sm font-medium text-surface"
        >
          {t('search.submit')}
        </button>
      </form>

      {r.q.length < 2 ? (
        <p className="text-text-muted">{t('search.tooShort')}</p>
      ) : total === 0 ? (
        <p className="text-text-muted" data-testid="search-empty">
          {t('search.none', { q: r.q })}
        </p>
      ) : null}

      {block(
        'orders',
        r.orders.length,
        r.orders.map((o) => (
          <li key={o.id}>
            <Link
              href={`/admin/orders/${o.id}`}
              className={item}
              data-testid={`hit-order-${o.number}`}
            >
              <span>
                <strong>#{o.number}</strong> · {o.name}
                <span className="block text-caption text-text-muted">{o.email}</span>
              </span>
              <span className="flex items-center gap-3">
                <OrderStatusBadge
                  status={o.status as OrderStatus}
                  label={t(`orders.status.${o.status}`)}
                />
                {formatMoney(o.totalBani, me.locale)}
              </span>
            </Link>
          </li>
        )),
      )}
      {block(
        'products',
        r.products.length,
        r.products.map((p) => (
          <li key={p.id}>
            <Link
              href={`/admin/products/${p.id}`}
              className={item}
              data-testid={`hit-product-${p.sku}`}
            >
              <span>
                <strong>{p.name}</strong>
                <span className="block text-caption text-text-muted">{p.sku}</span>
              </span>
              <Badge variant={p.status === 'ACTIVE' ? 'new' : 'info'}>
                {t(`products.status.${p.status}`)}
              </Badge>
            </Link>
          </li>
        )),
      )}
      {block(
        'customers',
        r.customers.length,
        r.customers.map((c) => (
          <li key={c.id}>
            {/* The customer module arrives in S2.9; until then the customer's orders are the useful view. */}
            <Link
              href={`/admin/orders?q=${encodeURIComponent(c.email)}`}
              className={item}
              data-testid="hit-customer"
            >
              <span>
                <strong>{c.name || c.email}</strong>
                <span className="block text-caption text-text-muted">{c.email}</span>
              </span>
              <span className="text-text-muted">
                {t('search.customerOrders', { count: c.orders })}
              </span>
            </Link>
          </li>
        )),
      )}
    </div>
  );
}
