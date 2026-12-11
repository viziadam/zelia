'use client';

import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui';
import {
  costBani,
  marginPercent,
  marginWarning,
  priceFromMargin,
  type Rounding,
} from '@/domain/margin';
import { formatMoney } from '@/domain/money';
import { formatBaniInput, parseBani } from '@/domain/product-form';

export type PricingConfig = {
  marginPercent: number;
  minMarginPercent: number;
  rounding: Rounding;
  costBasis: 'net' | 'gross';
  rateMicro: number;
};

/** Live margin / suggested price from the supplier price in HUF; pure presentation over the margin domain. */
export function MarginCalculator({
  pricing,
  price,
  net,
  gross,
  marginOverride,
  minMarginOverride,
  onUsePrice,
}: {
  pricing: PricingConfig;
  price: string;
  net: string;
  gross: string;
  marginOverride: string;
  minMarginOverride: string;
  onUsePrice: (value: string) => void;
}) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const huf = Number((pricing.costBasis === 'net' ? net : gross).trim());
  const hasHuf = Number.isInteger(huf) && huf > 0;
  const cost = hasHuf ? costBani(huf, pricing.rateMicro) : null;
  const target = marginOverride.trim() !== '' ? Number(marginOverride) : pricing.marginPercent;
  const min =
    minMarginOverride.trim() !== '' ? Number(minMarginOverride) : pricing.minMarginPercent;
  const priceBani = parseBani(price);
  const margin = priceBani != null ? marginPercent(priceBani, cost) : null;
  const warning = marginWarning(margin, min);
  const suggested =
    cost != null && Number.isFinite(target) && target >= 0 && target < 100
      ? priceFromMargin(cost, target, pricing.rounding)
      : null;
  const rate = ((pricing.rateMicro * 1000) / 1_000_000).toLocaleString(locale, {
    maximumFractionDigits: 3,
  });
  return (
    <section
      aria-label={t('products.margin.title')}
      className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface-sand p-4"
    >
      <h3 className="text-h5">{t('products.margin.title')}</h3>
      {cost == null ? (
        <p className="text-body-sm text-text-muted">{t('products.margin.noCost')}</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-sm">
          <dt className="text-text-muted">{t('products.margin.cost')}</dt>
          <dd className="tabular-nums" data-testid="margin-cost">
            {formatMoney(cost, locale)}
          </dd>
          <dt className="text-text-muted">{t('products.margin.margin')}</dt>
          <dd className="tabular-nums" data-testid="margin-value">
            {margin == null
              ? '–'
              : `${margin.toLocaleString(locale, { maximumFractionDigits: 1 })}%`}
          </dd>
        </dl>
      )}
      <p className="text-caption text-text-muted">
        {t('products.margin.costBasis', {
          basis: t(
            pricing.costBasis === 'net' ? 'products.margin.basisNet' : 'products.margin.basisGross',
          ),
        })}
        {' · '}
        {t('products.margin.rate', { rate })}
        {' · '}
        {t('products.margin.target', { pct: target })}
      </p>
      {warning ? (
        <p role="alert" className="text-body-sm font-medium text-error">
          {warning === 'loss'
            ? t('products.margin.loss')
            : t('products.margin.belowMinimum', { min })}
        </p>
      ) : null}
      {suggested != null ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-body-sm font-medium" data-testid="margin-suggested">
            {t('products.margin.suggest', { price: formatMoney(suggested, locale) })}
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onUsePrice(formatBaniInput(suggested))}
          >
            {t('products.margin.use')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
