import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  CapForm,
  ConnectionForm,
  ProposeForm,
  RefreshButton,
  StopControls,
} from '@/components/admin/growth/ads-control-forms';
import { Act } from '@/components/admin/growth/segment-forms';
import { opSupported, type AdPlatformId } from '@/domain/growth/ads-control';
import { formatMoney } from '@/domain/money';
import { formatBaniInput } from '@/domain/product-form';
import { requireAdmin } from '@/server/admin-guard';
import { getAdsConnectionView } from '@/server/admin/ads-connection';
import { approveOperationAction, rejectOperationAction } from '@/server/admin/ads-control-actions';
import {
  liveControlDeps,
  loadAccount,
  performanceByCampaign,
  prismaOpStore,
} from '@/server/growth/ads-control';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function AdsControlPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const owner = me.role === 'OWNER';
  const deps = liveControlDeps();
  const [account, perf, pending, recent, cap, stopped, conn] = await Promise.all([
    loadAccount(deps),
    performanceByCampaign(deps, 7),
    prismaOpStore.pending(),
    prismaOpStore.recent(15),
    deps.settings.capBani(),
    deps.settings.stopped(),
    getAdsConnectionView(),
  ]);
  const money = (b: number) => formatMoney(b, me.locale === 'hu' ? 'hu' : 'en');
  const fmt = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const perfOf = (p: AdPlatformId, id: string) =>
    perf.find((r) => r.platform === p && r.externalCampaignId === id);
  const platforms = Object.keys(account.platforms) as AdPlatformId[];
  const describe = (o: (typeof pending)[number]) => {
    const p = o.params;
    const detail =
      o.kind === 'set_budget'
        ? `${money(p.fromBani ?? 0)} → ${money(p.dailyBudgetBani ?? 0)}`
        : p.keyword
          ? `„${p.keyword}”`
          : '';
    return `${t(`adsControl.kinds.${o.kind}`)}${detail ? `: ${detail}` : ''}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth/ads" className="text-body-sm underline">
          ← {t('ads.title')}
        </Link>
        <h1 className="text-h3">{t('adsControl.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('adsControl.intro')}</p>
      </div>

      {stopped ? (
        <p
          role="alert"
          className="max-w-3xl rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text"
          data-testid="ads-stopped-banner"
        >
          {t('adsControl.stoppedBanner')}
        </p>
      ) : null}

      <section className={card} data-testid="ads-safety">
        <h2 className="text-h5">{t('adsControl.safetyTitle')}</h2>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('adsControl.safetyHint')}</p>
        {owner ? (
          <div className="flex flex-wrap items-start gap-6">
            <CapForm capRon={cap > 0 ? formatBaniInput(cap) : ''} />
            <StopControls stopped={stopped} />
          </div>
        ) : (
          <p className="text-body-sm" data-testid="ads-cap-readonly">
            {cap > 0 ? t('adsControl.capCurrent', { cap: money(cap) }) : t('adsControl.capNotSet')}{' '}
            · {t('adsControl.ownerOnly')}
          </p>
        )}
      </section>

      {platforms.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="ads-not-connected">
          {t('adsControl.notConnected')}
        </p>
      ) : null}

      {platforms.map((p) => (
        <section key={p} className={card} data-testid="ads-platform" data-platform={p}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h5">{t(`adsControl.platforms.${p}`)}</h2>
            {account.platforms[p] !== 'ok' ? (
              <span className={badge}>{t(`adsControl.platformState.${account.platforms[p]}`)}</span>
            ) : null}
          </div>
          <ul className="flex flex-col gap-4">
            {account.campaigns
              .filter((c) => c.platform === p)
              .map((c) => {
                const r = perfOf(p, c.externalId);
                return (
                  <li
                    key={c.externalId}
                    className="flex flex-col gap-2 border-t border-border-subtle pt-3"
                    data-testid="ads-campaign"
                    data-campaign={c.externalId}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{c.name}</span>
                      <span className={badge} data-testid="ads-campaign-status">
                        {t(`adsControl.campaignStatus.${c.status}`)}
                      </span>
                      <span className="text-body-sm text-text-muted">
                        {t('adsControl.dailyBudget')}:{' '}
                        {c.dailyBudgetBani !== null ? money(c.dailyBudgetBani) : '–'}
                      </span>
                    </div>
                    {r ? (
                      <p className="text-caption text-text-muted" data-testid="ads-campaign-perf">
                        {t('adsControl.perf7', {
                          cost: money(r.costBani),
                          clicks: r.clicks,
                          conversions: r.conversions,
                          roas: r.roas === null ? '–' : `${r.roas}%`,
                        })}
                      </p>
                    ) : null}
                    <ProposeForm
                      platform={p}
                      campaignId={c.externalId}
                      status={c.status}
                      budget={c.dailyBudgetBani !== null ? formatBaniInput(c.dailyBudgetBani) : ''}
                      canKeywords={opSupported(p, 'add_keyword')}
                    />
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      {platforms.length ? <RefreshButton /> : null}

      <section className={card} data-testid="ads-pending">
        <h2 className="text-h5">{t('adsControl.pendingTitle')}</h2>
        {pending.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('adsControl.pendingEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center gap-3"
                data-testid="ads-pending-op"
                data-kind={o.kind}
              >
                <span className={badge}>{t(`adsControl.platforms.${o.platform}`)}</span>
                <span className="text-body-sm">
                  <strong>{o.campaignName}</strong> – {describe(o)}
                </span>
                {o.note ? <span className="text-caption text-text-muted">{o.note}</span> : null}
                <span className="flex gap-2">
                  {owner ? (
                    <Act
                      action={approveOperationAction}
                      fields={{ id: o.id }}
                      label={t('adsControl.approve')}
                      testid="ads-op-approve"
                      variant="primary"
                    />
                  ) : null}
                  <Act
                    action={rejectOperationAction}
                    fields={{ id: o.id }}
                    label={t('adsControl.reject')}
                    testid="ads-op-reject"
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
        {!owner ? (
          <p className="text-caption text-text-muted">{t('adsControl.ownerApproves')}</p>
        ) : null}
      </section>

      <section className={card} data-testid="ads-history">
        <h2 className="text-h5">{t('adsControl.historyTitle')}</h2>
        {recent.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('adsControl.historyEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {recent.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center gap-2 text-body-sm"
                data-testid="ads-history-op"
                data-status={o.status}
              >
                <span className="text-caption text-text-muted">{fmt.format(o.createdAt)}</span>
                <span className={badge}>{t(`adsControl.opStatus.${o.status}`)}</span>
                <span>
                  {o.campaignName} – {describe(o)}
                </span>
                {o.error ? (
                  <span className="text-caption text-accent-clay-text">{o.error}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {owner ? (
        <section className={card} data-testid="ads-connection">
          <h2 className="text-h5">{t('adsControl.connectionTitle')}</h2>
          <p className="max-w-3xl text-body-sm text-text-muted">{t('adsControl.connectionHint')}</p>
          <ConnectionForm
            googleCustomerId={conn.googleCustomerId}
            googleLoginCustomerId={conn.googleLoginCustomerId}
            metaAdAccountId={conn.metaAdAccountId}
            googleTokenSet={conn.googleTokenSet}
            metaTokenSet={conn.metaTokenSet}
            googleAdsScope={conn.googleAdsScope}
            googleConnected={conn.googleConnected}
            mock={conn.mock}
            lastTest={
              conn.lastTestAt
                ? { at: fmt.format(new Date(conn.lastTestAt)), ok: !!conn.lastTestOk }
                : null
            }
          />
        </section>
      ) : null}
    </div>
  );
}
