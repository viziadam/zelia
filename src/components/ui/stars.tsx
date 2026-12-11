import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Five stars filled to `value` (0–5, fractions allowed). The accessible name is `label`;
 * the stars themselves are decorative. Colours come from the theme tokens.
 */
export function Stars({
  value,
  label,
  size = 'md',
  className,
}: {
  value: number;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const px = { sm: 'size-3.5', md: 'size-4', lg: 'size-5' }[size];
  const pct = Math.max(0, Math.min(5, value)) * 20;
  const row = (filled: boolean) => (
    <span aria-hidden className="flex">
      {[0, 1, 2, 3, 4].map((i) => (
        <Star
          key={i}
          strokeWidth={1.5}
          className={cn(px, 'shrink-0', filled ? 'fill-current' : 'text-border-control')}
        />
      ))}
    </span>
  );
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('relative inline-flex text-accent-clay', className)}
    >
      {row(false)}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${pct}%` }}>
        {row(true)}
      </span>
    </span>
  );
}
