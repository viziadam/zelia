import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
  label: ReactNode;
  error?: string;
  className?: string;
};

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, error, className, ...rest },
  ref,
) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label
        htmlFor={id}
        className="flex min-h-11 cursor-pointer items-start gap-3 text-body-sm md:min-h-0"
      >
        <span className="relative mt-0.5 inline-flex size-5 shrink-0">
          <input
            ref={ref}
            id={id}
            type="checkbox"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className={cn(
              'peer size-5 cursor-pointer appearance-none rounded-sm border bg-surface transition-colors duration-fast',
              'checked:border-primary checked:bg-primary',
              error ? 'border-error' : 'border-border-control',
            )}
            {...rest}
          />
          <Check
            aria-hidden
            strokeWidth={2}
            className="pointer-events-none absolute inset-0 m-auto size-3.5 text-surface opacity-0 peer-checked:opacity-100"
          />
        </span>
        <span>{label}</span>
      </label>
      {error ? (
        <p id={`${id}-error`} className="text-caption text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
});
