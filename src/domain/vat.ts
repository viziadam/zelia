import type { Bani } from './money';

/** VAT presentation per mode (SPEC 8.2). The mode and rate come from settings; orders snapshot them. */
export type VatMode = 'HU_SUBJECT_EXEMPT' | 'EU_SME_CROSS_BORDER' | 'OSS_RO_21';

export type VatDisplay = {
  /** Whether the shown price already contains VAT. */
  priceIncludesVat: boolean;
  noteKey: 'exempt' | 'smeCrossBorder' | 'ossIncluded';
  rateBps: number;
};

export function vatDisplay(mode: VatMode, rateBps: number): VatDisplay {
  switch (mode) {
    case 'OSS_RO_21':
      return { priceIncludesVat: true, noteKey: 'ossIncluded', rateBps };
    case 'EU_SME_CROSS_BORDER':
      return { priceIncludesVat: false, noteKey: 'smeCrossBorder', rateBps };
    default:
      return { priceIncludesVat: false, noteKey: 'exempt', rateBps };
  }
}

export const isVatMode = (v: unknown): v is VatMode =>
  v === 'HU_SUBJECT_EXEMPT' || v === 'EU_SME_CROSS_BORDER' || v === 'OSS_RO_21';

/** "21" / "9.5" for a rate in basis points. */
export const formatRatePercent = (rateBps: number): string =>
  String(Number.isInteger(rateBps / 100) ? rateBps / 100 : (rateBps / 100).toFixed(1));

/** Decimal RON string for structured data ("219.99"), built from integer bani without float math. */
export function baniToDecimalString(bani: Bani): string {
  const sign = bani < 0 ? '-' : '';
  const abs = Math.abs(bani);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * VAT contained in a gross amount, in bani. Only OSS mode shows VAT-inclusive prices; in the other
 * modes the seller charges no VAT. Integer math, rounded half up: gross × rate / (10000 + rate).
 */
export function vatIncludedBani(mode: VatMode, rateBps: number, grossBani: Bani): Bani {
  if (mode !== 'OSS_RO_21' || grossBani <= 0 || rateBps <= 0) return 0;
  const denominator = 10_000 + rateBps;
  return Math.floor((grossBani * rateBps * 2 + denominator) / (denominator * 2));
}
