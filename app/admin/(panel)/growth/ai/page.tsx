import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AiSettingsForm } from '@/components/admin/growth/ai-settings-form';
import { AutopilotForm } from '@/components/admin/growth/autopilot-form';
import { canAccess } from '@/domain/admin-permissions';
import { microToUsd } from '@/domain/growth/ai-cost';
import { requireAdmin } from '@/server/admin-guard';
import { getAiView, type AiReportRow } from '@/server/admin/ai';
import { getAiSettings } from '@/server/ai/config';
import { getAutopilot } from '@/server/growth/recommendations';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';
const th = 'px-2 py-1.5 font-normal';
const td = 'px-2 py-1.5';

export default async function AiPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const view = await getAiView();
  const autopilot = await getAutopilot();
  const settings = await getAiSettings();
  const isOwner = canAccess(me.role, 'settings');
  const money = (micro: number, max = 3) =>
    new Intl.NumberFormat(me.locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: max,
    }).format(microToUsd(micro));
  const num = (n: number) => new Intl.NumberFormat(me.locale).format(n);
  const when = (iso: string) =>
    new Intl.DateTimeFormat(me.locale, {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(new Date(iso));
  const taskLabel = (k: string) => (t(`ai.task.${k}`) === `ai.task.${k}` ? k : t(`ai.task.${k}`));

  const reportTable = (
    id: string,
    title: string,
    rows: AiReportRow[],
    label: (k: string) => string,
  ) => (
    <div className="flex flex-col gap-2" data-testid={`ai-report-${id}`}>
      <h3 className="text-h6">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-body-sm">
          <thead className="text-caption text-text-muted">
            <tr>
              <th className={th}>{t('ai.report.col.key')}</th>
              <th className={`${th} text-right`}>{t('ai.report.col.jobs')}</th>
              <th className={`${th} text-right`}>{t('ai.report.col.tokens')}</th>
              <th className={`${th} text-right`}>{t('ai.report.col.cost')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-border-subtle" data-row={r.key}>
                <th scope="row" className={`${td} font-normal`}>
                  {label(r.key)}
                </th>
                <td className={`${td} text-right`}>{num(r.jobs)}</td>
                <td className={`${td} text-right`}>{num(r.tokens)}</td>
                <td className={`${td} text-right`}>{money(r.costMicro)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('ai.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('ai.intro')}</p>
        <Link
          href="/admin/growth/recommendations"
          className="text-body-sm underline"
          data-testid="ai-reco-link"
        >
          {t('reco.title')}
        </Link>
        <Link
          href="/admin/growth/ai/voice"
          className="text-body-sm underline"
          data-testid="ai-voice-link"
        >
          {t('ai.voiceLink')}
        </Link>
      </div>

      <section aria-labelledby="ai-status" className={card}>
        <h2 id="ai-status" className="text-h5">
          {t('ai.status.title')}
        </h2>
        <p className="text-body-sm" data-testid="ai-mode" data-mode={view.mode}>
          {t(`ai.status.mode.${view.mode}`)}
        </p>
        {view.mode === 'not_connected' ? (
          <p className="text-body-sm text-text-muted">
            {t('ai.status.connectHint')}{' '}
            <Link href="/admin/integrations" className="underline">
              {t('nav.integrations')}
            </Link>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="ai-budget" className={card}>
        <h2 id="ai-budget" className="text-h5">
          {t('ai.budget.title')}
        </h2>
        <p className="text-body-sm" data-testid="ai-budget" data-state={view.budget.state}>
          {t('ai.budget.spent', {
            month: view.budget.month,
            spent: money(view.budget.spentMicro, 2),
            budget: money(view.budget.budgetMicro, 2),
            percent: Math.min(view.budget.percent, 999),
          })}
        </p>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(view.budget.percent, 100)}
          aria-label={t('ai.budget.title')}
          className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken"
        >
          <div
            className={`h-full ${view.budget.state === 'ok' ? 'bg-accent-pine' : 'bg-accent-clay'}`}
            style={{ width: `${Math.min(view.budget.percent, 100)}%` }}
          />
        </div>
        <p
          className={`text-body-sm ${view.budget.state === 'ok' ? 'text-text-muted' : 'text-accent-clay-text'}`}
        >
          {t(`ai.budget.state.${view.budget.state}`)}
        </p>
      </section>

      <section aria-labelledby="ai-report" className={card}>
        <h2 id="ai-report" className="text-h5">
          {t('ai.report.title')}
        </h2>
        {view.report.days.length ? (
          <div className="flex flex-col gap-6">
            {reportTable('days', t('ai.report.byDay'), view.report.days, (k) => k)}
            {reportTable('tasks', t('ai.report.byTask'), view.report.tasks, taskLabel)}
            {reportTable('models', t('ai.report.byModel'), view.report.models, (k) => k)}
          </div>
        ) : (
          <p className="text-body-sm text-text-muted" data-testid="ai-report-empty">
            {t('ai.report.empty')}
          </p>
        )}
        {view.recent.length ? (
          <div className="flex flex-col gap-2" data-testid="ai-recent">
            <h3 className="text-h6">{t('ai.report.recent')}</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-body-sm">
                <thead className="text-caption text-text-muted">
                  <tr>
                    {(['at', 'task', 'model', 'mode', 'status', 'cost'] as const).map((c) => (
                      <th key={c} className={th}>
                        {t(`ai.report.recentCol.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.recent.map((j) => (
                    <tr key={j.id} className="border-t border-border-subtle">
                      <td className={td}>{when(j.createdAt)}</td>
                      <td className={td}>{taskLabel(j.kind)}</td>
                      <td className={td}>{j.model}</td>
                      <td className={td}>{t(`ai.report.modeLabel.${j.mode}`)}</td>
                      <td className={td}>
                        {t(`ai.report.statusLabel.${j.status}`)}
                        {j.error ? <span className="text-text-muted"> ({j.error})</span> : null}
                      </td>
                      <td className={`${td} text-right`}>{money(j.costMicro)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      {isOwner ? <AutopilotForm levels={autopilot} /> : null}

      {isOwner ? (
        <AiSettingsForm
          budgetMicro={settings.budgetMicro}
          batchDiscountPercent={view.batchDiscountPercent}
          routes={view.routes}
          prices={view.prices}
        />
      ) : (
        <p className="text-body-sm text-text-muted">{t('ai.settings.ownerOnly')}</p>
      )}
    </div>
  );
}
