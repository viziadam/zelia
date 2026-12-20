import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ClicksChart } from '@/components/admin/growth/clicks-chart';
import { SummaryButton } from '@/components/admin/growth/summary-button';
import {
  OVERVIEW_LOCALES,
  OVERVIEW_PERIODS,
  parseOverviewParams,
  type Kpi,
  type RankedRow,
} from '@/domain/growth/overview';
import { formatMoney } from '@/domain/money';
import { rateMetric } from '@/domain/rum';
import { getDailySummary } from '@/server/ai/daily-summary';
import { bucharestDay } from '@/server/growth/gsc-run';
import { getOverview } from '@/server/growth/overview';
import { requireAdmin } from '@/server/admin-guard';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';
const pill = 'inline-flex h-9 items-center rounded-full border px-3.5 text-body-sm ' as const;
const pillOn = 'border-primary bg-primary text-surface';
const pillOff = 'border-border-control bg-surface hover:bg-surface-sand';

type SearchParams = Record<string, string | string[] | undefined>;

export default async function GrowthOverviewPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const params = parseOverviewParams(await searchParams);
  const { overview, queries, pages, annotations, todos } = await getOverview(
    params.days,
    params.locale,
    me.locale,
  );
  const summary = await getDailySummary(me.locale === 'en' ? 'en' : 'hu');
  const todayDay = bucharestDay(new Date());
  const num = (n: number) => new Intl.NumberFormat(me.locale).format(n);
  const dec = (n: number, digits: number) =>
    new Intl.NumberFormat(me.locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(n);
  const day = (iso: string) =>
    new Intl.DateTimeFormat(me.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${iso}T12:00:00Z`),
    );
  const href = (days: number, locale: string) => `/admin/growth?days=${days}&locale=${locale}`;
  const kpiText = (k: Kpi['key'], v: number | null): string => {
    if (v === null) return '–';
    switch (k) {
      case 'ctr':
      case 'conversion':
        return `${dec(v / 100, 2)}%`;
      case 'position':
        return dec(v / 100, 1);
      case 'revenue':
        return formatMoney(v, me.locale);
      default:
        return num(v);
    }
  };
  const deltaTone = (k: Kpi) => {
    if (k.deltaPercent === null || k.deltaPercent === 0) return 'text-text-muted';
    const good = k.deltaPercent > 0 === (k.betterWhen === 'up');
    return good ? 'text-accent-pine' : 'text-accent-clay-text';
  };
  const hasSearch = overview.kpis.some((k) =>
    k.key === 'impressions' ? (k.value ?? 0) > 0 : false,
  );
  const exportBase = `/api/admin/growth/export?days=${params.days}&locale=${params.locale}`;
  const channelEntries = Object.entries(overview.channels).sort(
    (a, b) => b[1]!.revenueBani - a[1]!.revenueBani,
  );
  const cwv = overview.cwv;

  const topTable = (rows: RankedRow[], kind: 'query' | 'page') => (
    <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
      <table className="w-full min-w-[36rem] text-left text-body-sm" data-testid={`top-${kind}`}>
        <thead className="bg-surface-sand text-caption text-text-muted uppercase">
          <tr>
            <th scope="col" className="px-4 py-2.5">
              {t(`growth.col.${kind}`)}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {t('growth.col.clicks')}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {t('growth.col.impressions')}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {t('growth.col.ctr')}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {t('growth.col.position')}
            </th>
            <th scope="col" className="px-4 py-2.5">
              {t('growth.col.change')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-border-subtle">
              <th scope="row" className="max-w-xs truncate px-4 py-2.5 font-normal" title={r.key}>
                {r.key}
              </th>
              <td className="px-4 py-2.5 tabular-nums">{num(r.clicks)}</td>
              <td className="px-4 py-2.5 tabular-nums">{num(r.impressions)}</td>
              <td className="px-4 py-2.5 tabular-nums">{dec(r.ctrBps / 100, 2)}%</td>
              <td className="px-4 py-2.5 tabular-nums">
                {r.position100 === null ? '–' : dec(r.position100 / 100, 1)}
              </td>
              <td className="px-4 py-2.5 tabular-nums text-text-muted">
                {r.deltaPercent === null
                  ? t('growth.new')
                  : `${r.deltaPercent > 0 ? '+' : ''}${r.deltaPercent}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h3">{t('growth.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('growth.intro')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <nav aria-label={t('growth.period')} className="flex flex-wrap items-center gap-2">
          <span className="text-body-sm text-text-muted">{t('growth.period')}</span>
          {OVERVIEW_PERIODS.map((d) => (
            <Link
              key={d}
              href={href(d, params.locale)}
              aria-current={d === params.days ? 'page' : undefined}
              className={pill + (d === params.days ? pillOn : pillOff)}
            >
              {t('growth.days', { days: d })}
            </Link>
          ))}
        </nav>
        <nav aria-label={t('growth.language')} className="flex flex-wrap items-center gap-2">
          <span className="text-body-sm text-text-muted">{t('growth.language')}</span>
          {OVERVIEW_LOCALES.map((l) => (
            <Link
              key={l}
              href={href(params.days, l)}
              aria-current={l === params.locale ? 'page' : undefined}
              className={pill + (l === params.locale ? pillOn : pillOff)}
            >
              {t(`growth.lang.${l}`)}
            </Link>
          ))}
        </nav>
      </div>
      <p className="text-caption text-text-muted" data-testid="overview-range">
        {t('growth.range', {
          from: day(overview.range.from),
          to: day(overview.range.to),
          pfrom: day(overview.previousRange.from),
          pto: day(overview.previousRange.to),
        })}
      </p>

      {!hasSearch ? (
        <p className={card + ' text-body-sm'} data-testid="overview-no-search">
          {t('growth.noSearch')}{' '}
          <Link href="/admin/integrations" className="underline">
            {t('growth.toIntegrations')}
          </Link>
        </p>
      ) : null}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="overview-kpis">
        {overview.kpis.map((k) => (
          <li
            key={k.key}
            className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-surface p-4"
            data-testid={`kpi-${k.key}`}
          >
            <span className="text-caption text-text-muted uppercase">
              {t(`growth.kpi.${k.key}`)}
            </span>
            <span className="text-h4 tabular-nums" data-testid={`kpi-${k.key}-value`}>
              {kpiText(k.key, k.value)}
            </span>
            <span className={`text-caption tabular-nums ${deltaTone(k)}`}>
              {k.deltaPercent === null
                ? t('growth.noCompare')
                : t('growth.vsPrevious', {
                    delta: `${k.deltaPercent > 0 ? '+' : ''}${k.deltaPercent}%`,
                  })}
            </span>
          </li>
        ))}
      </ul>

      <section aria-labelledby="g-summary" className={card}>
        <h2 id="g-summary" className="text-h5">
          {t('growth.summary.title')}
        </h2>
        {summary ? (
          <>
            <p className="text-body-sm" data-testid="daily-summary">
              {summary.text}
            </p>
            <p className="text-caption text-text-muted">
              {summary.day === todayDay
                ? t('growth.summary.today')
                : t('growth.summary.from', { day: day(summary.day) })}{' '}
              · {t('growth.summary.byAi')}
            </p>
          </>
        ) : (
          <p className="text-body-sm text-text-muted" data-testid="daily-summary-empty">
            {t('growth.summary.none')}
          </p>
        )}
        <SummaryButton />
      </section>

      <section aria-labelledby="g-chart" className={card}>
        <h2 id="g-chart" className="text-h5">
          {t('growth.chartTitle')}
        </h2>
        <ClicksChart
          points={overview.daily}
          notes={annotations.map((a) => ({
            date: a.date,
            label: t(`growth.note.${a.kind}`, { name: a.label }),
          }))}
          label={t('growth.chartTitle')}
          pointLabel={(p) => t('growth.chartPoint', { date: day(p.date), clicks: p.clicks })}
        />
        {annotations.length ? (
          <ul
            className="flex flex-col gap-1 text-caption text-text-muted"
            data-testid="chart-notes"
          >
            {annotations.map((a, i) => (
              <li key={i}>
                {day(a.date)} · {t(`growth.note.${a.kind}`, { name: a.label })}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="g-channels" className={card}>
          <h2 id="g-channels" className="text-h5">
            {t('growth.channelsTitle')}
          </h2>
          {channelEntries.length ? (
            <table className="w-full text-left text-body-sm" data-testid="channel-revenue">
              <thead className="text-caption text-text-muted uppercase">
                <tr>
                  <th scope="col" className="py-1.5">
                    {t('growth.col.channel')}
                  </th>
                  <th scope="col" className="py-1.5">
                    {t('growth.col.orders')}
                  </th>
                  <th scope="col" className="py-1.5">
                    {t('growth.col.revenue')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {channelEntries.map(([ch, v]) => (
                  <tr
                    key={ch}
                    className="border-t border-border-subtle"
                    data-testid={`channel-${ch}`}
                  >
                    <th scope="row" className="py-2 font-normal">
                      {t(`growth.channel.${ch}`)}
                    </th>
                    <td className="py-2 tabular-nums">{num(v!.orders)}</td>
                    <td className="py-2 tabular-nums">{formatMoney(v!.revenueBani, me.locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-body-sm text-text-muted">{t('growth.noOrders')}</p>
          )}
        </section>

        <section aria-labelledby="g-cwv" className={card}>
          <h2 id="g-cwv" className="text-h5">
            {t('growth.cwvTitle')}
          </h2>
          {Object.keys(cwv).length ? (
            <ul className="flex flex-col gap-2 text-body-sm" data-testid="overview-cwv">
              {(['LCP', 'INP', 'CLS'] as const).map((m) => {
                const v = cwv[m];
                if (v === undefined) return null;
                const rating = rateMetric(m, v);
                return (
                  <li key={m} className="flex items-baseline justify-between gap-3">
                    <span>{m}</span>
                    <span
                      className={`tabular-nums ${rating === 'good' ? 'text-accent-pine' : 'text-accent-clay-text'}`}
                    >
                      {m === 'CLS' ? dec(v, 2) : `${num(Math.round(v))} ms`}
                      <span className="sr-only"> ({t(`seo.speed.rating.${rating}`)})</span>
                    </span>
                  </li>
                );
              })}
              <li className="text-caption text-text-muted">{t('growth.cwvHint')}</li>
            </ul>
          ) : (
            <p className="text-body-sm text-text-muted">{t('growth.cwvEmpty')}</p>
          )}
          <Link href="/admin/seo/speed" className="text-body-sm underline">
            {t('growth.cwvMore')}
          </Link>
        </section>
      </div>

      <section aria-labelledby="g-queries" className="flex flex-col gap-2">
        <h2 id="g-queries" className="text-h5">
          {t('growth.topQueries')}
        </h2>
        {queries.length ? (
          topTable(queries, 'query')
        ) : (
          <p className="text-body-sm text-text-muted">{t('growth.noSearch')}</p>
        )}
      </section>
      <section aria-labelledby="g-pages" className="flex flex-col gap-2">
        <h2 id="g-pages" className="text-h5">
          {t('growth.topPages')}
        </h2>
        {pages.length ? (
          topTable(pages, 'page')
        ) : (
          <p className="text-body-sm text-text-muted">{t('growth.noSearch')}</p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="g-todos" className={card}>
          <h2 id="g-todos" className="text-h5">
            {t('growth.todosTitle')}
          </h2>
          {todos.newOrders > 0 ? (
            <Link href="/admin/orders" className="text-body-sm underline" data-testid="todo-orders">
              {t('growth.todo.newOrders', { count: todos.newOrders })}
            </Link>
          ) : null}
          {todos.pendingRecommendations > 0 ? (
            <Link
              href="/admin/growth/recommendations"
              className="text-body-sm underline"
              data-testid="todo-recommendations"
            >
              {t('growth.todo.recommendations', { count: todos.pendingRecommendations })}
            </Link>
          ) : null}
          {todos.autoApplied > 0 ? (
            <Link
              href="/admin/growth/recommendations?view=results"
              className="text-body-sm underline"
              data-testid="todo-auto-applied"
            >
              {t('growth.todo.autoApplied', { count: todos.autoApplied })}
            </Link>
          ) : null}
          {todos.newOrders + todos.pendingRecommendations + todos.autoApplied === 0 ? (
            <p className="text-body-sm text-text-muted">{t('growth.todosNone')}</p>
          ) : null}
          <Link
            href="/admin/growth/digest"
            className="text-body-sm underline"
            data-testid="digest-link"
          >
            {t('growth.digestLink')}
          </Link>
        </section>
        <section aria-labelledby="g-export" className={card}>
          <h2 id="g-export" className="text-h5">
            {t('growth.exportTitle')}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {(['daily', 'query', 'page'] as const).map((kind) => (
              <li key={kind}>
                <a
                  href={`${exportBase}&kind=${kind}`}
                  className="inline-flex h-10 items-center rounded-md border border-border-control px-4 text-body-sm font-medium"
                  data-testid={`export-${kind}`}
                >
                  {t(`growth.export.${kind}`)}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
