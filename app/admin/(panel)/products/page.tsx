import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ProductTable, type TableRow } from '@/components/admin/products/product-table';
import { Button, buttonClasses } from '@/components/ui';
import { PRODUCT_STATUSES, type ProductStatusValue } from '@/domain/product-form';
import {
  getEditorReferences,
  listProducts,
  type ProductListFilters,
} from '@/server/admin/products';
import { requireAdmin } from '@/server/admin-guard';

const SORTS = ['updated', 'name', 'sku', 'price_asc', 'price_desc', 'stock'] as const;
const STOCKS = ['all', 'in', 'out', 'low'] as const;

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'products' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const status = one(sp.status);
  const stock = one(sp.stock);
  const sort = one(sp.sort);
  const filters: ProductListFilters = {
    q: one(sp.q),
    status: (PRODUCT_STATUSES as readonly string[]).includes(status)
      ? (status as ProductStatusValue)
      : 'all',
    categoryId: one(sp.category) || undefined,
    stock: (STOCKS as readonly string[]).includes(stock)
      ? (stock as ProductListFilters['stock'])
      : 'all',
    sort: (SORTS as readonly string[]).includes(sort)
      ? (sort as ProductListFilters['sort'])
      : 'updated',
    page: Number(one(sp.page)) || 1,
  };
  const [list, refs] = await Promise.all([listProducts(filters), getEditorReferences()]);

  const rows: TableRow[] = list.items.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    brand: p.brand,
    imageUrl: p.imageUrl,
    status: p.status,
    priceBani: p.priceBani,
    compareAtPriceBani: p.compareAtPriceBani,
    available: Math.max(0, p.supplierStock - p.stockBuffer),
    synced: p.supplierSyncedAt != null,
    variantGroupCode: p.variantGroupCode,
    categoryName: p.categoryName,
    updatedAt: p.updatedAt.toISOString(),
  }));

  const pageHref = (page: number) => {
    const q = new URLSearchParams();
    if (filters.q) q.set('q', filters.q);
    if (filters.status !== 'all') q.set('status', filters.status!);
    if (filters.categoryId) q.set('category', filters.categoryId);
    if (filters.stock !== 'all') q.set('stock', filters.stock!);
    if (filters.sort !== 'updated') q.set('sort', filters.sort!);
    if (page > 1) q.set('page', String(page));
    const s = q.toString();
    return `/admin/products${s ? `?${s}` : ''}`;
  };

  const exportQuery = new URLSearchParams();
  if (filters.q) exportQuery.set('q', filters.q);
  if (filters.status !== 'all') exportQuery.set('status', filters.status!);
  if (filters.categoryId) exportQuery.set('category', filters.categoryId);
  if (filters.stock !== 'all') exportQuery.set('stock', filters.stock!);
  const exportHref = `/api/admin/products/export${exportQuery.size ? `?${exportQuery}` : ''}`;

  const controls = 'h-11 rounded-md border border-border-control bg-surface px-3 text-body-sm';
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3">{t('products.title')}</h1>
          <p className="text-body-sm text-text-muted">
            {t('products.countLabel', { count: list.total })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/admin/products/import" className={buttonClasses({ variant: 'secondary' })}>
            {t('products.import.importButton')}
          </Link>
          <a href={exportHref} className={buttonClasses({ variant: 'secondary' })}>
            {t('products.import.exportButton')}
          </a>
          <Link href="/admin/products/new" className={buttonClasses({})}>
            {t('products.new')}
          </Link>
        </div>
      </header>

      <form method="get" role="search" className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-44 flex-1 flex-col gap-1.5 text-body-sm font-medium">
          {t('products.search')}
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder={t('products.searchPlaceholder')}
            className={controls}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('products.filter.status')}
          <select name="status" defaultValue={filters.status} className={controls}>
            <option value="all">{t('products.filter.statusAll')}</option>
            {PRODUCT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`products.status.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('products.filter.category')}
          <select name="category" defaultValue={filters.categoryId ?? ''} className={controls}>
            <option value="">{t('products.filter.categoryAll')}</option>
            {refs.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('products.filter.stock')}
          <select name="stock" defaultValue={filters.stock} className={controls}>
            <option value="all">{t('products.filter.stockAll')}</option>
            <option value="in">{t('products.filter.stockIn')}</option>
            <option value="low">{t('products.filter.stockLow')}</option>
            <option value="out">{t('products.filter.stockOut')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('products.filter.sort')}
          <select name="sort" defaultValue={filters.sort} className={controls}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`products.sort.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">{t('products.apply')}</Button>
        <Link href="/admin/products" className={buttonClasses({ variant: 'ghost' })}>
          {t('products.reset')}
        </Link>
      </form>

      <ProductTable rows={rows} categories={refs.categories} />

      {list.pageCount > 1 ? (
        <nav
          aria-label={t('products.pagination')}
          className="flex items-center justify-center gap-4"
        >
          {list.page > 1 ? (
            <Link
              href={pageHref(list.page - 1)}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              {t('products.prev')}
            </Link>
          ) : null}
          <span className="text-body-sm">
            {t('products.pageOf', { page: list.page, pages: list.pageCount })}
          </span>
          {list.page < list.pageCount ? (
            <Link
              href={pageHref(list.page + 1)}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              {t('products.next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
