import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { TRANSLATION_TYPES, LOCALES, type TranslationTypeKey } from '@/domain/translations';
import { requireAdmin } from '@/server/admin-guard';
import { getTranslationOverview } from '@/server/admin/translations';
import { RequestTranslations } from '@/components/admin/translations/translation-controls';
import { getAiProvider } from '@/server/ai/config';
import { liveTranslatorDeps } from '@/server/ai/translation-drafts';
import { countMissingProductTranslations } from '@/server/ai/translation-requests';

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TranslationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const typeParam = first(sp.type);
  const current: TranslationTypeKey =
    TRANSLATION_TYPES.find((x) => x.key === typeParam)?.key ?? 'products';
  const onlyMissing = first(sp.missing) === '1';

  const { overview, items } = await getTranslationOverview();
  const summaryOf = (k: TranslationTypeKey) => overview.find((o) => o.key === k)!.summary;
  const list = items[current].filter((i) => !onlyMissing || i.missing.length > 0);
  const totalIncomplete = overview.reduce((n, o) => n + o.summary.incomplete, 0);
  const aiConnected = (await getAiProvider()) !== null;
  const readyDrafts = (await (await liveTranslatorDeps()).store.list(['ready'], 500)).length;
  const missingForAi =
    aiConnected && current === 'products' ? await countMissingProductTranslations() : 0;
  const query = (type: TranslationTypeKey, missing: boolean) =>
    `/admin/translations?type=${type}${missing ? '&missing=1' : ''}`;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-h3">{t('translations.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('translations.intro')}</p>
        {totalIncomplete === 0 ? (
          <p className="text-body-sm font-medium text-success" data-testid="translations-all-done">
            {t('translations.allComplete')}
          </p>
        ) : null}
        {aiConnected ? null : (
          <p className="text-caption text-text-muted" data-testid="translations-ai-off">
            {t('translations.aiOff')}
          </p>
        )}
        {readyDrafts > 0 ? (
          <Link
            href="/admin/translations/drafts"
            className="text-body-sm font-medium text-primary underline underline-offset-2"
            data-testid="translations-drafts-link"
          >
            {t('translations.ai.draftsLink', { count: readyDrafts })}
          </Link>
        ) : null}
        {aiConnected && current === 'products' ? (
          <RequestTranslations missing={missingForAi} />
        ) : null}
      </header>

      <nav aria-label={t('translations.typesNav')} className="flex flex-wrap gap-2">
        {TRANSLATION_TYPES.map(({ key }) => {
          const s = summaryOf(key);
          return (
            <Link
              key={key}
              href={query(key, onlyMissing)}
              aria-current={key === current ? 'page' : undefined}
              className={
                'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-body-sm ' +
                (key === current
                  ? 'border-primary bg-primary text-surface'
                  : 'border-border-control bg-surface hover:bg-surface-sand')
              }
            >
              {t(`translations.type.${key}`)}
              {s.incomplete > 0 ? (
                <span
                  className={
                    'rounded-full px-2 text-caption font-medium ' +
                    (key === current
                      ? 'bg-surface text-primary'
                      : 'bg-accent-clay-soft text-accent-clay-text')
                  }
                  data-testid={`count-${key}`}
                >
                  {s.incomplete}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <section
        aria-label={t(`translations.type.${current}`)}
        className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-h5">{t(`translations.type.${current}`)}</h2>
          <div className="flex items-center gap-3">
            <span className="text-body-sm text-text-muted" data-testid="translations-summary">
              {t('translations.summary', {
                incomplete: summaryOf(current).incomplete,
                total: summaryOf(current).total,
              })}
            </span>
            <Link
              href={query(current, !onlyMissing)}
              aria-current={onlyMissing ? 'true' : undefined}
              className={
                'inline-flex h-9 items-center rounded-md border px-3 text-body-sm ' +
                (onlyMissing
                  ? 'border-primary bg-primary text-surface'
                  : 'border-border-control hover:bg-surface-sand')
              }
            >
              {t('translations.onlyMissing')}
            </Link>
          </div>
        </div>

        {list.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('translations.empty')}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border-subtle">
            <table
              className="w-full min-w-[32rem] text-left text-body-sm"
              data-testid="translations-table"
            >
              <thead className="bg-surface-sand text-caption text-text-muted uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    {t('translations.item')}
                  </th>
                  {LOCALES.map((l) => (
                    <th key={l} scope="col" className="px-4 py-2.5">
                      {l.toUpperCase()}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">{t('translations.edit')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((it) => (
                  <tr key={it.id} className="border-t border-border-subtle">
                    <th scope="row" className="px-4 py-2.5 font-medium">
                      {it.label}
                    </th>
                    {LOCALES.map((l) => {
                      const missing = it.missing.includes(l);
                      return (
                        <td key={l} className="px-4 py-2.5">
                          <span
                            className={
                              missing ? 'font-medium text-accent-clay-text' : 'text-success'
                            }
                            data-locale={l}
                            data-missing={missing ? 'true' : 'false'}
                          >
                            <span aria-hidden="true">{missing ? '–' : '✓'}</span>
                            <span className="sr-only">
                              {missing ? t('translations.missing') : t('translations.complete')}
                            </span>
                          </span>
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5 text-right">
                      {it.href ? (
                        <Link href={it.href} className="text-primary underline underline-offset-2">
                          {t('translations.edit')}
                        </Link>
                      ) : (
                        <span className="text-caption text-text-muted">
                          {t('translations.noEditor')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
