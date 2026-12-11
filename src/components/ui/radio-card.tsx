import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type RadioCardProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned (price, fee). */
  aside?: ReactNode;
};

/** A selectable option rendered as a bordered card; a native radio input keeps the keyboard behaviour. */
export function RadioCard({ title, description, aside, ...rest }: RadioCardProps) {
  return (
    <label
      className={cn(
        'flex min-h-14 cursor-pointer items-start gap-3 rounded-md border border-border-control bg-surface p-4',
        'has-[:checked]:border-primary has-[:checked]:bg-surface-sand has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
      )}
    >
      <input type="radio" className="mt-1 size-4 shrink-0 accent-primary" {...rest} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-medium">{title}</span>
        {description ? <span className="text-body-sm text-text-muted">{description}</span> : null}
      </span>
      {aside ? (
        <span className="shrink-0 text-body-sm font-medium tabular-nums">{aside}</span>
      ) : null}
    </label>
  );
}
