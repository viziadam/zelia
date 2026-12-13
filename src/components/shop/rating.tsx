import { useLocale, useTranslations } from 'next-intl';
import { Stars } from '@/components/ui/stars';

/** Stars with the average and the number of reviews; nothing at all when there are none. */
export function Rating({
  rating,
  size = 'sm',
  showCount = true,
}: {
  rating: { average: number; count: number } | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  showCount?: boolean;
}) {
  const t = useTranslations('reviews');
  const locale = useLocale();
  if (!rating || rating.count <= 0) return null;
  const average = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    rating.average,
  );
  return (
    <span className="inline-flex items-center gap-1.5" data-testid="rating">
      <Stars
        value={rating.average}
        size={size}
        label={t('ratingLabel', { average, count: rating.count })}
      />
      {showCount ? (
        <span className="text-caption text-text-muted" aria-hidden>
          ({rating.count})
        </span>
      ) : null}
    </span>
  );
}
