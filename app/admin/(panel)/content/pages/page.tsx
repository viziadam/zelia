import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { LOCALES } from '@/i18n/routing';
import { requireAdmin } from '@/server/admin-guard';
import { listPages } from '@/server/admin/content';

export default async function ContentPagesPage() {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const pages = await listPages();
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/content" className="text-primary underline underline-offset-2">
            {t('content.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t('content.hub.pages.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('content.pages.intro')}</p>
      </header>
      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[36rem] text-left text-body-sm" data-testid="pages-table">
          <thead className="bg-surface-sand text-caption text-text-muted uppercase">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                {t('content.pages.page')}
              </th>
              {LOCALES.map((l) => (
                <th key={l} scope="col" className="px-4 py-2.5">
                  {l.toUpperCase()}
                </th>
              ))}
              <th scope="col" className="px-4 py-2.5">
                {t('content.pages.status')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">{t('content.pages.edit')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p) => (
              <tr
                key={p.id}
                className="border-t border-border-subtle"
                data-testid={`page-${p.key}`}
              >
                <th scope="row" className="px-4 py-2.5 font-medium">
                  {t(`content.pageKey.${p.key}`)}
                </th>
                {LOCALES.map((l) => (
                  <td key={l} className="px-4 py-2.5">
                    {p.locales[l]?.title ?? '–'}
                  </td>
                ))}
                <td className="px-4 py-2.5">
                  {p.published ? t('content.pages.published') : t('content.pages.draft')}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Link
                    href={`/admin/content/pages/${p.id}`}
                    className="text-primary underline underline-offset-2"
                  >
                    {t('content.pages.edit')}
                    <span className="sr-only"> {t(`content.pageKey.${p.key}`)}</span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
