import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'sale' | 'new' | 'low-stock' | 'info';

const variants: Record<BadgeVariant, string> = {
  sale: 'bg-accent-clay text-surface',
  new: 'bg-primary text-surface',
  'low-stock': 'bg-accent-clay-soft text-accent-clay-text',
  info: 'bg-accent-pine-soft text-accent-pine',
};

export function Badge({
  variant = 'info',
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-sm px-2 text-caption font-semibold whitespace-nowrap',
        variants[variant],
        className,
      )}
      {...rest}
    />
  );
}
