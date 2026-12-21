import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { OPPORTUNITY_RULES, type Opportunity } from '@/domain/growth/opportunities';
import { GenerateSuggestions } from '@/components/admin/growth/generate-suggestions';
import { requireAdmin } from '@/server/admin-guard';
import { detectOpportunities, takenOpportunityKeys } from '@/server/growth/opportunities';

const SHOWN = 50;
const card = 'flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const list = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const rule = OPPORTUNITY_RULES.find((r) => r === one(sp.rule));
  const now = new Date();
  const report = await detectOpportunities(now);
  const taken = await takenOpportunityKeys(now);
  const found = report.list.filter((o) => !rule || o.rule === rule);
  const rows = found.slice(0, SHOWN);

  const num = (digits: number) =>
    new Intl.NumberFormat(me.locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  const pct = (v: unknown) => num(2).format(Number(v) / 100);
  const pos = (v: unknown) => num(1).format(Number(v) / 100);

  const evidence = (o: Opportunity): string => {
    const e = o.evidence;
    switch (o.rule) {
      case 'ctr_gap':
        return t('opp.evidence.ctr_gap', {
          query: String(e.query),
          impressions: Number(e.impressions),
          ctr: pct(e.ctr),
          expected: pct(e.expectedCtr),
          position: pos(e.position),
        });
      case 'near_first_page':
        return t('opp.evidence.near_first_page', {
          queries: list(e.queries),
          impressions: Number(e.impressions),
          position: pos(e.position),
        });
      case 'cannibalization':
        return t('opp.evidence.cannibalization', {
          query: String(e.query),
          count: Array.isArray(e.urls) ? e.urls.length : 0,
          urls: list(e.urls),
        });
      case 'weak_meta':
        return t('opp.evidence.weak_meta', {
          problems: (Array.isArray(e.problems) ? e.problems : [])
            .map((p) => t(`opp.problem.${p}`))
            .join(', '),
          impressions: Number(e.impressions),
        });
      case 'missing_translation':
        return t('opp.evidence.missing_translation', {
          locale: (o.locale ?? '').toUpperCase(),
          impressions: Number(e.impressions),
        });
      case 'missing_alt':
        return t('opp.evidence.missing_alt', { name: String(e.productName) });
      case 'redirect_404':
        return t('opp.evidence.redirect_404', {
          path: String(e.path),
          candidate: String(e.candidate),
          hits: Number(e.hits),
          similarity: Number(e.similarity),
        });
    }
  };

  const select = 'h-9 rounded-md border border-border-control bg-surface px-2 text-body-sm';
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('opp.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('opp.intro')}</p>
        <GenerateSuggestions />
        <p className="text-caption text-text-muted" data-testid="opp-range">
          {t('opp.range', { from: report.range.from, to: report.range.to })}
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3" data-testid="opp-filters">
        <label className="flex flex-col gap-1 text-caption text-text-muted">
          {t('opp.filterRule')}
          <select name="rule" defaultValue={rule ?? ''} className={select}>
            <option value="">{t('opp.all')}</option>
            {OPPORTUNITY_RULES.map((r) => (
              <option key={r} value={r}>
                {t(`opp.rule.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-md border border-primary px-3.5 text-body-sm">
          {t('opp.filter')}
        </button>
        <span className="text-body-sm text-text-muted" data-testid="opp-count">
          {found.length > SHOWN
            ? t('opp.countShown', { count: found.length, shown: SHOWN })
            : t('opp.count', { count: found.length })}
        </span>
      </form>

      {rows.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="opp-empty">
          {t('opp.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="opp-list">
          {rows.map((o) => (
            <li
              key={o.key}
              className={card}
              data-testid="opp-card"
              data-rule={o.rule}
              data-key={o.key}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-h5">{t(`opp.rule.${o.rule}`)}</h2>
                {o.locale ? <span className={badge}>{o.locale.toUpperCase()}</span> : null}
                {taken.has(o.key) ? (
                  <span className={badge} data-testid="opp-proposed">
                    {t('opp.proposed')}
                  </span>
                ) : null}
                <span className="text-caption text-text-muted">
                  {t('opp.score', { score: o.score })}
                </span>
              </div>
              {o.url ? (
                <p className="text-caption text-text-muted">
                  <code>{o.url}</code>
                </p>
              ) : null}
              <p className="text-body-sm" data-testid="opp-evidence">
                {evidence(o)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
