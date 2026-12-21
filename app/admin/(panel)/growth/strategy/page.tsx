import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  ApprovePlan,
  GenerateForm,
  MonthlyForm,
  PlanEditForm,
  RejectPlan,
} from '@/components/admin/growth/strategy-forms';
import { shiftMonth } from '@/domain/growth/calendar';
import { planIssues, type StrategyPlan } from '@/domain/growth/strategy';
import type { StrategyInput } from '@/server/ai/prompts/strategy-plan.v1';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getMonthlyPlan } from '@/server/growth/strategy';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function StrategyPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const owner = me.role === 'OWNER';
  const [plans, monthly] = await Promise.all([
    prisma.marketingPlan.findMany({ orderBy: { createdAt: 'desc' }, take: 6 }),
    getMonthlyPlan(),
  ]);
  const madeBy = new Map(
    (
      await prisma.campaign.groupBy({
        by: ['planId'],
        where: { planId: { in: plans.map((p) => p.id) } },
        _count: true,
      })
    ).map((r) => [r.planId, r._count]),
  );
  const nf = new Intl.NumberFormat(me.locale);
  const defaultMonth = shiftMonth(new Date().toISOString().slice(0, 7), 1);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h3">{t('plan.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('plan.intro')}</p>
      </div>

      <GenerateForm defaultMonth={defaultMonth} />
      <MonthlyForm enabled={monthly} owner={owner} />

      {plans.length === 0 ? (
        <p className="text-body-sm text-text-muted">{t('plan.empty')}</p>
      ) : null}
      <ul className="flex flex-col gap-4" data-testid="plan-list">
        {plans.map((p) => {
          const plan = p.plan as unknown as StrategyPlan;
          const inputs = p.inputs as unknown as StrategyInput;
          const issues = planIssues(plan, p.month);
          const made = madeBy.get(p.id) ?? 0;
          return (
            <li key={p.id} className={card} data-testid="plan" data-status={p.status}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-h5">{t('plan.planFor', { month: p.month })}</h2>
                <span className={badge} data-testid="plan-status">
                  {t(`plan.status.${p.status}`)}
                </span>
                <span className={badge}>{t('plan.aiWritten')}</span>
              </div>
              <p className="text-caption text-text-muted">
                {t('plan.basis', {
                  month: inputs.previous.month,
                  orders: nf.format(inputs.previous.orders),
                  revenue: nf.format(inputs.previous.revenueRon),
                })}
              </p>
              <section>
                <h3 className="text-h6">{t('plan.goals')}</h3>
                <ul className="list-disc pl-5 text-body-sm">
                  {plan.goals.map((g, i) => (
                    <li key={i}>
                      {t(`plan.metric.${g.metric}`)}: <strong>{nf.format(g.target)}</strong>
                      {g.note ? ` – ${g.note}` : ''}
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="text-h6">{t('plan.channels')}</h3>
                <ul className="list-disc pl-5 text-body-sm">
                  {plan.channels.map((c, i) => (
                    <li key={i}>
                      {t(`camp.channel.${c.channel}`)}: {c.sharePercent}%
                      {c.note ? ` – ${c.note}` : ''}
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="text-h6">{t('plan.weekly')}</h3>
                <ul className="list-disc pl-5 text-body-sm">
                  {plan.weekly.map((w) => (
                    <li key={w.week}>
                      {t('plan.week', { n: w.week })}: {w.focus}
                    </li>
                  ))}
                </ul>
              </section>
              <p className="text-body-sm" data-testid="plan-budget">
                {t('plan.budgetLine', { amount: nf.format(plan.budgetRon) })}
                {plan.budgetNote ? ` – ${plan.budgetNote}` : ''}
              </p>
              {issues.length ? (
                <ul className="text-caption text-accent-clay-text" data-testid="plan-issues">
                  {issues.map((i) => (
                    <li key={i}>{t(`plan.issue.${i}`)}</li>
                  ))}
                </ul>
              ) : null}
              {p.status === 'draft' ? (
                <>
                  <h3 className="text-h6">{t('plan.ideas')}</h3>
                  <PlanEditForm id={p.id} campaigns={plan.campaigns} budgetRon={plan.budgetRon} />
                  <div className="flex flex-wrap items-start gap-3">
                    {owner ? (
                      <ApprovePlan id={p.id} disabled={issues.length > 0} />
                    ) : (
                      <p className="text-caption text-text-muted">{t('plan.ownerApproves')}</p>
                    )}
                    <RejectPlan id={p.id} />
                  </div>
                  <p className="text-caption text-text-muted">{t('plan.approveHint')}</p>
                </>
              ) : (
                <ul className="list-disc pl-5 text-body-sm">
                  {plan.campaigns.map((c, i) => (
                    <li key={i}>
                      {c.name} ({c.startAt} – {c.endAt}) · {nf.format(c.budgetRon)} RON
                    </li>
                  ))}
                </ul>
              )}
              {p.status === 'approved' ? (
                <p className="text-body-sm" data-testid="plan-made">
                  {t('plan.made', { count: made })}{' '}
                  <Link href="/admin/growth/campaigns" className="underline">
                    {t('plan.openCampaigns')}
                  </Link>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
