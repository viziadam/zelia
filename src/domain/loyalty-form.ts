/** Admin form for the loyalty program settings (SPEC 5.8): typed text in, a validated config out. */
import type { LoyaltyConfig } from './loyalty';
import { formatBaniInput, parseBani } from './product-form';

export type LoyaltyFormInput = {
  enabled: boolean;
  /** Percent of the paid total, e.g. "2" or "2,5". */
  earnPercent: string;
  /** What one point is worth in lei, e.g. "0,10". */
  pointValue: string;
  minRedeemPoints: string;
  /** Percent of the goods that may be paid with points. */
  maxRedeemPercent: string;
  holdDays: string;
  expiryMonths: string;
  registrationBonus: string;
};

const wholeNumber = (raw: string, min: number, max: number): number | null => {
  const s = raw.trim();
  if (!/^\d{1,7}$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
};

export function validateLoyaltyForm(i: LoyaltyFormInput): {
  errors: Record<string, string>;
  data: LoyaltyConfig | null;
} {
  const errors: Record<string, string> = {};
  const earn = parseBani(i.earnPercent);
  if (earn === null) errors.earnPercent = 'invalid';
  else if (earn > 10_000) errors.earnPercent = 'out_of_range';
  const value = parseBani(i.pointValue);
  if (value === null) errors.pointValue = 'invalid';
  else if (value < 1 || value > 10_000) errors.pointValue = 'out_of_range';
  const maxRedeem = parseBani(i.maxRedeemPercent);
  if (maxRedeem === null) errors.maxRedeemPercent = 'invalid';
  else if (maxRedeem > 10_000) errors.maxRedeemPercent = 'out_of_range';
  const fields = [
    ['minRedeemPoints', 1, 1_000_000],
    ['holdDays', 0, 365],
    ['expiryMonths', 0, 120],
    ['registrationBonus', 0, 100_000],
  ] as const;
  const ints: Record<string, number> = {};
  for (const [key, min, max] of fields) {
    const n = wholeNumber(i[key], min, max);
    if (n === null) errors[key] = /^\d{1,7}$/.test(i[key].trim()) ? 'out_of_range' : 'invalid';
    else ints[key] = n;
  }
  if (Object.keys(errors).length > 0) return { errors, data: null };
  return {
    errors,
    data: {
      enabled: i.enabled,
      earnBps: earn!,
      pointValueBani: value!,
      minRedeemPoints: ints.minRedeemPoints!,
      maxRedeemBps: maxRedeem!,
      holdDays: ints.holdDays!,
      expiryMonths: ints.expiryMonths!,
      registrationBonus: ints.registrationBonus!,
    },
  };
}

export function loyaltyFormFrom(cfg: LoyaltyConfig): LoyaltyFormInput {
  return {
    enabled: cfg.enabled,
    earnPercent: formatBaniInput(cfg.earnBps).replace(/,00$/, ''),
    pointValue: formatBaniInput(cfg.pointValueBani),
    minRedeemPoints: String(cfg.minRedeemPoints),
    maxRedeemPercent: formatBaniInput(cfg.maxRedeemBps).replace(/,00$/, ''),
    holdDays: String(cfg.holdDays),
    expiryMonths: String(cfg.expiryMonths),
    registrationBonus: String(cfg.registrationBonus),
  };
}
