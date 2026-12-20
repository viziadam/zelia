import Link from 'next/link';
import { RUM_METRICS, rateMetric, type Rating, type RumMetric } from '@/domain/rum';
import { compareSources } from '@/domain/growth/speed';
import type { SpeedCompareData } from '@/server/growth/speed-view';
import type { RumSummary } from '@/server/rum';

type T = (key: string, values?: Record<string, string | number>) => string;

const RATING_STYLE: Record<Rating, string> = {
  good: 'text-success',
  'needs-improvement': 'text-warning',
  poor: 'text-error',
};
/** The three Core Web Vitals lead the table; FCP and TTFB help to tell where time is lost. */
const SHOWN: readonly RumMetric[] = RUM_METRICS;
/** The Chrome UX Report gives the three Core Web Vitals; the other metrics have nothing to compare with. */
const COMPARED: readonly RumMetric[] = ['LCP', 'INP', 'CLS'];
export const SPEED_RANGES = [7, 28] as const;

function formatValue(metric: RumMetric, value: number): string {
  return metric === 'CLS' ? value.toFixed(2) : `${Math.round(value)} ms`;
}

export function SpeedTab({
  summary,
  compare,
  t,
}: {
  summary: RumSummary;
  compare: SpeedCompareData;
  t: T;
}) {
  const max = Math.max(4000, ...summary.trend.map((d) => d.p75 ?? 0));
  return (
    <div className="flex flex-col gap-6" data-testid="speed-tab">
      <p className="max-w-3xl text-body-sm text-text-muted">{t('seo.speed.intro')}</p>
      <nav aria-label={t('seo.speed.range')} className="flex flex-wrap items-center gap-2">
        <span className="text-body-sm text-text-muted">{t('seo.speed.range')}</span>
        {SPEED_RANGES.map((d) => (
          <Link
            key={d}
            href={`/admin/seo/speed?days=${d}`}
            aria-current={d === summary.days ? 'page' : undefined}
            className={
              'inline-flex h-8 items-center rounded-full border px-3 text-body-sm ' +
              (d === summary.days
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t('seo.speed.days', { days: d })}
          </Link>
        ))}
      </nav>

      {summary.cells.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="speed-empty">
          {t('seo.speed.empty')}
        </p>
      ) : (
        <>
          <section aria-labelledby="speed-p75" className="flex flex-col gap-2">
            <h2 id="speed-p75" className="text-h5">
              {t('seo.speed.p75Title')}
            </h2>
            <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
              <table
                className="w-full min-w-[44rem] text-left text-body-sm"
                data-testid="speed-table"
              >
                <thead className="bg-surface-sand text-caption text-text-muted uppercase">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      {t('seo.speed.col.page')}
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      {t('seo.speed.col.device')}
                    </th>
                    {SHOWN.map((m) => (
                      <th key={m} scope="col" className="px-4 py-2.5">
                        {m}
                      </th>
                    ))}
                    <th scope="col" className="px-4 py-2.5">
                      {t('seo.speed.col.samples')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.cells.map((c) => (
                    <tr
                      key={`${c.pageType}-${c.device}`}
                      className="border-t border-border-subtle"
                      data-testid={`speed-row-${c.pageType}-${c.device}`}
                    >
                      <th scope="row" className="px-4 py-2.5 font-normal">
                        {t(`seo.speed.page.${c.pageType}`)}
                      </th>
                      <td className="px-4 py-2.5">{t(`seo.speed.device.${c.device}`)}</td>
                      {SHOWN.map((m) => {
                        const cell = c.metrics[m];
                        if (cell.p75 === null)
                          return (
                            <td key={m} className="px-4 py-2.5 text-text-muted">
                              –
                            </td>
                          );
                        const rating = rateMetric(m, cell.p75);
                        return (
                          <td
                            key={m}
                            className={`px-4 py-2.5 tabular-nums ${RATING_STYLE[rating]}`}
                            data-rating={rating}
                          >
                            {formatValue(m, cell.p75)}
                            <span className="sr-only"> ({t(`seo.speed.rating.${rating}`)})</span>
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 tabular-nums text-text-muted">
                        {Math.max(...SHOWN.map((m) => c.metrics[m].samples))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-caption text-text-muted">{t('seo.speed.legend')}</p>
          </section>

          <section aria-labelledby="speed-trend" className="flex flex-col gap-2">
            <h2 id="speed-trend" className="text-h5">
              {t('seo.speed.trendTitle')}
            </h2>
            <ol
              className="flex h-32 items-end gap-1 rounded-lg border border-border-subtle bg-surface p-3"
              data-testid="speed-trend"
            >
              {summary.trend.map((d) => (
                <li
                  key={d.day}
                  className="flex h-full min-w-0 flex-1 items-end"
                  title={`${d.day}: ${d.p75 === null ? '–' : formatValue('LCP', d.p75)} (${d.samples})`}
                >
                  <span
                    className={
                      'block w-full rounded-t ' +
                      (d.p75 === null ? 'bg-border-subtle' : 'bg-primary')
                    }
                    style={{
                      height: d.p75 === null ? '2px' : `${Math.max(4, (d.p75 / max) * 100)}%`,
                    }}
                  />
                  <span className="sr-only">
                    {d.day}: {d.p75 === null ? '–' : formatValue('LCP', d.p75)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
      <section
        aria-labelledby="speed-compare"
        className="flex flex-col gap-2"
        data-testid="speed-compare"
      >
        <h2 id="speed-compare" className="text-h5">
          {t('seo.speed.compareTitle')}
        </h2>
        <p className="max-w-3xl text-caption text-text-muted">{t('seo.speed.compareHint')}</p>
        {compare.cruxDay ? (
          <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
            <table className="w-full min-w-[40rem] text-left text-body-sm">
              <thead className="bg-surface-sand text-caption text-text-muted uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    {t('seo.speed.col.metric')}
                  </th>
                  {(['mobile', 'desktop'] as const).flatMap((d) => [
                    <th key={`${d}-own`} scope="col" className="px-4 py-2.5">
                      {t('seo.speed.own')} · {t(`seo.speed.device.${d}`)}
                    </th>,
                    <th key={`${d}-crux`} scope="col" className="px-4 py-2.5">
                      CrUX · {t(`seo.speed.device.${d}`)}
                    </th>,
                    <th key={`${d}-delta`} scope="col" className="px-4 py-2.5">
                      Δ
                    </th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {COMPARED.map((m) => {
                  const cells = (['mobile', 'desktop'] as const).map((d) => {
                    const own = Object.fromEntries(
                      RUM_METRICS.map((k) => [k, summary.overall[d][k].p75]),
                    );
                    return compareSources(
                      own,
                      compare.crux[d === 'mobile' ? 'phone' : 'desktop'],
                    ).find((c) => c.metric === m)!;
                  });
                  return (
                    <tr
                      key={m}
                      className="border-t border-border-subtle"
                      data-testid={`compare-row-${m}`}
                    >
                      <th scope="row" className="px-4 py-2.5 font-normal">
                        {m}
                      </th>
                      {cells.flatMap((c, i) => [
                        <td
                          key={`${i}-own`}
                          className={`px-4 py-2.5 tabular-nums ${c.rumRating ? RATING_STYLE[c.rumRating] : 'text-text-muted'}`}
                        >
                          {c.rum === null ? '–' : formatValue(m, c.rum)}
                        </td>,
                        <td
                          key={`${i}-crux`}
                          className={`px-4 py-2.5 tabular-nums ${c.cruxRating ? RATING_STYLE[c.cruxRating] : 'text-text-muted'}`}
                        >
                          {c.crux === null ? '–' : formatValue(m, c.crux)}
                        </td>,
                        <td key={`${i}-delta`} className="px-4 py-2.5 tabular-nums text-text-muted">
                          {c.deltaPercent === null
                            ? '–'
                            : `${c.deltaPercent > 0 ? '+' : ''}${c.deltaPercent}%`}
                        </td>,
                      ])}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-body-sm text-text-muted" data-testid="crux-empty">
            {t('seo.speed.cruxEmpty')}
          </p>
        )}
        {compare.cruxDay ? (
          <p className="text-caption text-text-muted">
            {t('seo.speed.cruxDay', { day: compare.cruxDay })}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="speed-psi" className="flex flex-col gap-2" data-testid="speed-psi">
        <h2 id="speed-psi" className="text-h5">
          {t('seo.speed.psiTitle')}
        </h2>
        {compare.psi.length ? (
          <>
            <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
              <table className="w-full min-w-[40rem] text-left text-body-sm">
                <thead className="bg-surface-sand text-caption text-text-muted uppercase">
                  <tr>
                    {['page', 'device', 'perf', 'LCP', 'TBT', 'CLS'].map((c) => (
                      <th key={c} scope="col" className="px-4 py-2.5">
                        {['LCP', 'TBT', 'CLS'].includes(c) ? c : t(`seo.speed.psiCol.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {compare.psi.map((r) => (
                    <tr key={`${r.page}-${r.strategy}`} className="border-t border-border-subtle">
                      <td className="px-4 py-2.5 font-mono text-caption">{r.page}</td>
                      <td className="px-4 py-2.5">{t(`seo.speed.device.${r.strategy}`)}</td>
                      <td className="px-4 py-2.5 tabular-nums">{r.perf ?? '–'}</td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {r.lcp === null ? '–' : `${r.lcp} ms`}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {r.tbt === null ? '–' : `${r.tbt} ms`}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {r.cls === null ? '–' : (r.cls / 1000).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-caption text-text-muted">
              {t('seo.speed.psiDay', { day: compare.psiDay ?? '–' })}
            </p>
          </>
        ) : (
          <p className="text-body-sm text-text-muted" data-testid="psi-empty">
            {t('seo.speed.psiEmpty')}
          </p>
        )}
      </section>
    </div>
  );
}
