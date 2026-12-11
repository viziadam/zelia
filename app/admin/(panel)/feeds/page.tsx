import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { RegenerateTokenButton } from '@/components/admin/feeds/regenerate-button';
import { Badge } from '@/components/ui';
import { FEED_FILES } from '@/domain/feeds';
import { LOCALES } from '@/i18n/routing';
import { requireAdmin } from '@/server/admin-guard';
import { toggleFeedAction } from '@/server/admin/feeds-actions';
import { FEED_KINDS, feedUrl, loadFeedOverview } from '@/server/feeds';

export default async function FeedsPage() {
  const me = await requireAdmin({ area: 'marketing' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const o = await loadFeedOverview();
  const date = new Intl.DateTimeFormat(me.locale, { dateStyle: 'medium', timeStyle: 'short' });
  const withProblems = LOCALES.filter((l) => o.languages[l].problems.length > 0);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h3">{t('feeds.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('feeds.intro')}</p>

      <dl className="grid gap-3 sm:grid-cols-3" data-testid="feeds-counts">
        {LOCALES.map((l) => (
          <div key={l} className="rounded-lg border border-border-subtle bg-surface p-4">
            <dt className="text-body-sm text-text-muted">{t(`feeds.language.${l}`)}</dt>
            <dd className="text-h4 tabular-nums" data-testid={`feeds-published-${l}`}>
              {t('feeds.published', {
                published: o.languages[l].published,
                total: o.languages[l].total,
              })}
            </dd>
          </div>
        ))}
      </dl>

      {FEED_KINDS.map((kind) => (
        <section
          key={kind}
          className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4"
          data-testid={`feed-${kind}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-h5">{FEED_FILES[kind].label}</h2>
              <Badge variant={o.switches[kind] ? 'new' : 'low-stock'}>
                {t(o.switches[kind] ? 'feeds.on' : 'feeds.off')}
              </Badge>
            </div>
            <form action={toggleFeedAction}>
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="enabled" value={o.switches[kind] ? 'false' : 'true'} />
              <button
                type="submit"
                data-testid={`feed-toggle-${kind}`}
                className="h-10 rounded-md border border-border-control bg-surface px-3 text-body-sm font-medium"
              >
                {t(o.switches[kind] ? 'feeds.switchOff' : 'feeds.switchOn')}
              </button>
            </form>
          </div>
          <p className="text-body-sm text-text-muted">{t(`feeds.kindHint.${kind}`)}</p>
          <ul className="flex flex-col gap-3">
            {LOCALES.map((l) => {
              const fetched = o.lastFetch[kind][l];
              return (
                <li key={l} className="flex flex-col gap-1">
                  <label htmlFor={`feed-url-${kind}-${l}`} className="text-body-sm font-medium">
                    {t(`feeds.language.${l}`)}
                    <span className="ml-2 font-normal text-text-muted">
                      {fetched
                        ? t('feeds.lastFetch', { when: date.format(fetched) })
                        : t('feeds.neverFetched')}
                    </span>
                  </label>
                  <input
                    id={`feed-url-${kind}-${l}`}
                    readOnly
                    value={feedUrl(o.siteUrl, kind, l, o.token)}
                    data-testid={`feed-url-${kind}-${l}`}
                    className="h-10 w-full rounded-md border border-border-control bg-surface-muted px-3 font-mono text-caption"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4">
        <h2 className="text-h5">{t('feeds.token.title')}</h2>
        <p className="text-body-sm text-text-muted">{t('feeds.token.hint')}</p>
        <div>
          <RegenerateTokenButton />
        </div>
      </section>

      <section className="flex flex-col gap-3" data-testid="feeds-problems">
        <h2 className="text-h5">{t('feeds.problems.title')}</h2>
        {withProblems.length === 0 ? (
          <p className="rounded-lg border border-border-subtle bg-surface p-6 text-body-sm text-text-muted">
            {t('feeds.problems.none')}
          </p>
        ) : (
          withProblems.map((l) => (
            <details
              key={l}
              className="rounded-lg border border-border-subtle bg-surface p-4"
              open={l === withProblems[0]}
            >
              <summary className="cursor-pointer text-body-sm font-medium">
                {t(`feeds.language.${l}`)} ({o.languages[l].problems.length})
              </summary>
              <ul className="mt-3 flex flex-col gap-2">
                {o.languages[l].problems.map((p) => (
                  <li key={p.sku} className="text-body-sm" data-testid="feed-problem">
                    <span className="font-medium">{p.sku}</span> – {p.name}:{' '}
                    {p.issues.map((i) => t(`feeds.issue.${i}`)).join(', ')}
                  </li>
                ))}
              </ul>
            </details>
          ))
        )}
      </section>
    </div>
  );
}
