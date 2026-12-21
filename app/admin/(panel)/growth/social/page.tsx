import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  ApprovePostForm,
  CaptionForm,
  DeletePost,
  DraftForm,
  RefreshMetrics,
} from '@/components/admin/growth/social-forms';
import { bucharestLocal } from '@/domain/growth/email-campaign';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getMetaMode } from '@/server/growth/meta';
import { parseMetrics } from '@/domain/growth/social';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function SocialPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const [posts, campaigns, mode] = await Promise.all([
    prisma.socialPost.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
    prisma.campaign.findMany({
      where: { OR: [{ channels: { has: 'social_fb' } }, { channels: { has: 'social_ig' } }] },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true },
    }),
    getMetaMode(),
  ]);
  const now = new Date();
  const owner = me.role === 'OWNER';
  const fmt = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const nf = new Intl.NumberFormat(me.locale);
  const defaultAt = bucharestLocal(new Date(now.getTime() + 26 * 3_600_000)).replace(
    /:\d\d$/,
    ':00',
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h3">{t('social.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('social.intro')}</p>
        <div className="flex flex-wrap items-center gap-2 text-body-sm">
          <span className={badge} data-testid="social-meta-mode" data-mode={mode}>
            {t(`social.meta.${mode}`)}
          </span>
          {mode === 'not_connected' ? (
            <Link href="/admin/integrations" className="underline">
              {t('social.metaOpen')}
            </Link>
          ) : null}
          <RefreshMetrics />
        </div>
      </div>

      <DraftForm campaigns={campaigns} />

      {posts.length === 0 ? (
        <p className="text-body-sm text-text-muted">{t('social.empty')}</p>
      ) : null}
      <ul className="grid gap-4 lg:grid-cols-2" data-testid="social-list">
        {posts.map((p) => {
          const m = parseMetrics(p.metrics);
          const editable = p.status === 'draft';
          const issues = Array.isArray(p.issues) ? (p.issues as string[]) : [];
          return (
            <li key={p.id} className={card} data-testid="social-post" data-status={p.status}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={badge}>{t(`social.platform.${p.platform}`)}</span>
                <span className={badge}>{p.locale.toUpperCase()}</span>
                <span className={badge} data-testid="social-status">
                  {t(`social.status.${p.status}`)}
                </span>
                {p.aiGenerated ? <span className={badge}>{t('social.aiWritten')}</span> : null}
                {p.waiting === 'limit' ? (
                  <span className={badge} data-testid="social-waiting">
                    {t('social.waitingLimit')}
                  </span>
                ) : null}
                {p.sku ? <span className="text-caption text-text-muted">{p.sku}</span> : null}
              </div>
              {p.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.imageUrl}
                  alt={t('social.imageAlt')}
                  width={240}
                  height={240}
                  className="h-60 w-60 rounded-md border border-border-subtle object-cover"
                />
              ) : null}
              {issues.length ? (
                <ul className="text-caption text-accent-clay-text" data-testid="social-issues">
                  {issues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              ) : null}
              {editable ? (
                <>
                  <CaptionForm id={p.id} caption={p.caption} />
                  {owner ? (
                    <ApprovePostForm
                      id={p.id}
                      defaultAt={defaultAt}
                      disabled={mode === 'not_connected'}
                    />
                  ) : (
                    <p className="text-caption text-text-muted">{t('social.ownerApproves')}</p>
                  )}
                </>
              ) : (
                <p className="whitespace-pre-line text-body-sm">{p.caption}</p>
              )}
              {p.scheduledAt ? (
                <p className="text-caption text-text-muted">
                  {t('social.scheduledFor', { at: fmt.format(p.scheduledAt) })}
                </p>
              ) : null}
              {p.publishedAt ? (
                <p className="text-caption text-text-muted">
                  {t('social.publishedAt', { at: fmt.format(p.publishedAt) })}
                </p>
              ) : null}
              {p.status === 'published' ? (
                <p className="text-body-sm" data-testid="social-metrics">
                  {t('social.metrics', {
                    reach: nf.format(m.reach),
                    likes: nf.format(m.likes),
                    comments: nf.format(m.comments),
                    shares: nf.format(m.shares),
                  })}
                </p>
              ) : null}
              {p.lastError ? (
                <p className="text-caption text-accent-clay-text" data-testid="social-error">
                  {t('social.lastError', { error: p.lastError })}
                </p>
              ) : null}
              {p.status === 'draft' || p.status === 'failed' ? <DeletePost id={p.id} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
