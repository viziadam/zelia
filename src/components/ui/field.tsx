import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export const controlClasses =
  'h-11 w-full rounded-md border bg-surface px-3 text-body text-text placeholder:text-text-muted ' +
  'transition-colors duration-fast ease-standard disabled:bg-surface-sand disabled:text-text-muted';

export function controlBorder(error?: string): string {
  return error ? 'border-error' : 'border-border-control';
}

export type FieldProps = {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
};

/** Label + control + hint/error wiring shared by Input and Select. */
export function Field({
  label,
  error,
  hint,
  className,
  children,
}: FieldProps & {
  children: (a: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-body-sm font-medium text-text">
        {label}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={`${id}-error`} className="text-caption text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-caption text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
