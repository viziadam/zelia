import { getFormatter, getTranslations } from 'next-intl/server';
import { Rating } from '@/components/shop/rating';
import { Stars } from '@/components/ui/stars';
import type { PublicReview } from '@/server/reviews';
import type { RatingSummary } from '@/domain/review';

/** The reviews block of a product page: average, distribution, the approved reviews and the shop's replies. */
export async function ProductReviews({
  summary,
  reviews,
}: {
  summary: RatingSummary;
  reviews: PublicReview[];
}) {
  const t = await getTranslations('reviews');
  const format = await getFormatter();
  const average = format.number(summary.average, { maximumFractionDigits: 1 });
  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="container-shop scroll-mt-24 pb-10"
      data-testid="reviews"
    >
      <h2 id="reviews-heading" className="mb-4 text-h3">
        {t('title')}
      </h2>
      {summary.count === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <div className="grid gap-8 md:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            <p className="text-h2 tabular-nums" data-testid="reviews-average">
              {average}
            </p>
            <Stars
              value={summary.average}
              size="lg"
              label={t('ratingLabel', { average, count: summary.count })}
            />
            <p className="text-body-sm text-text-muted">{t('summary', { count: summary.count })}</p>
            <ul className="mt-2 flex flex-col gap-1" aria-label={t('title')}>
              {[5, 4, 3, 2, 1].map((stars) => {
                const n = summary.distribution[stars - 1]!;
                return (
                  <li
                    key={stars}
                    className="flex items-center gap-2 text-caption text-text-muted"
                    aria-label={t('distribution', { count: n, stars })}
                  >
                    <span className="w-3 tabular-nums">{stars}</span>
                    <span
                      className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sand"
                      aria-hidden
                    >
                      <span
                        className="block h-full bg-accent-clay"
                        style={{ width: `${(n / summary.count) * 100}%` }}
                      />
                    </span>
                    <span className="w-5 text-right tabular-nums">{n}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul className="flex flex-col divide-y divide-border-subtle" data-testid="review-list">
            {reviews.map((r) => (
              <li key={r.id} className="flex flex-col gap-1.5 py-5 first:pt-0">
                <Rating rating={{ average: r.rating, count: 1 }} size="md" showCount={false} />
                {r.title ? <h3 className="text-body font-semibold">{r.title}</h3> : null}
                <p className="whitespace-pre-line text-body-sm">{r.body}</p>
                <p className="text-caption text-text-muted">
                  {r.author} · {format.dateTime(r.createdAt, { dateStyle: 'medium' })}
                </p>
                {r.reply ? (
                  <div className="mt-2 rounded-md bg-surface-sand p-3 text-body-sm">
                    <p className="text-caption font-semibold text-text-muted">{t('shopReply')}</p>
                    <p className="whitespace-pre-line">{r.reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-6 text-caption text-text-muted">{t('verifiedNote')}</p>
    </section>
  );
}
