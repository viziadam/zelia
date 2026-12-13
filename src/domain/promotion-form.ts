/** Admin promotion form (SPEC 5.7): raw form strings in, clean data or field error codes out. */
import { parseBani } from './product-form';

export type PromotionFormInput = {
  nameRo: string;
  nameHu: string;
  nameEn: string;
  badgeRo: string;
  badgeHu: string;
  badgeEn: string;
  type: 'PERCENT' | 'FIXED_PRICE';
  /** Percent (PERCENT) or lei (FIXED_PRICE). */
  value: string;
  /** `datetime-local` values in the shop's time zone. */
  startsAt: string;
  endsAt: string;
  showCountdown: boolean;
  enabled: boolean;
  skus: string;
  categories: string[];
  groups: string;
};

export type PromotionData = {
  names: { ro: string; hu: string | null; en: string | null };
  badges: { ro: string | null; hu: string | null; en: string | null };
  type: 'PERCENT' | 'FIXED_PRICE';
  value: number;
  startsAt: Date;
  endsAt: Date | null;
  showCountdown: boolean;
  enabled: boolean;
  skus: string[];
  categoryKeys: string[];
  groups: string[];
};

export type PromotionErrors = Partial<Record<keyof PromotionFormInput, string>>;

export const emptyPromotionForm = (): PromotionFormInput => ({
  nameRo: '',
  nameHu: '',
  nameEn: '',
  badgeRo: '',
  badgeHu: '',
  badgeEn: '',
  type: 'PERCENT',
  value: '',
  startsAt: '',
  endsAt: '',
  showCountdown: true,
  enabled: true,
  skus: '',
  categories: [],
  groups: '',
});

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Offset (ms) of `timeZone` from UTC at the instant `at`. */
function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** "2026-12-10T09:00" in `timeZone` -> the UTC instant; null when malformed. */
export function localInputToUtc(local: string, timeZone: string): Date | null {
  const m = LOCAL.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(naive);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;
  // Two passes handle the offset changing between the guess and the real instant (DST).
  let utc = naive - zoneOffsetMs(new Date(naive), timeZone);
  utc = naive - zoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

/** The UTC instant as a `datetime-local` value in `timeZone` (for the edit form). */
export function utcToLocalInput(date: Date, timeZone: string): string {
  const shifted = new Date(date.getTime() + zoneOffsetMs(date, timeZone));
  return shifted.toISOString().slice(0, 16);
}

/** Splits "A1, B2;C3\n..." into unique tokens (order kept). */
export function parseList(raw: string): string[] {
  return [...new Set(raw.split(/[\s,;]+/).filter(Boolean))];
}

export function validatePromotionForm(
  i: PromotionFormInput,
  timeZone: string,
): { errors: PromotionErrors; data: PromotionData | null } {
  const errors: PromotionErrors = {};
  const text = (field: keyof PromotionFormInput, raw: string, max: number, required = false) => {
    const v = raw.trim();
    if (!v) {
      if (required) errors[field] = 'required';
      return '';
    }
    if (v.length > max) errors[field] = 'too_long';
    return v;
  };
  const nameRo = text('nameRo', i.nameRo, 120, true);
  const nameHu = text('nameHu', i.nameHu, 120);
  const nameEn = text('nameEn', i.nameEn, 120);
  const badgeRo = text('badgeRo', i.badgeRo, 30);
  const badgeHu = text('badgeHu', i.badgeHu, 30);
  const badgeEn = text('badgeEn', i.badgeEn, 30);

  const type = i.type === 'FIXED_PRICE' ? 'FIXED_PRICE' : 'PERCENT';
  let value = 0;
  const rawValue = i.value.trim().replace(',', '.');
  if (!rawValue) errors.value = 'required';
  else if (type === 'PERCENT') {
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(rawValue)) errors.value = 'invalid';
    else {
      const pct = Number(rawValue);
      if (pct < 1 || pct > 95) errors.value = 'out_of_range';
      else value = Math.round(pct * 100);
    }
  } else {
    const bani = parseBani(i.value);
    if (bani === null) errors.value = 'invalid';
    else if (bani <= 0) errors.value = 'out_of_range';
    else value = bani;
  }

  let startsAt: Date | null = null;
  if (!i.startsAt.trim()) errors.startsAt = 'required';
  else {
    startsAt = localInputToUtc(i.startsAt, timeZone);
    if (!startsAt) errors.startsAt = 'invalid';
  }
  let endsAt: Date | null = null;
  if (i.endsAt.trim()) {
    endsAt = localInputToUtc(i.endsAt, timeZone);
    if (!endsAt) errors.endsAt = 'invalid';
    else if (startsAt && endsAt.getTime() <= startsAt.getTime()) errors.endsAt = 'end_before_start';
  }

  const skus = parseList(i.skus);
  const groups = parseList(i.groups);
  const categoryKeys = [...new Set(i.categories.filter(Boolean))];
  if (skus.length > 200) errors.skus = 'too_long';
  else if (skus.length + groups.length + categoryKeys.length === 0) errors.skus = 'no_targets';

  if (Object.keys(errors).length > 0 || !startsAt) return { errors, data: null };
  return {
    errors,
    data: {
      names: { ro: nameRo, hu: nameHu || null, en: nameEn || null },
      badges: { ro: badgeRo || null, hu: badgeHu || null, en: badgeEn || null },
      type,
      value,
      startsAt,
      endsAt,
      showCountdown: i.showCountdown,
      enabled: i.enabled,
      skus,
      categoryKeys,
      groups,
    },
  };
}
