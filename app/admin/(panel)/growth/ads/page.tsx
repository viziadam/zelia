import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AdIssues } from '@/components/admin/growth/ad-issues';
import { GenerateAdForm } from '@/components/admin/growth/ads-forms';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { listProposals } from '@/server/growth/ads';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function AdsPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const [rows, campaigns, categories] = await Promise.all([
    listProposals(),
    prisma.campaign.findMany({
      where: { OR: [{ channels: { has: 'ads_google' } }, { channels: { has: 'ads_meta' } }] },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true },
    }),
    prisma.category.findMany({
      where: { enabled: true },
      orderBy: [{ position: 'asc' }],
      select: { id: true, translations: { select: { locale: true, name: true } } },
    }),
  ]);
  const cats = categories
    .map((c) => ({
      id: c.id,
      name: (c.translations.find((x) => x.locale === 'ro') ?? c.translations[0])?.name ?? '',
    }))
    .filter((c) => c.name);
  const fmt = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h3">{t('ads.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('ads.intro')}</p>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('ads.pausedNote')}</p>
        <Link
          href="/admin/growth/ads/control"
          className="text-body-sm underline"
          data-testid="ads-control-link"
        >
          {t('ads.controlLink')}
        </Link>
      </div>

      <GenerateAdForm campaigns={campaigns} categories={cats} />

      {rows.length === 0 ? <p className="text-body-sm text-text-muted">{t('ads.empty')}</p> : null}
      <ul className="grid gap-4 lg:grid-cols-2" data-testid="ads-list">
        {rows.map((r) => (
          <li key={r.id} className={card} data-testid="ads-proposal" data-status={r.status}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={badge}>{t(`ads.platforms.${r.platform}`)}</span>
              <span className={badge}>{r.locale.toUpperCase()}</span>
              <span className={badge} data-testid="ads-status">
                {t(`ads.status.${r.status}`)}
              </span>
              {r.aiGenerated ? <span className={badge}>{t('ads.aiWritten')}</span> : null}
            </div>
            <h2 className="text-h5">{r.name}</h2>
            <p className="text-caption text-text-muted">{fmt.format(r.createdAt)}</p>
            <AdIssues t={t} issues={r.issues} />
            <div>
              <Link
                href={`/admin/growth/ads/${r.id}`}
                className="text-body-sm underline"
                data-testid="ads-open"
              >
                {t('ads.open')}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
