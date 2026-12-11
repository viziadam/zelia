import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ReviewRow } from '@/components/admin/reviews/review-row';
import { ReviewSettingsForm } from '@/components/admin/reviews/settings-form';
import type { ReviewStatus } from '@/domain/review';
import { requireAdmin } from '@/server/admin-guard';
import { listReviews, loadReviewConfig } from '@/server/reviews';

const STATUSES: ReviewStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const me = await requireAdmin({ area: 'reviews' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const raw = (await searchParams).status;
  // pending first: that is the work to do
  const filter: ReviewStatus | null =
    raw === 'all' ? null : (STATUSES.find((s) => s === raw) ?? 'PENDING');
  const [{ rows, counts }, config] = await Promise.all([listReviews(filter), loadReviewConfig()]);
  const date = new Intl.DateTimeFormat(me.locale, { dateStyle: 'medium', timeStyle: 'short' });
  const tabs: [string, ReviewStatus | null][] = [
    ['PENDING', 'PENDING'],
    ['APPROVED', 'APPROVED'],
    ['REJECTED', 'REJECTED'],
    ['all', null],
  ];
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h3">{t('reviews.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('reviews.intro')}</p>
      <nav aria-label={t('reviews.filter')} className="flex flex-wrap gap-2">
        {tabs.map(([key, status]) => {
          const active = status === filter;
          const count = status
            ? counts[status]
            : counts.PENDING + counts.APPROVED + counts.REJECTED;
          return (
            <Link
              key={key}
              href={`/admin/reviews?status=${key}`}
              aria-current={active ? 'page' : undefined}
              data-testid={`reviews-tab-${key}`}
              className={`rounded-md border px-3 py-1.5 text-body-sm ${active ? 'border-primary bg-primary text-surface' : 'border-border-control bg-surface'}`}
            >
              {status ? t(`reviews.status.${status}`) : t('reviews.all')} ({count})
            </Link>
          );
        })}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-border-subtle bg-surface p-6 text-body-sm text-text-muted">
          {t('reviews.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="review-list">
          {rows.map((r) => (
            <ReviewRow
              key={r.id}
              review={{ ...r, createdAt: r.createdAt.toISOString() }}
              dateLabel={date.format(r.createdAt)}
            />
          ))}
        </ul>
      )}
      <ReviewSettingsForm values={config} />
    </div>
  );
}
