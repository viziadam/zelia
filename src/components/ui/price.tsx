import { discountPercent, formatMoney, type Bani, type Locale } from '@/domain/money';
import { cn } from '@/lib/cn';

type Props = {
  amount: Bani;
  /** Regular price shown struck through next to a sale price. */
  compareAt?: Bani | null;
  locale: Locale;
  size?: 'card' | 'pdp';
  className?: string;
};

/** Price in bani -> formatted string. Sale prices use the clay accent, old price is struck through. */
export function Price({ amount, compareAt, locale, size = 'card', className }: Props) {
  const onSale = compareAt != null && compareAt > amount;
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2', className)}>
      <span
        className={cn(
          size === 'pdp' ? 'text-price-pdp' : 'text-price',
          onSale ? 'text-accent-clay' : 'text-text',
        )}
      >
        {formatMoney(amount, locale)}
      </span>
      {onSale ? (
        <s
          className={cn(
            'tabular-nums text-text-muted',
            size === 'pdp' ? 'text-body' : 'text-caption',
          )}
        >
          {formatMoney(compareAt, locale)}
        </s>
      ) : null}
    </span>
  );
}

export { discountPercent };
