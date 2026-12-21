import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  EMAIL_LOCALES,
  UNSUBSCRIBE_WARN_PERCENT,
  bucharestLocal,
  isEmailLocale,
  statsRates,
  type EmailLocale,
} from '@/domain/growth/email-campaign';
import { localizedPath } from '@/i18n/paths';
import {
  ApproveForm,
  CopyForm,
  GenerateForm,
  RefreshButton,
  TestButton,
} from '@/components/admin/growth/email-forms';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getBrevoMode } from '@/server/growth/brevo';
import { bucharestDay } from '@/server/growth/gsc-run';
import { getDailyLimit, liveEmailDeps, renderEmail } from '@/server/growth/email-campaign';

const card = 'flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function CampaignEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ locale?: string }>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const raw = (await searchParams).locale;
  const locale: EmailLocale = isEmailLocale(raw) ? raw : 'ro';
  const campaign = await prisma.campaign.findUnique({ where: { id } });
  if (!campaign || !campaign.channels.includes('email')) notFound();

  const deps = await liveEmailDeps();
  const row = await deps.store.get(id, locale);
  const mode = await getBrevoMode();
  const limit = await getDailyLimit();
  const now = new Date();
  const scheduledToday = await deps.store.scheduledOn(bucharestDay(now));
  const eligible = (await deps.recipients(id, locale)).length;
  const target = { campaignId: id, locale };
  const fmt = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const nf = new Intl.NumberFormat(me.locale);
  const draft = row && row.status === 'draft';
  const complete = row && row.copy.headline !== '';
  const preview =
    row && complete
      ? (
          await renderEmail(
            row,
            campaign.utmCampaign,
            `${(await deps.shop()).siteUrl}${localizedPath(locale, '/')}`,
            deps,
          )
        ).html
      : null;
  const defaultAt = bucharestLocal(new Date(now.getTime() + 26 * 3_600_000)).replace(
    /:\d\d$/,
    ':00',
  );
  const rates = row ? statsRates(row.stats) : null;
  const skus = row?.skus.join(', ') ?? '';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth/campaigns" className="text-body-sm underline">
          ← {t('camp.title')}
        </Link>
        <h1 className="text-h3">{t('email.title', { name: campaign.name })}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('email.intro')}</p>
        <nav aria-label={t('email.localeLabel')} className="mt-2 flex gap-2">
          {EMAIL_LOCALES.map((l) => (
            <Link
              key={l}
              href={`/admin/growth/campaigns/${id}/email?locale=${l}`}
              aria-current={l === locale ? 'page' : undefined}
              className={`${badge} ${l === locale ? 'bg-surface-sand font-semibold' : ''}`}
            >
              {l.toUpperCase()}
            </Link>
          ))}
        </nav>
      </div>

      <section className={card} data-testid="email-status">
        <div className="flex flex-wrap items-center gap-2">
          <span className={badge} data-testid="email-state" data-state={row?.status ?? 'none'}>
            {t(`email.status.${row?.status ?? 'none'}`)}
          </span>
          <span className={badge} data-testid="email-brevo-mode" data-mode={mode}>
            {t(`email.brevo.${mode}`)}
          </span>
          {row?.aiGenerated ? <span className={badge}>{t('email.aiWritten')}</span> : null}
        </div>
        {mode === 'not_connected' ? (
          <p className="text-body-sm">
            {t('email.brevoHint')}{' '}
            <Link href="/admin/integrations" className="underline">
              {t('email.brevoOpen')}
            </Link>
          </p>
        ) : null}
        <p className="text-body-sm" data-testid="email-recipients">
          {t('email.recipients', { count: nf.format(eligible) })}
        </p>
        <p className="text-caption text-text-muted" data-testid="email-limit">
          {t('email.limit', { limit: nf.format(limit), scheduled: nf.format(scheduledToday) })}
        </p>
        {row?.approvedAt ? (
          <p className="text-body-sm" data-testid="email-scheduled">
            {t('email.scheduledFor', {
              at: row.scheduledAt ? fmt.format(row.scheduledAt) : '–',
              count: nf.format(row.recipients),
            })}
          </p>
        ) : null}
      </section>

      {draft || !row ? (
        <GenerateForm target={target} skus={skus} hasDraft={Boolean(complete)} />
      ) : null}

      {row?.issues.length ? (
        <section className={card} data-testid="email-issues">
          <h2 className="text-h5">{t('email.issuesTitle')}</h2>
          <ul className="list-disc pl-5 text-body-sm">
            {row.issues.map((i) => (
              <li key={i}>
                <code>{i}</code>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {draft && complete ? <CopyForm target={target} copy={row.copy} skus={skus} /> : null}

      {preview ? (
        <section className={card}>
          <h2 className="text-h5">{t('email.previewTitle')}</h2>
          <iframe
            sandbox=""
            srcDoc={preview}
            title={t('email.previewTitle')}
            className="h-[520px] w-full max-w-2xl rounded-md border border-border-subtle bg-surface"
            data-testid="email-preview"
          />
        </section>
      ) : null}

      {draft && complete ? (
        <>
          <section className={card}>
            <h2 className="text-h5">{t('email.testTitle')}</h2>
            <p className="text-body-sm text-text-muted">
              {t('email.testHint', { email: me.email })}
            </p>
            <div>
              <TestButton target={target} />
            </div>
            {row.testSentAt ? (
              <p className="text-caption text-text-muted" data-testid="email-test-sent">
                {t('email.testSentAt', { at: fmt.format(row.testSentAt) })}
              </p>
            ) : null}
          </section>
          <ApproveForm
            target={target}
            defaultAt={defaultAt}
            disabled={me.role !== 'OWNER' || !row.testSentAt}
          />
          {me.role !== 'OWNER' ? (
            <p className="text-caption text-text-muted">{t('email.approveOwnerOnly')}</p>
          ) : !row.testSentAt ? (
            <p className="text-caption text-text-muted">{t('email.approveNeedsTest')}</p>
          ) : null}
        </>
      ) : null}

      {row && !draft ? (
        <section className={card} data-testid="email-stats">
          <h2 className="text-h5">{t('email.statsTitle')}</h2>
          <dl className="grid max-w-xl grid-cols-2 gap-x-6 gap-y-1 text-body-sm">
            <dt>{t('email.stats.sent')}</dt>
            <dd data-testid="stat-sent">{nf.format(row.stats.sent)}</dd>
            <dt>{t('email.stats.delivered')}</dt>
            <dd>{nf.format(row.stats.delivered)}</dd>
            <dt>{t('email.stats.opens')}</dt>
            <dd>
              {nf.format(row.stats.uniqueViews)}
              {rates?.open !== null && rates ? ` (${rates.open}%)` : ''}
            </dd>
            <dt>{t('email.stats.clicks')}</dt>
            <dd>
              {nf.format(row.stats.uniqueClicks)}
              {rates?.click !== null && rates ? ` (${rates.click}%)` : ''}
            </dd>
            <dt>{t('email.stats.unsubscribes')}</dt>
            <dd>{nf.format(row.stats.unsubscriptions)}</dd>
            <dt>{t('email.stats.bounces')}</dt>
            <dd>{nf.format(row.stats.hardBounces + row.stats.softBounces)}</dd>
          </dl>
          {rates?.unsubscribe !== null && rates && rates.unsubscribe >= UNSUBSCRIBE_WARN_PERCENT ? (
            <p className="text-body-sm text-accent-clay-text">{t('email.unsubscribeWarn')}</p>
          ) : null}
          {row.statsAt ? (
            <p className="text-caption text-text-muted">
              {t('email.statsAt', { at: fmt.format(row.statsAt) })}
            </p>
          ) : null}
          <div>
            <RefreshButton target={target} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
