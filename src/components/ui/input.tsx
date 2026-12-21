import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Field, controlBorder, controlClasses, type FieldProps } from './field';

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> &
  FieldProps & { inputClassName?: string };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, hideLabel, className, inputClassName, ...rest },
  ref,
) {
  return (
    <Field label={label} error={error} hint={hint} hideLabel={hideLabel} className={className}>
      {({ id, describedBy, invalid }) => (
        <input
          ref={ref}
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(controlClasses, controlBorder(error), inputClassName)}
          {...rest}
        />
      )}
    </Field>
  );
});
