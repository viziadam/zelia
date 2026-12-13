import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { formatMoney, type Locale } from '@/domain/money';
import { isLocale, LOCALES } from '@/i18n/routing';
import { requireCustomer } from '@/server/account/guard';
import { loadLedger } from '@/server/loyalty';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.loyalty' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

const KNOWN_REASONS = ['registration_bonus', 'order_cancelled', 'expired'] as const;

export default async function LoyaltyPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale);
  const t = await getTranslations('account.loyalty');
  const { config, state, rows } = await loadLedger(customer.id);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const fmt = new Intl.NumberFormat(locale);
  const money = (points: number) => formatMoney(points * config.pointValueBani, locale as Locale);

  const describe = (r: (typeof rows)[number]) => {
    const order = r.orderNumber ? ` #${r.orderNumber}` : '';
    if (r.reason && (KNOWN_REASONS as readonly string[]).includes(r.reason))
      return `${t(`reason.${r.reason}`)}${order}`;
    if (r.type === 'ADJUST' && r.reason) return `${t('type.ADJUST')}: ${r.reason}`;
    return `${t(`type.${r.type}`)}${order}`;
  };

  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/points' }])) as never
        }
      />
      <h1 className="mb-2">{t('title')}</h1>
      {!config.enabled ? <p className="text-text-muted">{t('disabled')}</p> : null}
      <p className="mb-6 text-text-muted">
        {t('intro', {
          percent: config.earnBps / 100,
          value: formatMoney(config.pointValueBani, locale as Locale),
          days: config.holdDays,
        })}
      </p>
      <dl className="mb-8 grid gap-3 sm:grid-cols-2" data-testid="loyalty-balance">
        <div className="rounded-lg border border-border-subtle bg-surface p-4">
          <dt className="text-body-sm text-text-muted">{t('available')}</dt>
          <dd className="text-h3 tabular-nums" data-testid="loyalty-available">
            {fmt.format(state.available)}
          </dd>
          <dd className="text-body-sm text-text-muted">{money(state.available)}</dd>
        </div>
        <div className="rounded-lg border border-border-subtle bg-surface p-4">
          <dt className="text-body-sm text-text-muted">{t('pending')}</dt>
          <dd className="text-h3 tabular-nums" data-testid="loyalty-pending">
            {fmt.format(state.pending)}
          </dd>
          <dd className="text-body-sm text-text-muted">
            {t('pendingHint', { days: config.holdDays })}
          </dd>
        </div>
      </dl>
      <h2 className="mb-4 text-h3">{t('history')}</h2>
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <ul
          className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface"
          data-testid="loyalty-history"
        >
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 p-3 text-body-sm">
              <div>
                <p className="font-medium">{describe(r)}</p>
                <p className="text-caption text-text-muted">
                  {date.format(r.createdAt)}
                  {r.type === 'EARN_PENDING' && r.availableAt
                    ? ` · ${t('availableOn', { date: date.format(r.availableAt) })}`
                    : ''}
                  {r.expiresAt && r.points > 0
                    ? ` · ${t('expiresOn', { date: date.format(r.expiresAt) })}`
                    : ''}
                </p>
              </div>
              <span
                className={`tabular-nums font-semibold ${r.points < 0 ? 'text-accent-clay' : 'text-accent-pine'}`}
              >
                {r.points > 0 ? '+' : ''}
                {fmt.format(r.points)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
