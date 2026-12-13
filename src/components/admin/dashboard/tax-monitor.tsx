import type { TaxLevel, TaxMonitorItem } from '@/domain/dashboard';
import { percentText, wholeAmount } from './format';

const BAR: Record<TaxLevel, string> = {
  ok: 'bg-success',
  warn: 'bg-warning',
  danger: 'bg-error',
  unknown: 'bg-border-control',
};

export type TaxMonitorLabels = {
  item: (key: TaxMonitorItem['key']) => string;
  level: (level: TaxLevel) => string;
  of: (amount: string, limit: string) => string;
};

/** One row per limit: the amount against the limit, a bar capped at 100 % and the level as text. */
export function TaxMonitor({
  items,
  locale,
  labels,
}: {
  items: TaxMonitorItem[];
  locale: string;
  labels: TaxMonitorLabels;
}) {
  return (
    <ul className="flex flex-col gap-4" data-testid="tax-monitor">
      {items.map((i) => {
        const width = i.percentTenths === null ? 0 : Math.min(100, i.percentTenths / 10);
        return (
          <li key={i.key} className="flex flex-col gap-1.5" data-testid={`tax-${i.key}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="text-body-sm font-medium">{labels.item(i.key)}</span>
              <span className="text-body-sm text-text-muted">
                {i.amount === null
                  ? '–'
                  : labels.of(
                      wholeAmount(i.amount, i.currency, locale),
                      wholeAmount(i.limit, i.currency, locale),
                    )}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={labels.item(i.key)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(width)}
              aria-valuetext={
                i.percentTenths === null
                  ? labels.level('unknown')
                  : `${percentText(i.percentTenths, locale)} – ${labels.level(i.level)}`
              }
              className="h-2.5 w-full overflow-hidden rounded-full bg-surface-sand"
            >
              <div className={`h-full ${BAR[i.level]}`} style={{ width: `${width}%` }} />
            </div>
            <span
              className="text-caption text-text-muted"
              data-testid={`tax-${i.key}-level`}
              data-level={i.level}
            >
              {i.percentTenths === null ? '' : `${percentText(i.percentTenths, locale)} · `}
              {labels.level(i.level)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
