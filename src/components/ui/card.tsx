import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** Flat card: border-subtle outline, no shadow (design-terv p5). */
export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-lg border border-border-subtle bg-surface', className)} {...rest} />
  );
}
