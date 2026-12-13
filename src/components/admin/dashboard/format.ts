import type { TaxMonitorItem } from '@/domain/dashboard';

const SYMBOL = { EUR: '€', RON: 'lei', HUF: 'Ft' } as const;

/** A whole-unit amount for the limit bars: EUR cents and bani to whole units, forint as they are. */
export function wholeAmount(
  amount: number,
  currency: TaxMonitorItem['currency'],
  locale: string,
): string {
  const units = currency === 'HUF' ? amount : Math.trunc(amount / 100);
  return `${new Intl.NumberFormat(locale).format(units)} ${SYMBOL[currency]}`;
}

/** 873 -> "87,3%" in the locale's decimal style. */
export function percentText(tenths: number, locale: string): string {
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(tenths / 10)}%`;
}
