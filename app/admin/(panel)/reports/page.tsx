import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { CodTable } from '@/components/admin/reports/cod-table';
import { ReportTable } from '@/components/admin/reports/report-table';
import { Button } from '@/components/ui';
import { codStatusFilter } from '@/domain/cod-reconciliation';
import { formatMoney } from '@/domain/money';
import { currentMonth, formatKg } from '@/domain/reports';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { getCodReport } from '@/server/admin/cod';
import { readReportParams } from '@/server/admin/report-params';
import {
  getCouponReport,
  getEprReport,
  getLoyaltyReport,
  getMarginReport,
  getSalesReport,
  getTaxMonthlyReport,
} from '@/server/admin/reports';
import { requireAdmin } from '@/server/admin-guard';
import { percentText, wholeAmount } from '@/components/admin/dashboard/format';

const TABS = ['sales', 'margin', 'epr', 'loyalty', 'coupons', 'cod', 'tax'] as const;
type Tab = (typeof TABS)[number];
const PERIODIC: readonly Tab[] = ['sales', 'margin', 'epr', 'coupons', 'cod'];

type SearchParams = Record<string, string | string[] | undefined>;

const controls = 'h-11 rounded-md border border-border-control bg-surface px-3 text-body-sm';
const label = 'flex flex-col gap-1.5 text-body-sm font-medium';
const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';
const download =
  'inline-flex h-10 items-center rounded-md border border-border-control px-4 text-body-sm font-medium';

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'reports' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const tabParam = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;
  const tab: Tab = (TABS as readonly string[]).includes(tabParam ?? '')
    ? (tabParam as Tab)
    : 'sales';
  const params = readReportParams(sp);
  const status = codStatusFilter(Array.isArray(sp.status) ? sp.status[0] : sp.status);
  const money = (bani: number) => formatMoney(bani, me.locale);
  const dataLocale = me.locale === 'en' ? 'en' : 'hu';
  const query =
    params.from && params.to ? `from=${params.from}&to=${params.to}` : `month=${params.month}`;
  const csv = (report: string, text: string) => (
    <a href={`/api/admin/reports/${report}?${query}`} className={download}>
      {text}
    </a>
  );
  const num = (n: number) => new Intl.NumberFormat(me.locale).format(n);
  const thisYear = Number(currentMonth(new Date(), SHOP_TIME_ZONE).slice(0, 4));
  const yearInput = Number(Array.isArray(sp.year) ? sp.year[0] : sp.year);
  const year =
    Number.isInteger(yearInput) && yearInput >= 2000 && yearInput <= 2100 ? yearInput : thisYear;

  const periodic = PERIODIC.includes(tab);
  const empty = (
    <p className="rounded-lg border border-border-subtle bg-surface p-6 text-text-muted">
      {t('reports.empty')}
    </p>
  );

  let body: React.ReactNode = null;
  if (periodic && !params.range) {
    body = (
      <p
        role="alert"
        className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text"
      >
        {t('reports.invalid')}
      </p>
    );
  } else if (tab === 'sales' && params.range) {
    const r = await getSalesReport(params.range, dataLocale, t('reports.sales.uncategorised'));
    body =
      r.byProduct.length === 0 ? (
        empty
      ) : (
        <>
          <p className="text-body-sm text-text-muted">{t('reports.sales.hint')}</p>
          <p className="text-body-sm font-medium" data-testid="sales-totals">
            {t('reports.sales.totals', {
              orders: r.totals.orders,
              units: r.totals.units,
              net: money(r.totals.netBani),
            })}
          </p>
          <section className={card} aria-label={t('reports.sales.byProduct')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-h5">{t('reports.sales.byProduct')}</h2>
              {csv('sales', t('reports.download'))}
            </div>
            <ReportTable
              testId="sales-products"
              columns={[
                { label: t('reports.sales.col.product') },
                { label: t('reports.sales.col.sku') },
                { label: t('reports.sales.col.units'), align: 'right' },
                { label: t('reports.sales.col.orders'), align: 'right' },
                { label: t('reports.sales.col.net'), align: 'right' },
              ]}
              rows={r.byProduct.map((x) => [
                x.label,
                x.sku ?? '',
                num(x.units),
                num(x.orders),
                money(x.netBani),
              ])}
            />
          </section>
          <section className={card} aria-label={t('reports.sales.byCategory')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-h5">{t('reports.sales.byCategory')}</h2>
              {csv('sales-categories', t('reports.download'))}
            </div>
            <p className="text-caption text-text-muted">{t('reports.sales.categoryNote')}</p>
            <ReportTable
              testId="sales-categories"
              columns={[
                { label: t('reports.sales.col.category') },
                { label: t('reports.sales.col.units'), align: 'right' },
                { label: t('reports.sales.col.orders'), align: 'right' },
                { label: t('reports.sales.col.net'), align: 'right' },
              ]}
              rows={r.byCategory.map((x) => [
                x.label,
                num(x.units),
                num(x.orders),
                money(x.netBani),
              ])}
            />
          </section>
        </>
      );
  } else if (tab === 'margin' && params.range) {
    const r = await getMarginReport(params.range, dataLocale);
    const pct = (v: number | null) =>
      v === null ? '–' : percentText(Math.round(v * 10), me.locale);
    body =
      r.rows.length === 0 ? (
        empty
      ) : (
        <section className={card} aria-label={t('reports.tabs.margin')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-3xl text-body-sm text-text-muted">
              {t('reports.margin.hint', { rate: (r.rateMicro / 1_000_000).toFixed(4) })}
            </p>
            {csv('margin', t('reports.download'))}
          </div>
          <ReportTable
            testId="margin-table"
            columns={[
              { label: t('reports.margin.col.product') },
              { label: t('reports.margin.col.sku') },
              { label: t('reports.margin.col.units'), align: 'right' },
              { label: t('reports.margin.col.net'), align: 'right' },
              { label: t('reports.margin.col.cost'), align: 'right' },
              { label: t('reports.margin.col.margin'), align: 'right' },
              { label: t('reports.margin.col.percent'), align: 'right' },
              { label: t('reports.margin.col.noCost'), align: 'right' },
            ]}
            rows={r.rows.map((x) => [
              x.label,
              x.sku,
              num(x.units),
              money(x.netBani),
              money(x.costBani),
              money(x.marginBani),
              pct(x.marginPercent),
              num(x.unitsWithoutCost),
            ])}
            footer={[
              t('reports.total'),
              '',
              num(r.total.units),
              money(r.total.netBani),
              money(r.total.costBani),
              money(r.total.marginBani),
              pct(r.total.marginPercent),
              num(r.total.unitsWithoutCost),
            ]}
          />
        </section>
      );
  } else if (tab === 'epr' && params.range) {
    const r = await getEprReport(params.range);
    body = (
      <>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('reports.epr.hint')}</p>
        {r.unitsWithoutData > 0 ? (
          <p
            role="alert"
            className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text"
            data-testid="epr-nodata"
          >
            {t('reports.epr.noData', { count: r.unitsWithoutData })}
          </p>
        ) : null}
        {r.units === 0 ? (
          empty
        ) : (
          <>
            <section className={card} aria-label={t('reports.epr.byMaterial')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-h5">{t('reports.epr.byMaterial')}</h2>
                <span className="text-caption text-text-muted">
                  {t('reports.epr.units', { units: r.units })}
                </span>
                {csv('epr', t('reports.download'))}
              </div>
              <ReportTable
                testId="epr-materials"
                columns={[
                  { label: t('reports.epr.col.material') },
                  { label: t('reports.epr.col.grams'), align: 'right' },
                  { label: t('reports.epr.col.kg'), align: 'right' },
                ]}
                rows={r.byMaterial.map((x) => [x.material, num(x.grams), formatKg(x.grams)])}
                footer={[t('reports.total'), num(r.totalGrams), formatKg(r.totalGrams)]}
              />
            </section>
            <section className={card} aria-label={t('reports.epr.detail')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-h5">{t('reports.epr.detail')}</h2>
                {csv('epr-detail', t('reports.downloadDetail'))}
              </div>
              <ReportTable
                testId="epr-detail"
                columns={[
                  { label: t('reports.epr.col.sku') },
                  { label: t('reports.epr.col.product') },
                  { label: t('reports.epr.col.material') },
                  { label: t('reports.epr.col.units'), align: 'right' },
                  { label: t('reports.epr.col.grams'), align: 'right' },
                ]}
                rows={r.detail.map((x) => [x.sku, x.name, x.material, num(x.units), num(x.grams)])}
              />
            </section>
          </>
        )}
      </>
    );
  } else if (tab === 'loyalty') {
    const r = await getLoyaltyReport();
    const stat = (k: string, v: string) => (
      <div key={k} className={card}>
        <h2 className="text-body-sm font-medium text-text-muted">{t(`reports.loyalty.${k}`)}</h2>
        <p className="text-h4" data-testid={`loyalty-${k}`}>
          {v}
        </p>
      </div>
    );
    body = (
      <>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('reports.loyalty.hint')}</p>
        {!r.enabled ? (
          <p className="text-body-sm text-text-muted">{t('reports.loyalty.disabled')}</p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {stat('accounts', num(r.accounts))}
          {stat('withBalance', num(r.accountsWithBalance))}
          {stat('pointValue', money(r.pointValueBani))}
          {stat('available', num(r.availablePoints))}
          {stat('availableValue', money(r.availableBani))}
          {stat('pending', num(r.pendingPoints))}
          {stat('pendingValue', money(r.pendingBani))}
          {stat('expired', num(r.expiredUnrecordedPoints))}
        </div>
      </>
    );
  } else if (tab === 'coupons' && params.range) {
    const r = await getCouponReport(params.range);
    body =
      r.length === 0 ? (
        empty
      ) : (
        <section className={card} aria-label={t('reports.tabs.coupons')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-text-muted">{t('reports.coupons.hint')}</p>
            {csv('coupons', t('reports.download'))}
          </div>
          <ReportTable
            testId="coupons-table"
            columns={[
              { label: t('reports.coupons.col.code') },
              { label: t('reports.coupons.col.uses'), align: 'right' },
              { label: t('reports.coupons.col.discount'), align: 'right' },
              { label: t('reports.coupons.col.orderTotal'), align: 'right' },
            ]}
            rows={r.map((x) => [
              x.code,
              num(x.uses),
              money(x.discountBani),
              money(x.orderTotalBani),
            ])}
            footer={[
              t('reports.total'),
              num(r.reduce((s, x) => s + x.uses, 0)),
              money(r.reduce((s, x) => s + x.discountBani, 0)),
              money(r.reduce((s, x) => s + x.orderTotalBani, 0)),
            ]}
          />
        </section>
      );
  } else if (tab === 'cod' && params.range) {
    const r = await getCodReport(params.range, status);
    const day = (d: Date | null) =>
      d
        ? new Intl.DateTimeFormat(me.locale, {
            dateStyle: 'medium',
            timeZone: SHOP_TIME_ZONE,
          }).format(d)
        : '';
    const s = r.summary;
    body =
      s.count === 0 ? (
        empty
      ) : (
        <section className={card} aria-label={t('reports.tabs.cod')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-text-muted">{t('reports.cod.hint')}</p>
            {csv('cod', t('reports.download'))}
          </div>
          <dl
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            data-testid="cod-summary"
            aria-label={t('reports.cod.summary')}
          >
            {(
              [
                ['total', s.count, s.totalBani],
                ['received', s.receivedCount, s.receivedBani],
                ['outstanding', s.outstandingCount, s.outstandingBani],
              ] as const
            ).map(([k, count, bani]) => (
              <div key={k} className="rounded-md bg-surface-sand p-3">
                <dt className="text-caption text-text-muted">{t(`reports.cod.sum.${k}`)}</dt>
                <dd className="text-h5 tabular-nums" data-testid={`cod-sum-${k}`}>
                  {money(bani)}
                </dd>
                <dd className="text-caption text-text-muted">
                  {t('reports.cod.orders', { count })}
                </dd>
              </div>
            ))}
          </dl>
          {r.rows.length === 0 ? (
            empty
          ) : (
            <CodTable
              rows={r.rows.map((x) => ({
                id: x.id,
                number: x.number,
                deliveredOn: day(x.deliveredAt),
                name: x.name,
                tracking: x.trackingNumber ?? '',
                amount: money(x.totalBani),
                received: x.settlement === 'RECEIVED',
                receivedOn: day(x.receivedAt),
              }))}
              footer={[
                money(r.rows.reduce((sum, x) => sum + x.totalBani, 0)),
                t('reports.cod.orders', { count: r.rows.length }),
                '',
              ]}
            />
          )}
        </section>
      );
  } else if (tab === 'tax') {
    const r = await getTaxMonthlyReport(year);
    const keys = ['euDistance', 'roSme', 'euSme', 'hufFlat'] as const;
    body = (
      <>
        <p className="max-w-3xl text-body-sm text-text-muted">
          {t('reports.tax.hint', { date: r.rateDate ?? '–' })}
        </p>
        {r.rateDate === null ? (
          <p role="alert" className="text-body-sm text-accent-clay-text">
            {t('reports.tax.noRate')}
          </p>
        ) : null}
        <ReportTable
          testId="tax-months"
          columns={[
            { label: t('reports.tax.col.month') },
            { label: t('reports.tax.col.turnover'), align: 'right' },
            { label: t('reports.tax.col.cumulative'), align: 'right' },
            ...keys.map((k) => ({ label: t(`reports.tax.col.${k}`), align: 'right' as const })),
          ]}
          rows={r.rows.map((m) => [
            m.month,
            money(m.turnoverBani),
            money(m.cumulativeBani),
            ...keys.map((k) => {
              const i = m.items.find((x) => x.key === k)!;
              return i.percentTenths === null
                ? '–'
                : `${percentText(i.percentTenths, me.locale)} (${wholeAmount(i.amount!, i.currency, me.locale)})`;
            }),
          ])}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-h3">{t('reports.title')}</h1>
        <p className="text-body-sm text-text-muted">{t('reports.intro')}</p>
      </header>
      <nav aria-label={t('reports.title')} className="flex flex-wrap gap-2">
        {TABS.map((k) => (
          <Link
            key={k}
            href={`/admin/reports?tab=${k}&${query}`}
            aria-current={k === tab ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center rounded-full border px-3.5 text-body-sm ' +
              (k === tab
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t(`reports.tabs.${k}`)}
          </Link>
        ))}
      </nav>

      {periodic ? (
        <form
          method="get"
          role="search"
          aria-label={t('reports.filter.title')}
          className="flex flex-wrap items-end gap-3"
        >
          <input type="hidden" name="tab" value={tab} />
          <label className={label}>
            {t('reports.filter.month')}
            <input type="month" name="month" defaultValue={params.month} className={controls} />
          </label>
          <label className={label}>
            {t('reports.filter.from')}
            <input type="date" name="from" defaultValue={params.from} className={controls} />
          </label>
          <label className={label}>
            {t('reports.filter.to')}
            <input type="date" name="to" defaultValue={params.to} className={controls} />
          </label>
          {tab === 'cod' ? (
            <label className={label}>
              {t('reports.cod.filter')}
              <select name="status" defaultValue={status} className={controls}>
                <option value="all">{t('reports.cod.filterAll')}</option>
                <option value="outstanding">{t('reports.cod.filterOutstanding')}</option>
                <option value="received">{t('reports.cod.filterReceived')}</option>
              </select>
            </label>
          ) : null}
          <Button type="submit">{t('reports.filter.apply')}</Button>
          <p className="basis-full text-caption text-text-muted">{t('reports.filter.hint')}</p>
        </form>
      ) : null}
      {tab === 'tax' ? (
        <form
          method="get"
          role="search"
          aria-label={t('reports.filter.title')}
          className="flex flex-wrap items-end gap-3"
        >
          <input type="hidden" name="tab" value="tax" />
          <label className={label}>
            {t('reports.filter.year')}
            <input
              type="number"
              name="year"
              defaultValue={year}
              min={2000}
              max={2100}
              className={controls}
            />
          </label>
          <Button type="submit">{t('reports.filter.apply')}</Button>
        </form>
      ) : null}

      {body}
    </div>
  );
}
