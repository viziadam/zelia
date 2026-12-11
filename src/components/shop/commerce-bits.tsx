import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type StockLevel = 'in' | 'low' | 'out';
const stockTone: Record<StockLevel, string> = {
  in: 'text-success',
  low: 'text-warning',
  out: 'text-error',
};

/** Stock state is icon + text, never color alone (design-terv p14). */
export function StockStatus({
  level,
  label,
  detail,
}: {
  level: StockLevel;
  label: string;
  detail?: string;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-body-sm">
      <span className={cn('inline-flex items-center gap-1.5 font-semibold', stockTone[level])}>
        <span aria-hidden className="inline-block size-2 rounded-pill bg-current" />
        {label}
      </span>
      {detail ? <span className="text-text-muted">· {detail}</span> : null}
    </p>
  );
}

/** Presentational countdown (units are already localized strings: "02 z", "14 h", "36 m"). */
export function CountdownChips({ caption, parts }: { caption: string; parts: string[] }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-caption text-accent-clay">
      <span>{caption}</span>
      {parts.map((p) => (
        <span
          key={p}
          className="rounded-sm bg-accent-clay-soft px-2 py-1 font-semibold tabular-nums text-accent-clay-text"
        >
          {p}
        </span>
      ))}
    </p>
  );
}

/** Free-shipping progress bar. */
export function FreeShippingBar({ message, progress }: { message: ReactNode; progress: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  return (
    <div>
      <p className="text-body-sm">{message}</p>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-2 h-1.5 overflow-hidden rounded-pill bg-surface-sand"
      >
        <div
          className="h-full rounded-pill bg-accent-pine transition-[width] duration-slow ease-standard"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export type CabinRow = { airline: string; fits: boolean; yes: string; no: string };

/** Cabin-fit checker block: green/red verdict with icon + text per airline allowance. */
export function CabinCheck({
  title,
  rows,
  footnote,
}: {
  title: string;
  rows: CabinRow[];
  footnote?: string;
}) {
  return (
    <section className="rounded-lg border border-border-subtle bg-surface p-4">
      <h4 className="text-h4">{title}</h4>
      <ul className="mt-2 divide-y divide-border-subtle">
        {rows.map((r) => (
          <li key={r.airline} className="flex items-center justify-between gap-3 py-2 text-body-sm">
            <span>{r.airline}</span>
            <span
              className={cn(
                'inline-flex items-center gap-1 font-semibold',
                r.fits ? 'text-success' : 'text-error',
              )}
            >
              {r.fits ? (
                <Check aria-hidden strokeWidth={2} className="size-4" />
              ) : (
                <X aria-hidden strokeWidth={2} className="size-4" />
              )}
              {r.fits ? r.yes : r.no}
            </span>
          </li>
        ))}
      </ul>
      {footnote ? <p className="mt-2 text-caption text-text-muted">{footnote}</p> : null}
    </section>
  );
}
