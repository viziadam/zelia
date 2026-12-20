import { forwardRef, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Field, controlBorder, controlClasses, type FieldProps } from './field';

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> &
  FieldProps & { selectClassName?: string };

/** Native select (best mobile UX and accessibility), styled like Input. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, hint, hideLabel, className, selectClassName, children, ...rest },
  ref,
) {
  return (
    <Field label={label} error={error} hint={hint} hideLabel={hideLabel} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <select
            ref={ref}
            id={id}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn(
              controlClasses,
              controlBorder(error),
              'appearance-none pr-10',
              selectClassName,
            )}
            {...rest}
          >
            {children}
          </select>
          <ChevronDown
            aria-hidden
            strokeWidth={1.5}
            className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-text"
          />
        </div>
      )}
    </Field>
  );
});
