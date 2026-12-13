import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export const chipClasses = (active?: boolean) =>
  cn(
    'inline-flex h-8 items-center gap-1.5 rounded-pill border px-3.5 text-body-sm whitespace-nowrap transition-colors duration-fast ease-standard',
    active
      ? 'border-primary bg-primary text-surface'
      : 'border-border-subtle bg-surface text-text hover:border-border-control',
  );

export type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  active?: boolean;
  /** Renders a trailing "x"; provide the accessible removal label ("Remove filter: Negru"). */
  removeLabel?: string;
  children: ReactNode;
};

export function Chip({
  active,
  removeLabel,
  className,
  children,
  type = 'button',
  ...rest
}: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active === undefined || removeLabel ? undefined : active}
      aria-label={removeLabel}
      className={cn(chipClasses(active), className)}
      {...rest}
    >
      {children}
      {removeLabel ? <X aria-hidden strokeWidth={1.5} className="size-3.5" /> : null}
    </button>
  );
}
