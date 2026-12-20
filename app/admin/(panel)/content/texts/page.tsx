import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { MessageEditor } from '@/components/admin/content/message-editor';
import { requireAdmin } from '@/server/admin-guard';
import { SHOP_TEXT_LIMIT, getShopTexts } from '@/server/admin/content';

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ShopTextsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const q = first(sp.q)?.slice(0, 100) ?? '';
  const nsParam = first(sp.ns) ?? '';
  const view = await getShopTexts({ ns: nsParam, q });
  const ns = view.namespaces.some((n) => n.name === nsParam) ? nsParam : '';
  const hasFilter = ns !== '' || q.trim() !== '';
  const link = (name: string) => `/admin/content/texts?ns=${encodeURIComponent(name)}`;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/content" className="text-primary underline underline-offset-2">
            {t('content.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t('content.hub.texts.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('content.texts.intro')}</p>
      </header>

      <form
        method="get"
        role="search"
        aria-label={t('content.texts.search')}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="flex flex-col gap-1 text-body-sm">
          <span className="font-medium">{t('content.texts.search')}</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            className="h-11 w-72 max-w-full rounded-md border border-border-control bg-surface px-3 text-body-sm"
          />
        </label>
        {ns ? <input type="hidden" name="ns" value={ns} /> : null}
        <button
          type="submit"
          className="h-11 rounded-md border border-border-control px-4 text-body-sm hover:bg-surface-sand"
        >
          {t('content.texts.searchButton')}
        </button>
      </form>

      <nav aria-label={t('content.texts.namespaces')} className="flex flex-wrap gap-2">
        {view.namespaces.map((n) => (
          <Link
            key={n.name}
            href={link(n.name)}
            aria-current={n.name === ns ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-body-sm ' +
              (n.name === ns
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {n.name}
            {n.overridden > 0 ? (
              <span className="rounded-full bg-accent-clay-soft px-2 text-caption font-medium text-accent-clay-text">
                {n.overridden}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      {hasFilter ? (
        <>
          <p className="text-body-sm text-text-muted" data-testid="texts-count">
            {t('content.texts.showing', { shown: view.rows.length, total: view.total })}
            {view.total > SHOP_TEXT_LIMIT ? ` ${t('content.texts.narrow')}` : ''}
          </p>
          {view.rows.length === 0 ? (
            <p className="text-body-sm text-text-muted">{t('content.texts.none')}</p>
          ) : (
            <MessageEditor app="shop" rows={view.rows} />
          )}
        </>
      ) : (
        <p className="text-body-sm text-text-muted">{t('content.texts.choose')}</p>
      )}
    </div>
  );
}
