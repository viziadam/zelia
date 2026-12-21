import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { nextCampaignStatuses, type CampaignStatus } from '@/domain/growth/campaign';
import { CampaignActions, CampaignForm } from '@/components/admin/growth/segment-forms';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { listCampaigns } from '@/server/growth/campaigns';
import { bucharestDay } from '@/server/growth/gsc-run';

const card = 'flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function CampaignsPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const campaigns = await listCampaigns();
  const segments = await prisma.segment.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  const coupons = await prisma.coupon.findMany({
    where: { enabled: true },
    select: { id: true, code: true },
    orderBy: { code: 'asc' },
    take: 200,
  });
  const promotions = (
    await prisma.promotion.findMany({
      where: { enabled: true },
      select: { id: true, translations: { where: { locale: 'ro' }, select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
  ).map((p) => ({ id: p.id, name: p.translations[0]?.name ?? p.id }));
  const money = new Intl.NumberFormat(me.locale, { style: 'currency', currency: 'RON' });
  const day = (d: Date) => d.toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('camp.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('camp.intro')}</p>
      </div>

      {campaigns.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="camp-empty">
          {t('camp.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="camp-list">
          {campaigns.map((c) => (
            <li
              key={c.id}
              className={card}
              data-testid="camp-card"
              data-name={c.name}
              data-status={c.status}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-h5">{c.name}</h2>
                <span className={badge} data-testid="camp-status">
                  {t(`camp.status.${c.status}`)}
                </span>
                <span className={badge}>{t(`camp.goalOption.${c.goal}`)}</span>
              </div>
              <p className="text-body-sm">
                {day(c.startAt)} – {day(c.endAt)} ·{' '}
                {c.channels.map((ch) => t(`camp.channel.${ch}`)).join(', ')}
                {c.budgetBani !== null ? ` · ${money.format(c.budgetBani / 100)}` : ''}
              </p>
              <p className="text-caption text-text-muted">
                UTM: <code data-testid="camp-utm">{c.utmCampaign}</code>
                {c.segment ? ` · ${t('camp.segment')}: ${c.segment.name}` : ''}
              </p>
              {c.channels.includes('email') ? (
                <p className="text-body-sm">
                  <Link
                    href={`/admin/growth/campaigns/${c.id}/email`}
                    className="underline"
                    data-testid="camp-email-link"
                  >
                    {t('camp.emailLink')}
                  </Link>
                </p>
              ) : null}
              {c.channels.includes('social_fb') || c.channels.includes('social_ig') ? (
                <p className="text-body-sm">
                  <Link
                    href="/admin/growth/social"
                    className="underline"
                    data-testid="camp-social-link"
                  >
                    {t('camp.socialLink')}
                  </Link>
                </p>
              ) : null}
              <CampaignActions
                id={c.id}
                next={nextCampaignStatuses(c.status as CampaignStatus)}
                deletable={c.status === 'draft' || c.status === 'cancelled'}
              />
            </li>
          ))}
        </ul>
      )}

      <CampaignForm
        segments={segments}
        coupons={coupons}
        promotions={promotions}
        defaultDate={bucharestDay(new Date())}
      />
    </div>
  );
}
