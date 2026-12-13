import { parseBani } from './product-form';
import type { Bani } from './money';

/**
 * Cart-value (volume) discount, SPEC 5.7 step 2. The goods total after sale prices is compared with
 * the tiers; the highest tier that is reached gives its percentage off the whole goods total.
 */
export type VolumeTier = { minCartBani: Bani; percentBps: number; enabled: boolean };

export const MAX_TIERS = 10;

/** Enabled tiers, lowest threshold first. */
export function activeTiers(tiers: readonly VolumeTier[]): VolumeTier[] {
  return tiers.filter((t) => t.enabled).sort((a, b) => a.minCartBani - b.minCartBani);
}

export function volumeDiscount(
  goodsBani: Bani,
  tiers: readonly VolumeTier[],
): { tier: VolumeTier | null; discountBani: Bani } {
  let tier: VolumeTier | null = null;
  for (const t of activeTiers(tiers)) if (goodsBani >= t.minCartBani) tier = t;
  if (!tier || goodsBani <= 0) return { tier: null, discountBani: 0 };
  return { tier, discountBani: Math.round((goodsBani * tier.percentBps) / 10_000) };
}

/** The next tier up (for "add X more to get Y%"); null at the top or without tiers. */
export function nextTier(
  goodsBani: Bani,
  tiers: readonly VolumeTier[],
): { tier: VolumeTier; remainingBani: Bani } | null {
  const next = activeTiers(tiers).find((t) => goodsBani < t.minCartBani);
  return next ? { tier: next, remainingBani: next.minCartBani - Math.max(0, goodsBani) } : null;
}

export type TierFormRow = { minCart: string; percent: string; enabled: boolean };
export type TierRowErrors = { minCart?: string; percent?: string };
export type TierFormResult =
  | { ok: true; tiers: VolumeTier[] }
  | { ok: false; rowErrors: TierRowErrors[]; code?: 'too_many' | 'duplicate' };

/** Rows from the admin form: blank rows are dropped, the rest must be valid and have distinct thresholds. */
export function validateTierForm(rows: readonly TierFormRow[]): TierFormResult {
  const filled = rows.filter((r) => r.minCart.trim() || r.percent.trim());
  if (filled.length > MAX_TIERS) return { ok: false, rowErrors: [], code: 'too_many' };
  const rowErrors: TierRowErrors[] = filled.map(() => ({}));
  const tiers: VolumeTier[] = [];
  filled.forEach((r, i) => {
    const min = parseBani(r.minCart);
    if (!r.minCart.trim()) rowErrors[i]!.minCart = 'required';
    else if (min === null) rowErrors[i]!.minCart = 'invalid';
    else if (min <= 0) rowErrors[i]!.minCart = 'out_of_range';
    const raw = r.percent.trim().replace(',', '.');
    let bps = 0;
    if (!raw) rowErrors[i]!.percent = 'required';
    else if (!/^\d{1,2}(\.\d{1,2})?$/.test(raw)) rowErrors[i]!.percent = 'invalid';
    else {
      bps = Math.round(Number(raw) * 100);
      if (bps < 1 || bps > 5000) rowErrors[i]!.percent = 'out_of_range';
    }
    if (!rowErrors[i]!.minCart && !rowErrors[i]!.percent)
      tiers.push({ minCartBani: min!, percentBps: bps, enabled: r.enabled });
  });
  if (rowErrors.some((e) => e.minCart || e.percent)) return { ok: false, rowErrors };
  if (new Set(tiers.map((t) => t.minCartBani)).size !== tiers.length)
    return { ok: false, rowErrors, code: 'duplicate' };
  return { ok: true, tiers: tiers.sort((a, b) => a.minCartBani - b.minCartBani) };
}
