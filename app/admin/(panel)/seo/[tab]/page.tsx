import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AuditRunButton, AuditSettingsForm } from '@/components/admin/seo/audit-controls';
import { SPEED_RANGES, SpeedTab } from '@/components/admin/seo/speed-tab';
import { MerchantTab } from '@/components/admin/seo/merchant-tab';
import { NotFoundTable } from '@/components/admin/seo/not-found-table';
import { requireAdmin } from '@/server/admin-guard';
import { listNotFound } from '@/server/admin/seo-404';
import { AUDIT_RULES, type AuditRule, type Severity } from '@/domain/seo-audit';
import { getMerchantView } from '@/server/growth/merchant-view';
import { getSpeedCompareData } from '@/server/growth/speed-view';
import { getRumSummary } from '@/server/rum';
import { getAuditHistory, getAuditSettings, getLatestAudit } from '@/server/seo/audit-run';

/** SEO hub tabs; later slices add the audit, keywords, pages, speed and merchant tabs. */
const TABS = ['audit', 'speed', 'merchant', '404'] as const;
type Tab = (typeof TABS)[number];

export default async function SeoPage({
  params,
  searchParams,
}: {
  params: Promise<{ tab: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { tab } = await params;
  if (!(TABS as readonly string[]).includes(tab)) notFound();
  const current = tab as Tab;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('seo.title')}</h1>
      <nav aria-label={t('seo.title')} className="flex flex-wrap gap-2">
        {TABS.map((key) => (
          <Link
            key={key}
            href={`/admin/seo/${key}`}
            aria-current={key === current ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center rounded-full border px-3.5 text-body-sm ' +
              (key === current
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t(`seo.tabs.${key}`)}
          </Link>
        ))}
      </nav>
      {current === 'audit' ? await AuditTab(t, me.locale) : null}
      {current === 'speed' ? (
        <SpeedTab
          t={t}
          compare={await getSpeedCompareData()}
          summary={await getRumSummary(
            (SPEED_RANGES as readonly number[]).includes(Number((await searchParams).days))
              ? Number((await searchParams).days)
              : 28,
          )}
        />
      ) : null}
      {current === 'merchant' ? <MerchantTab t={t} view={await getMerchantView()} /> : null}
      {current === '404' ? (
        <>
          <p className="text-body-sm text-text-muted">{t('seo.notFound.intro')}</p>
          <NotFoundTable
            rows={(await listNotFound()).map((r) => ({
              id: r.id,
              path: r.path,
              count: r.count,
              lastSeenAt: r.lastSeenAt.toISOString(),
              referrer: r.referrer,
            }))}
          />
        </>
      ) : null}
    </div>
  );
}

const SEVERITY_STYLE: Record<Severity, string> = {
  error: 'bg-accent-clay-soft text-accent-clay-text',
  warning: 'bg-surface-sand text-text',
  info: 'bg-accent-pine-soft text-accent-pine',
};

type T = (key: string, values?: Record<string, string | number>) => string;

async function AuditTab(t: T, locale: string) {
  const [latest, history, settings] = await Promise.all([
    getLatestAudit(),
    getAuditHistory(),
    getAuditSettings(),
  ]);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const report = latest?.report ?? null;
  const worst = (report?.pages ?? [])
    .filter((p) => p.findings.length > 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 30);
  const ruleLabel = (r: AuditRule) => (AUDIT_RULES.includes(r) ? t(`seo.audit.rule.${r}`) : r);
  return (
    <div className="flex flex-col gap-6" data-testid="audit-tab">
      <p className="max-w-3xl text-body-sm text-text-muted">{t('seo.audit.intro')}</p>
      <div className="flex flex-wrap items-start gap-6">
        <AuditRunButton />
        {latest ? (
          <p className="text-body-sm text-text-muted" data-testid="audit-last">
            {t('seo.audit.last', {
              date: date.format(latest.run.startedAt),
              trigger: t(
                `seo.audit.trigger.${latest.run.trigger === 'scheduled' ? 'scheduled' : 'manual'}`,
              ),
              status: t(`seo.audit.status.${latest.run.status}`),
            })}
            {latest.run.error ? ` (${latest.run.error})` : ''}
          </p>
        ) : (
          <p className="text-body-sm text-text-muted">{t('seo.audit.never')}</p>
        )}
      </div>

      {report ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['score', `${report.score}/100`],
              ['pages', String(latest!.run.pagesChecked)],
              ['errors', String(report.counts.error)],
              ['warnings', String(report.counts.warning)],
              ['infos', String(report.counts.info)],
            ].map(([k, v]) => (
              <div
                key={k}
                className="rounded-lg border border-border-subtle bg-surface p-4"
                data-testid={`audit-${k}`}
              >
                <dt className="text-caption text-text-muted uppercase">
                  {t(`seo.audit.stat.${k}`)}
                </dt>
                <dd className="text-h3 tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          <section aria-labelledby="audit-rules" className="flex flex-col gap-2">
            <h2 id="audit-rules" className="text-h5">
              {t('seo.audit.rulesTitle')}
            </h2>
            {report.summary.length === 0 ? (
              <p className="text-body-sm text-text-muted">{t('seo.audit.clean')}</p>
            ) : (
              <ul className="flex flex-col gap-1.5" data-testid="audit-rules">
                {report.summary.map((s) => (
                  <li
                    key={`${s.rule}-${s.severity}`}
                    className="flex items-center gap-3 text-body-sm"
                  >
                    <span
                      className={`inline-flex min-w-20 justify-center rounded-pill px-2.5 py-0.5 text-caption ${SEVERITY_STYLE[s.severity]}`}
                    >
                      {t(`seo.audit.severity.${s.severity}`)}
                    </span>
                    <span className="flex-1">{ruleLabel(s.rule)}</span>
                    <span className="tabular-nums text-text-muted">{s.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {worst.length ? (
            <section aria-labelledby="audit-pages" className="flex flex-col gap-2">
              <h2 id="audit-pages" className="text-h5">
                {t('seo.audit.pagesTitle')}
              </h2>
              <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
                <table
                  className="w-full min-w-[40rem] text-left text-body-sm"
                  data-testid="audit-page-list"
                >
                  <thead className="bg-surface-sand text-caption text-text-muted uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-2.5">
                        {t('seo.audit.col.page')}
                      </th>
                      <th scope="col" className="px-4 py-2.5">
                        {t('seo.audit.col.score')}
                      </th>
                      <th scope="col" className="px-4 py-2.5">
                        {t('seo.audit.col.findings')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {worst.map((p) => (
                      <tr key={p.path} className="border-t border-border-subtle align-top">
                        <td className="px-4 py-2.5 font-mono text-caption break-all">{p.path}</td>
                        <td className="px-4 py-2.5 tabular-nums">{p.score}</td>
                        <td className="px-4 py-2.5">
                          <ul className="flex flex-col gap-1">
                            {p.findings.map((f, i) => (
                              <li key={i}>
                                <span
                                  className={`mr-2 inline-flex rounded-pill px-2 py-0.5 text-caption ${SEVERITY_STYLE[f.severity]}`}
                                >
                                  {t(`seo.audit.severity.${f.severity}`)}
                                </span>
                                {ruleLabel(f.rule)}
                                {f.detail ? (
                                  <span className="text-text-muted"> ({f.detail})</span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {history.length > 1 ? (
        <section aria-labelledby="audit-history" className="flex flex-col gap-2">
          <h2 id="audit-history" className="text-h5">
            {t('seo.audit.historyTitle')}
          </h2>
          <ul className="flex flex-wrap gap-3 text-body-sm">
            {history.map((h) => (
              <li
                key={h.id}
                className="rounded-md border border-border-subtle bg-surface px-3 py-1.5"
              >
                {date.format(h.startedAt)}: <strong className="tabular-nums">{h.score}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AuditSettingsForm enabled={settings.enabled} maxPages={settings.maxPages} />
    </div>
  );
}
