'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

type Props = {
  /** Whole-lei bounds of the category. */
  min: number;
  max: number;
  valueMin: number | null;
  valueMax: number | null;
  /** Called with `null` for an end that sits on its bound (= no filter). */
  onCommit: (min: number | null, max: number | null) => void;
};

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** Slider + number fields. Local state while editing, committed on release / blur / Enter. */
export function PriceRange({ min, max, valueMin, valueMax, onCommit }: Props) {
  const t = useTranslations('catalog.filters');
  const [lo, setLo] = useState(valueMin ?? min);
  const [hi, setHi] = useState(valueMax ?? max);

  // The parent remounts this component (key) when the URL changes from outside.
  const commit = (nextLo = lo, nextHi = hi) => {
    const a = clamp(Math.min(nextLo, nextHi), min, max);
    const b = clamp(Math.max(nextLo, nextHi), min, max);
    setLo(a);
    setHi(b);
    onCommit(a <= min ? null : a, b >= max ? null : b);
  };

  const span = Math.max(1, max - min);
  const left = ((lo - min) / span) * 100;
  const right = ((hi - min) / span) * 100;
  const disabled = max <= min;

  const field = (value: number, set: (n: number) => void, label: string) => (
    <label className="flex flex-1 flex-col gap-1 text-caption text-text-muted">
      {label}
      <span className="flex h-10 items-center gap-1 rounded-md border border-border-control bg-surface px-3 text-body-sm text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          onChange={(e) => set(Number(e.target.value) || 0)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          className="w-full min-w-0 bg-transparent tabular-nums outline-none"
        />
        <span aria-hidden className="text-text-muted">
          {t('priceUnit')}
        </span>
      </span>
    </label>
  );

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t('priceRange')}>
      <div className="range-dual relative h-6">
        <div
          aria-hidden
          className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-pill bg-border-subtle"
        />
        <div
          aria-hidden
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-pill bg-primary"
          style={{ left: `${left}%`, right: `${100 - right}%` }}
        />
        <input
          type="range"
          aria-label={t('priceMinSlider')}
          min={min}
          max={max}
          value={lo}
          disabled={disabled}
          onChange={(e) => setLo(Math.min(Number(e.target.value), hi))}
          onPointerUp={() => commit()}
          onKeyUp={() => commit()}
        />
        <input
          type="range"
          aria-label={t('priceMaxSlider')}
          min={min}
          max={max}
          value={hi}
          disabled={disabled}
          onChange={(e) => setHi(Math.max(Number(e.target.value), lo))}
          onPointerUp={() => commit()}
          onKeyUp={() => commit()}
        />
      </div>
      <div className="flex items-end gap-3">
        {field(lo, setLo, t('priceMin'))}
        {field(hi, setHi, t('priceMax'))}
      </div>
    </div>
  );
}
