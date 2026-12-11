import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { RevenueChart } from '@/components/admin/dashboard/revenue-chart';
import { TaxMonitor } from '@/components/admin/dashboard/tax-monitor';
import { canAccess } from '@/domain/admin-permissions';
import { PERIOD_KEYS } from '@/domain/dashboard';
import { formatMoney } from '@/domain/money';
import { getDashboard, type Todos } from '@/server/admin/dashboard';
import { requireAdmin } from '@/server/admin-guard';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';

const TODOS: {
  key: keyof Todos;
  href: string;
  area: 'orders' | 'products' | 'reviews' | 'integrations';
  alert?: boolean;
}[] = [
  { key: 'newOrders', href: '/admin/orders', area: 'orders' },
  { key: 'waitingForward', href: '/admin/orders?status=CONFIRMED', area: 'orders' },
  { key: 'failedForwards', href: '/admin/orders?status=CONFIRMED', area: 'orders', alert: true },
  { key: 'failedSyncs', href: '/admin/integrations', area: 'integrations', alert: true },
  { key: 'lowStock', href: '/admin/products?stock=low', area: 'products' },
  { key: 'pendingReviews', href: '/admin/reviews', area: 'reviews' },
];

export default async function DashboardPage() {
  const me = await requireAdmin({ area: 'dashboard' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const data = await getDashboard();
  const money = (bani: number) => formatMoney(bani, me.locale);
  const day = (iso: string) =>
    new Intl.DateTimeFormat(me.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${iso}T12:00:00Z`),
    );
  const open = TODOS.filter((x) => data.todos[x.key] > 0);
  const first = data.series[0]!;
  const last = data.series[data.series.length - 1]!;
  const showTax = canAccess(me.role, 'settings');
  const noRate = data.monitor.rateDate === null;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-h3">{t('dashboard.title')}</h1>
        <p className="text-body-sm text-text-muted">
          {t('dashboard.welcome', { name: me.name })}{' '}
          {t('dashboard.role', { role: t(`common.role.${me.role}`) })}
        </p>
      </header>

      <section
        aria-label={t('dashboard.kpi.revenue')}
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        data-testid="kpis"
      >
        {PERIOD_KEYS.map((k) => {
          const v = data.kpis[k];
          return (
            <div key={k} className={card} data-testid={`kpi-${k}`}>
              <h2 className="text-body-sm font-medium text-text-muted">
                {t(`dashboard.period.${k}`)}
              </h2>
              <p className="text-h4" data-testid={`kpi-${k}-revenue`}>
                {money(v.revenueBani)}
              </p>
              <p className="text-caption text-text-muted">
                <span data-testid={`kpi-${k}-orders`}>
                  {t('dashboard.kpi.orders', { count: v.orders })}
                </span>
                {' · '}
                {t('dashboard.kpi.average', { amount: money(v.averageBani) })}
              </p>
            </div>
          );
        })}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className={`${card} lg:col-span-2`} aria-label={t('dashboard.chart.title')}>
          <h2 className="text-h5">{t('dashboard.chart.title')}</h2>
          {data.series.every((p) => p.orders === 0) ? (
            <p className="text-body-sm text-text-muted">{t('dashboard.chart.empty')}</p>
          ) : null}
          <RevenueChart
            points={data.series}
            label={t('dashboard.chart.label', { from: day(first.day), to: day(last.day) })}
            barLabel={(p) =>
              t('dashboard.chart.bar', {
                day: day(p.day),
                amount: money(p.revenueBani),
                count: p.orders,
              })
            }
          />
          <div className="flex justify-between text-caption text-text-muted">
            <span>{day(first.day)}</span>
            <span>{day(last.day)}</span>
          </div>
        </section>

        <section className={card} aria-label={t('dashboard.todos.title')} data-testid="todos">
          <h2 className="text-h5">{t('dashboard.todos.title')}</h2>
          {open.length === 0 ? (
            <p className="text-body-sm text-text-muted">{t('dashboard.todos.allDone')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {open.map((x) => {
                const text = (
                  <>
                    <strong className="text-body">{data.todos[x.key]}</strong>{' '}
                    {t(`dashboard.todos.${x.key}`)}
                  </>
                );
                return (
                  <li
                    key={x.key}
                    data-testid={`todo-${x.key}`}
                    className={
                      'rounded-md px-3 py-2 text-body-sm ' +
                      (x.alert ? 'bg-accent-clay-soft text-accent-clay-text' : 'bg-surface-sand')
                    }
                  >
                    {canAccess(me.role, x.area) ? (
                      <Link href={x.href} className="underline underline-offset-2">
                        {text}
                      </Link>
                    ) : (
                      text
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {showTax ? (
        <section className={card} aria-label={t('dashboard.tax.title')} data-testid="tax-card">
          <h2 className="text-h5">{t('dashboard.tax.title')}</h2>
          <p className="text-body-sm text-text-muted">
            {t('dashboard.tax.hint', {
              year: data.monitor.year,
              source: data.monitor.rateSource
                ? t(
                    `dashboard.tax.sources.${data.monitor.rateSource === 'manual' ? 'manual' : 'bnr'}`,
                  )
                : '–',
              date: data.monitor.rateDate ?? '–',
            })}
          </p>
          {noRate ? (
            <p
              role="alert"
              className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text"
            >
              {t('dashboard.tax.noRate')}
            </p>
          ) : null}
          <TaxMonitor
            items={data.monitor.items}
            locale={me.locale}
            labels={{
              item: (k) => t(`dashboard.tax.items.${k}`),
              level: (l) => t(`dashboard.tax.level.${l}`),
              of: (amount, limit) => t('dashboard.tax.of', { amount, limit }),
            }}
          />
          <p className="text-caption text-text-muted">{t('dashboard.tax.scope')}</p>
          <Link href="/admin/settings/vat" className="text-body-sm underline underline-offset-2">
            {t('dashboard.tax.limitsLink')}
          </Link>
        </section>
      ) : null}
    </div>
  );
}
