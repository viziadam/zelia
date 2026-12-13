export type Locale = 'ro' | 'hu' | 'en';

/** Amounts are integers: bani (1 RON = 100 bani). Floats are never used for money. */
export type Bani = number;

const FORMAT: Record<Locale, { group: string; decimal: string; prefix: string; suffix: string }> = {
  ro: { group: '.', decimal: ',', prefix: '', suffix: ' lei' },
  hu: { group: ' ', decimal: ',', prefix: '', suffix: ' lej' },
  en: { group: ',', decimal: '.', prefix: 'RON ', suffix: '' },
};

function assertInteger(n: number): void {
  if (!Number.isInteger(n)) throw new Error(`Money must be an integer, got ${n}`);
}

/** 124999 -> "1.249,99 lei" (ro), "1 249,99 lej" (hu), "RON 1,249.99" (en). */
export function formatMoney(bani: Bani, locale: Locale): string {
  assertInteger(bani);
  const f = FORMAT[locale];
  const negative = bani < 0;
  const abs = Math.abs(bani);
  const whole = Math.floor(abs / 100).toString();
  const cents = (abs % 100).toString().padStart(2, '0');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, f.group);
  return `${negative ? '-' : ''}${f.prefix}${grouped}${f.decimal}${cents}${f.suffix}`;
}

/** Discount percentage between a regular and a current price, rounded to a whole percent. */
export function discountPercent(regular: Bani, current: Bani): number {
  assertInteger(regular);
  assertInteger(current);
  if (regular <= 0 || current >= regular) return 0;
  return Math.round(((regular - current) * 100) / regular);
}
