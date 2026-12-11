'use client';

import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';

type Props = {
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  defaultValue?: number;
  min?: number;
  max?: number;
  onChange?: (value: number) => void;
};

export function QuantityStepper({
  label,
  decreaseLabel,
  increaseLabel,
  defaultValue = 1,
  min = 1,
  max = 99,
  onChange,
}: Props) {
  const [value, setValue] = useState(defaultValue);
  const set = (v: number) => {
    const next = Math.max(min, Math.min(max, v));
    setValue(next);
    onChange?.(next);
  };
  const btn = 'inline-flex size-11 items-center justify-center disabled:text-text-muted';
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex w-fit items-center rounded-md border border-border-control bg-surface"
    >
      <button
        type="button"
        aria-label={decreaseLabel}
        className={btn}
        disabled={value <= min}
        onClick={() => set(value - 1)}
      >
        <Minus aria-hidden strokeWidth={1.5} className="size-4" />
      </button>
      <output
        aria-live="polite"
        className="min-w-8 text-center text-body-sm font-medium tabular-nums"
      >
        {value}
      </output>
      <button
        type="button"
        aria-label={increaseLabel}
        className={btn}
        disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        <Plus aria-hidden strokeWidth={1.5} className="size-4" />
      </button>
    </div>
  );
}
