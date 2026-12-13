import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        'animate-[shop-pulse_1.6s_ease-in-out_infinite] rounded-md bg-surface-sand',
        className,
      )}
      {...rest}
    />
  );
}

/** Same footprint as ProductCard (4:5 image + three text lines) to avoid layout shift. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      <Skeleton className="aspect-[4/5] w-full rounded-lg" />
      <Skeleton className="h-3 w-12" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-5 w-20" />
    </div>
  );
}
