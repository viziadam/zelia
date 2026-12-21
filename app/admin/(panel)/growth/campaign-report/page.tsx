import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ReviewButton } from '@/components/admin/growth/campaign-report-forms';
import { monthRange } from '@/domain/growth/campaign-report';
import { formatMoney } from '@/domain/money';
import { requireAdmin } from '@/server/admin-guard';
import { liveReportDeps, loadReport, prismaReviewStore } from '@/server/growth/campaign-report';
import { bucharestDay } from '@/server/growth/gsc-run';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const th = 'px-2 py-1 text-left text-caption font-medium text-text-muted';
const td = 'px-2 py-1 text-body-sm';
const num = `${td} text-right tabular-nums`;

function recentMonths(now: Date): string[] {
  const [y, m] = bucharestDay(now).split('-').map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

export default async function CampaignReportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const months = recentMonths(new Date());
  const asked = (await searchParams).month ?? '';
  const month = monthRange(asked) ? asked : months[0]!;
  const [report, note] = await Promise.all([
    loadReport(month, liveReportDeps),
    prismaReviewStore.forMonth(month),
  ]);
  const money = (b: number) => formatMoney(b, me.locale === 'hu' ? 'hu' : 'en');
  const roas = (v: number | null) => (v === null ? '–' : `${v}%`);
  const fmt = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const empty = !report || (report.totals.orders === 0 && report.totals.costBani === 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h3">{t('report.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('report.intro')}</p>
      </div>

      <nav
        aria-label={t('report.month')}
        className="flex flex-wrap gap-2"
        data-testid="report-months"
      >
        {months.map((m) => (
          <Link
            key={m}
            href={`/admin/growth/campaign-report?month=${m}`}
            aria-current={m === month ? 'page' : undefined}
            className={`rounded-full border px-3 py-1 text-body-sm ${m === month ? 'border-text bg-text text-surface' : 'border-border-subtle'}`}
          >
            {m}
          </Link>
        ))}
      </nav>

      {empty || !report ? (
        <p className="text-body-sm text-text-muted" data-testid="report-empty">
          {t('report.empty')}
        </p>
      ) : (
        <>
          <section className="grid gap-3 md:grid-cols-4" data-testid="report-totals">
            {[
              [t('report.orders'), String(report.totals.orders)],
              [t('report.revenue'), money(report.totals.revenueBani)],
              [t('report.cost'), money(report.totals.costBani)],
              [t('report.roas'), roas(report.totals.roas)],
            ].map(([label, value]) => (
              <div key={label} className={card}>
                <span className="text-caption text-text-muted">{label}</span>
                <span className="text-h4">{value}</span>
              </div>
            ))}
          </section>

          <section className={card} data-testid="report-channels">
            <h2 className="text-h5">{t('report.channelsTitle')}</h2>
            <p className="text-caption text-text-muted">{t('report.channelsHint')}</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem]">
                <thead>
                  <tr>
                    <th className={th}>{t('report.channel')}</th>
                    <th className={`${th} text-right`}>{t('report.orders')}</th>
                    <th className={`${th} text-right`}>{t('report.revenue')}</th>
                    <th className={`${th} text-right`}>{t('report.cost')}</th>
                    <th className={`${th} text-right`}>{t('report.roas')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.channels.map((c) => (
                    <tr key={c.channel} data-testid="report-channel" data-channel={c.channel}>
                      <td className={td}>{t(`report.channels.${c.channel}`)}</td>
                      <td className={num}>{c.orders}</td>
                      <td className={num}>{money(c.revenueBani)}</td>
                      <td className={num}>{c.costBani ? money(c.costBani) : '–'}</td>
                      <td className={num}>{roas(c.roas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={card} data-testid="report-campaigns">
            <h2 className="text-h5">{t('report.campaignsTitle')}</h2>
            {report.campaigns.length === 0 ? (
              <p className="text-body-sm text-text-muted">{t('report.noCampaigns')}</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {report.campaigns.map((c) => (
                  <li
                    key={c.campaign.id}
                    className="flex flex-col gap-1 border-t border-border-subtle pt-3"
                    data-testid="report-campaign"
                    data-campaign={c.campaign.id}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <span className="font-medium">{c.campaign.name}</span>
                      <span className="text-body-sm" data-testid="report-campaign-revenue">
                        {t('report.revenue')}: {money(c.revenueBani)}
                      </span>
                      <span className="text-body-sm">
                        {t('report.cost')}: {c.costBani ? money(c.costBani) : '–'}
                      </span>
                      <span className="text-body-sm" data-testid="report-campaign-roas">
                        {t('report.roas')}: {roas(c.roas)}
                      </span>
                      {c.campaign.budgetBani ? (
                        <span className="text-caption text-text-muted">
                          {t('report.budget')}: {money(c.campaign.budgetBani)}
                        </span>
                      ) : null}
                    </div>
                    <ul className="flex flex-wrap gap-2 text-caption text-text-muted">
                      {c.channels.map((l) => (
                        <li
                          key={l.channel}
                          className="rounded-full border border-border-subtle px-2 py-0.5"
                        >
                          {t(`report.channels.${l.channel}`)}: {l.orders} · {money(l.revenueBani)}
                          {l.costBani ? ` · ${money(l.costBani)} · ${roas(l.roas)}` : ''}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
            {report.unassigned.orders > 0 || report.unassigned.costBani > 0 ? (
              <p className="text-caption text-text-muted" data-testid="report-unassigned">
                {t('report.unassigned', {
                  orders: report.unassigned.orders,
                  revenue: money(report.unassigned.revenueBani),
                  cost: money(report.unassigned.costBani),
                })}
              </p>
            ) : null}
            {report.untagged.orders > 0 ? (
              <p className="text-caption text-text-muted">
                {t('report.untagged', {
                  orders: report.untagged.orders,
                  revenue: money(report.untagged.revenueBani),
                })}
              </p>
            ) : null}
          </section>
        </>
      )}

      <section className={card} data-testid="report-review-card">
        <h2 className="text-h5">{t('report.reviewTitle')}</h2>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('report.reviewHint')}</p>
        {note ? (
          <blockquote className="border-l-2 border-border-subtle pl-3" data-testid="report-lesson">
            <p className="text-body-sm">{note.insight}</p>
            <p className="text-caption text-text-muted">{fmt.format(note.createdAt)}</p>
          </blockquote>
        ) : (
          <p className="text-body-sm text-text-muted">{t('report.noLesson')}</p>
        )}
        {!empty ? <ReviewButton month={month} /> : null}
      </section>
    </div>
  );
}
