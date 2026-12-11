/** Admin coupon form (SPEC 5.7): raw form strings in, clean data or field error codes out. */
import { normalizeCouponCode, type CouponType } from './coupon';
import { localInputToUtc, parseList } from './promotion-form';
import { parseBani } from './product-form';

export type CouponFormInput = {
  code: string;
  type: CouponType;
  /** Percent (PERCENT) or lei (FIXED); ignored for FREE_SHIPPING. */
  value: string;
  /** Lei. */
  minCart: string;
  /** `datetime-local` values in the shop's time zone; empty = no limit. */
  startsAt: string;
  endsAt: string;
  maxRedemptions: string;
  maxPerCustomer: string;
  combinable: boolean;
  enabled: boolean;
  descriptionRo: string;
  descriptionHu: string;
  descriptionEn: string;
  skus: string;
  categories: string[];
};

export type CouponData = {
  code: string;
  type: CouponType;
  value: number;
  minCartBani: number;
  startsAt: Date | null;
  endsAt: Date | null;
  maxRedemptions: number | null;
  maxPerCustomer: number | null;
  combinable: boolean;
  enabled: boolean;
  descriptions: { ro: string; hu: string | null; en: string | null };
  skus: string[];
  categoryKeys: string[];
};

export type CouponErrors = Partial<Record<keyof CouponFormInput, string>>;

export const emptyCouponForm = (): CouponFormInput => ({
  code: '',
  type: 'PERCENT',
  value: '',
  minCart: '',
  startsAt: '',
  endsAt: '',
  maxRedemptions: '',
  maxPerCustomer: '',
  combinable: false,
  enabled: true,
  descriptionRo: '',
  descriptionHu: '',
  descriptionEn: '',
  skus: '',
  categories: [],
});

const TYPES: readonly CouponType[] = ['PERCENT', 'FIXED', 'FREE_SHIPPING'];

export function validateCouponForm(
  i: CouponFormInput,
  timeZone: string,
): { errors: CouponErrors; data: CouponData | null } {
  const errors: CouponErrors = {};
  const code = normalizeCouponCode(i.code);
  if (!i.code.trim()) errors.code = 'required';
  else if (!code) errors.code = 'invalid';

  const type: CouponType = TYPES.includes(i.type) ? i.type : 'PERCENT';
  let value = 0;
  if (type !== 'FREE_SHIPPING') {
    const raw = i.value.trim().replace(',', '.');
    if (!raw) errors.value = 'required';
    else if (type === 'PERCENT') {
      if (!/^\d{1,3}(\.\d{1,2})?$/.test(raw)) errors.value = 'invalid';
      else {
        const pct = Number(raw);
        if (pct < 1 || pct > 100) errors.value = 'out_of_range';
        else value = Math.round(pct * 100);
      }
    } else {
      const bani = parseBani(i.value);
      if (bani === null) errors.value = 'invalid';
      else if (bani <= 0) errors.value = 'out_of_range';
      else value = bani;
    }
  }

  let minCartBani = 0;
  if (i.minCart.trim()) {
    const bani = parseBani(i.minCart);
    if (bani === null) errors.minCart = 'invalid';
    else if (bani < 0) errors.minCart = 'out_of_range';
    else minCartBani = bani;
  }

  const date = (field: 'startsAt' | 'endsAt'): Date | null => {
    if (!i[field].trim()) return null;
    const d = localInputToUtc(i[field], timeZone);
    if (!d) errors[field] = 'invalid';
    return d;
  };
  const startsAt = date('startsAt');
  const endsAt = date('endsAt');
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime())
    errors.endsAt = 'end_before_start';

  const count = (field: 'maxRedemptions' | 'maxPerCustomer'): number | null => {
    const raw = i[field].trim();
    if (!raw) return null;
    if (!/^\d{1,7}$/.test(raw)) {
      errors[field] = 'invalid';
      return null;
    }
    const n = Number(raw);
    if (n < 1) errors[field] = 'out_of_range';
    return n;
  };
  const maxRedemptions = count('maxRedemptions');
  const maxPerCustomer = count('maxPerCustomer');

  const text = (field: 'descriptionRo' | 'descriptionHu' | 'descriptionEn', required = false) => {
    const v = i[field].trim();
    if (!v && required) errors[field] = 'required';
    else if (v.length > 160) errors[field] = 'too_long';
    return v;
  };
  const descRo = text('descriptionRo', true);
  const descHu = text('descriptionHu');
  const descEn = text('descriptionEn');

  const skus = parseList(i.skus);
  if (skus.length > 200) errors.skus = 'too_long';
  const categoryKeys = [...new Set(i.categories.filter(Boolean))];

  if (Object.keys(errors).length > 0 || !code) return { errors, data: null };
  return {
    errors,
    data: {
      code,
      type,
      value,
      minCartBani,
      startsAt,
      endsAt,
      maxRedemptions,
      maxPerCustomer,
      combinable: i.combinable,
      enabled: i.enabled,
      descriptions: { ro: descRo, hu: descHu || null, en: descEn || null },
      skus,
      categoryKeys,
    },
  };
}
