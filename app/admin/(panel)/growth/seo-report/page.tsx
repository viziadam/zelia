import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  appliedText,
  deltaText,
  kpiText,
  outcomesText,
  todoText,
} from '@/domain/growth/weekly-report';
import { GenerateWeeklyReport } from '@/components/admin/growth/generate-weekly-report';
import { requireAdmin } from '@/server/admin-guard';
import { getWeeklyReport } from '@/server/growth/weekly-report';

const card = 'flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';

export default async function WeeklyReportPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const report = await getWeeklyReport();
  const when = (iso: string) =>
    new Intl.DateTimeFormat(me.locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(new Date(iso));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('weekly.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('weekly.intro')}</p>
        <GenerateWeeklyReport />
      </div>

      {!report ? (
        <p className="text-body-sm text-text-muted" data-testid="weekly-empty">
          {t('weekly.empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-4" data-testid="weekly-report" data-week={report.week}>
          <p className="text-caption text-text-muted">
            {t('weekly.period', { from: report.facts.range.from, to: report.facts.range.to })} ·{' '}
            {t('weekly.madeAt', { at: when(report.generatedAt) })}
          </p>

          <section className={card}>
            <h2 className="text-h5">{t('weekly.narrativeTitle')}</h2>
            {report.narrative ? (
              <p className="text-body" data-testid="weekly-narrative">
                {report.narrative}
              </p>
            ) : (
              <p className="text-body-sm text-text-muted" data-testid="weekly-no-narrative">
                {t('weekly.noNarrative')}
              </p>
            )}
          </section>

          <section className={card}>
            <h2 className="text-h5">{t('weekly.kpiTitle')}</h2>
            <table className="w-full text-body-sm" data-testid="weekly-kpis">
              <tbody>
                {report.facts.kpis.map((k) => (
                  <tr key={k.key} className="border-t border-border-subtle">
                    <td className="py-1.5">{t(`growth.kpi.${k.key}`)}</td>
                    <td className="py-1.5 text-right font-semibold">{kpiText(k)}</td>
                    <td className="py-1.5 text-right text-text-muted">{deltaText(k)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={card}>
            <h2 className="text-h5">{t('weekly.appliedTitle')}</h2>
            <p className="text-body-sm" data-testid="weekly-applied">
              {appliedText(report.facts, t)}
            </p>
            <h2 className="mt-2 text-h5">{t('weekly.outcomesTitle')}</h2>
            <p className="text-body-sm" data-testid="weekly-outcomes">
              {outcomesText(report.facts, t)}
            </p>
            <p className="text-caption text-text-muted">
              {t('weekly.pending', { count: report.facts.pending })} ·{' '}
              {t('weekly.learned', { count: report.facts.learned })}
            </p>
          </section>

          <section className={card}>
            <h2 className="text-h5">{t('weekly.todoTitle')}</h2>
            {report.todos.length ? (
              <ol
                className="flex list-decimal flex-col gap-1.5 pl-5 text-body-sm"
                data-testid="weekly-todos"
              >
                {report.todos.map((x, i) => (
                  <li key={`${x.rule}-${x.url ?? i}`}>
                    <Link href={`/admin/growth/opportunities?rule=${x.rule}`} className="underline">
                      {todoText(x, t)}
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-body-sm text-text-muted">{t('weekly.todoNone')}</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
