'use client';

import { Input } from '@/components/ui';
import { textarea } from '@/components/admin/settings/form-kit';
import { LOCALES3, type L3Text, type Loc } from '@/domain/home-block-form';

const LABEL: Record<Loc, string> = { ro: 'RO', hu: 'HU', en: 'EN' };

/** One text in the three shop languages, side by side (Romanian first, the others fall back to it). */
export function L3Field({
  label,
  value,
  onChange,
  error,
  multiline,
  max,
}: {
  label: string;
  value: L3Text;
  onChange: (next: L3Text) => void;
  error: (l: Loc) => string | undefined;
  multiline?: boolean;
  max?: number;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {LOCALES3.map((l) => {
        const common = {
          value: value[l] ?? '',
          onChange: (e: { target: { value: string } }) =>
            onChange({ ...value, [l]: e.target.value }),
        };
        return multiline ? (
          <label key={l} className="flex flex-col gap-1.5 text-body-sm">
            <span className="font-medium">{`${label} (${LABEL[l]})`}</span>
            <textarea
              {...common}
              rows={3}
              maxLength={max}
              className={textarea}
              aria-invalid={error(l) ? true : undefined}
            />
            {error(l) ? <span className="text-caption text-error">{error(l)}</span> : null}
          </label>
        ) : (
          <Input
            key={l}
            label={`${label} (${LABEL[l]})`}
            {...common}
            maxLength={max}
            error={error(l)}
          />
        );
      })}
    </div>
  );
}
