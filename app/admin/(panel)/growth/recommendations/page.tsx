import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  ApproveControls,
  BulkApprove,
  RejectControls,
  RetryControl,
  MeasureControl,
  RevertControl,
} from '@/components/admin/growth/recommendation-controls';
import { canAccess } from '@/domain/admin-permissions';
import {
  RECOMMENDATION_AREAS,
  REC_STATUSES,
  RISKS,
  isRecType,
  type RecStatus,
  type Risk,
} from '@/domain/growth/recommendations';
import type { Recommendation } from '@/generated/prisma/client';
import { requireAdmin } from '@/server/admin-guard';
import { applierFor } from '@/server/growth/recommendation-appliers';
import {
  AUTOPILOT_ACTOR,
  listRecommendations,
  recommendationCounts,
} from '@/server/growth/recommendations';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pick = <T extends string>(v: string | undefined, all: readonly T[]): T | undefined =>
  all.includes(v as T) ? (v as T) : undefined;

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export default async function RecommendationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const isOwner = canAccess(me.role, 'settings');
  const sp = await searchParams;
  const view = one(sp.view) === 'results' ? 'results' : 'inbox';
  const status = pick<RecStatus>(one(sp.status), REC_STATUSES);
  const area = pick(one(sp.area), RECOMMENDATION_AREAS);
  const risk = pick<Risk>(one(sp.risk), RISKS);
  const rows = await listRecommendations({ view, status, area, risk });
  const counts = await recommendationCounts();
  const bulkCount = rows.filter(
    (r) => r.status === 'new' && r.risk === 'low' && applierFor(r.type),
  ).length;
  const when = (d: Date | null) =>
    d
      ? new Intl.DateTimeFormat(me.locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Europe/Bucharest',
        }).format(d)
      : '';
  const signed = (n: number, digits = 0) =>
    `${n > 0 ? '+' : ''}${new Intl.NumberFormat(me.locale, { maximumFractionDigits: digits }).format(n)}`;
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);
  const outcomeLine = (o: Record<string, unknown>) =>
    t('reco.outcomeLine', {
      days: num(o.days),
      clicks: typeof o.clicksChangePercent === 'number' ? `${signed(o.clicksChangePercent)}%` : '–',
      position: signed(num(o.positionChange) / 100, 1),
      ctrBefore: `${new Intl.NumberFormat(me.locale, { maximumFractionDigits: 2 }).format(num(o.ctrBefore) / 100)}%`,
      ctrAfter: `${new Intl.NumberFormat(me.locale, { maximumFractionDigits: 2 }).format(num(o.ctrAfter) / 100)}%`,
    });
  const tab = (v: 'inbox' | 'results') =>
    `inline-flex h-9 items-center rounded-md px-3.5 text-body-sm ${view === v ? 'bg-primary text-surface' : 'border border-border-subtle'}`;
  const select = 'h-9 rounded-md border border-border-control bg-surface px-2 text-body-sm';

  const body = (r: Recommendation) => {
    const proposed = obj(r.proposed);
    const text = typeof proposed.text === 'string' ? proposed.text : null;
    const beforeValue = r.before ? obj(r.before).value : undefined;
    const target = [proposed.kind, proposed.locale, proposed.field].filter(Boolean).join(' · ');
    return (
      <div className="flex flex-col gap-2 text-body-sm">
        {target ? <p className="text-caption text-text-muted">{target}</p> : null}
        {r.type === 'redirect_404' ? (
          <p>
            <code>{String(proposed.fromPath ?? '')}</code> →{' '}
            <code>{String(proposed.toPath ?? '')}</code>
          </p>
        ) : null}
        {r.type === 'internal_link' ? (
          <p>
            <code>{String(proposed.fromUrl ?? '')}</code> →{' '}
            <code>{String(proposed.toUrl ?? '')}</code>
            {' · '}
            {t('reco.anchor', { anchor: String(proposed.anchor ?? '') })}
          </p>
        ) : null}
        {r.type === 'guide_idea' ? (
          <div className="rounded-md bg-surface-sand p-3" data-testid="rec-guide">
            <p className="font-medium">{String(proposed.title ?? '')}</p>
            <p className="text-caption text-text-muted">{t('reco.guideOutline')}</p>
            <ol className="list-decimal pl-5">
              {(Array.isArray(proposed.outline) ? proposed.outline : []).map((x, n) => (
                <li key={n}>{String(x)}</li>
              ))}
            </ol>
            {Array.isArray(proposed.queries) && proposed.queries.length ? (
              <p className="mt-1 text-caption text-text-muted">
                {t('reco.guideQueries', { queries: proposed.queries.join(', ') })}
              </p>
            ) : null}
          </div>
        ) : null}
        {text !== null ? (
          <div className="grid gap-2 md:grid-cols-2">
            <div className="rounded-md bg-surface-sand p-3">
              <p className="text-caption text-text-muted">{t('reco.before')}</p>
              <p data-testid="rec-before">
                {r.before ? (typeof beforeValue === 'string' ? beforeValue : t('reco.empty')) : '–'}
              </p>
            </div>
            <div className="rounded-md bg-surface-sand p-3">
              <p className="text-caption text-text-muted">{t('reco.after')}</p>
              <p data-testid="rec-after">{text}</p>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('reco.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('reco.intro')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href="/admin/growth/recommendations" className={tab('inbox')} data-testid="tab-inbox">
          {t('reco.tabInbox')} ({counts.pending})
        </Link>
        <Link
          href="/admin/growth/recommendations?view=results"
          className={tab('results')}
          data-testid="tab-results"
        >
          {t('reco.tabResults')}
        </Link>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3" data-testid="rec-filters">
        {view === 'results' ? <input type="hidden" name="view" value="results" /> : null}
        <label className="flex flex-col gap-1 text-caption text-text-muted">
          {t('reco.filterArea')}
          <select name="area" defaultValue={area ?? ''} className={select}>
            <option value="">{t('reco.all')}</option>
            {RECOMMENDATION_AREAS.map((a) => (
              <option key={a} value={a}>
                {t(`reco.area.${a}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-caption text-text-muted">
          {t('reco.filterRisk')}
          <select name="risk" defaultValue={risk ?? ''} className={select}>
            <option value="">{t('reco.all')}</option>
            {RISKS.map((x) => (
              <option key={x} value={x}>
                {t(`reco.risk.${x}`)}
              </option>
            ))}
          </select>
        </label>
        {view === 'inbox' ? (
          <label className="flex flex-col gap-1 text-caption text-text-muted">
            {t('reco.filterStatus')}
            <select name="status" defaultValue={status ?? ''} className={select}>
              <option value="">{t('reco.openOnes')}</option>
              {REC_STATUSES.map((x) => (
                <option key={x} value={x}>
                  {t(`reco.status.${x}`)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="submit" className="h-9 rounded-md border border-primary px-3.5 text-body-sm">
          {t('reco.filter')}
        </button>
      </form>

      {isOwner && view === 'inbox' ? <BulkApprove count={bulkCount} /> : null}

      {rows.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="rec-empty">
          {view === 'results' ? t('reco.emptyResults') : t('reco.emptyInbox')}
        </p>
      ) : (
        <ul className="flex flex-col gap-4" data-testid="rec-list">
          {rows.map((r) => {
            const proposed = obj(r.proposed);
            const editable = typeof proposed.text === 'string' && applierFor(r.type);
            const outcome = obj(r.outcome);
            return (
              <li
                key={r.id}
                className={card}
                data-testid="rec-card"
                data-id={r.id}
                data-status={r.status}
                data-type={r.type}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-h5">{r.title}</h2>
                  <span className={badge}>{t(`reco.area.${r.area}`)}</span>
                  <span className={badge} data-risk={r.risk}>
                    {t('reco.riskLabel', { risk: t(`reco.risk.${r.risk}`) })}
                  </span>
                  <span className={badge} data-testid="rec-status">
                    {t(`reco.status.${r.status}`)}
                  </span>
                  {r.decidedBy === AUTOPILOT_ACTOR && r.status !== 'new' ? (
                    <span className={badge} data-testid="rec-auto">
                      {t('reco.byAutopilot')}
                    </span>
                  ) : null}
                </div>
                {r.rationale ? <p className="text-body-sm">{r.rationale}</p> : null}
                {r.expectedImpact ? (
                  <p className="text-body-sm text-text-muted">
                    {t('reco.expectedImpact')}: {r.expectedImpact}
                  </p>
                ) : null}
                {isRecType(r.type) ? body(r) : null}
                {r.appliedAt ? (
                  <p className="text-caption text-text-muted">
                    {t('reco.appliedAt', { at: when(r.appliedAt) })}
                    {r.measureAt && r.status === 'applied'
                      ? ` · ${t('reco.measureAt', { at: when(r.measureAt) })}`
                      : ''}
                  </p>
                ) : null}
                {r.rejectReason ? (
                  <p className="text-caption text-text-muted">
                    {t('reco.rejectedBecause', { reason: r.rejectReason })}
                  </p>
                ) : null}
                {Object.keys(outcome).length ? (
                  <div className="flex flex-col gap-1" data-testid="rec-outcome">
                    <p className="text-body-sm">
                      {t('reco.outcome')}:{' '}
                      <strong data-testid="rec-outcome-result" data-result={String(outcome.result)}>
                        {t(`reco.result.${String(outcome.result)}`)}
                      </strong>
                      {outcome.reason ? ` (${t(`reco.reason.${String(outcome.reason)}`)})` : ''}
                    </p>
                    {!outcome.reason ? (
                      <p className="text-caption text-text-muted">{outcomeLine(outcome)}</p>
                    ) : null}
                    {outcome.revertSuggested ? (
                      <p className="text-body-sm" data-testid="rec-revert-suggested">
                        {t('reco.revertSuggested')}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {isOwner ? (
                  <div className="flex flex-col gap-3">
                    {r.status === 'new' ? (
                      <>
                        <ApproveControls id={r.id} text={editable ? String(proposed.text) : null} />
                        <RejectControls id={r.id} />
                      </>
                    ) : null}
                    {r.status === 'approved' ? (
                      <>
                        <RetryControl id={r.id} />
                        <RejectControls id={r.id} />
                      </>
                    ) : null}
                    {r.status === 'applied' ? <MeasureControl id={r.id} /> : null}
                    {r.status === 'applied' || r.status === 'measured' ? (
                      <RevertControl id={r.id} />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
