import { describe, expect, it } from 'vitest';
import {
  emptyPromotionForm,
  localInputToUtc,
  parseList,
  utcToLocalInput,
  validatePromotionForm,
  type PromotionFormInput,
} from './promotion-form';

const TZ = 'Europe/Bucharest';
const base = (over: Partial<PromotionFormInput> = {}): PromotionFormInput => ({
  ...emptyPromotionForm(),
  nameRo: 'Black Friday',
  type: 'PERCENT',
  value: '20',
  startsAt: '2026-11-27T00:00',
  endsAt: '2026-11-30T23:59',
  skus: 'LINA-NEG',
  ...over,
});

describe('local time <-> UTC (Europe/Bucharest)', () => {
  it('converts winter (UTC+2) and summer (UTC+3) times', () => {
    expect(localInputToUtc('2026-12-10T09:00', TZ)?.toISOString()).toBe('2026-12-10T07:00:00.000Z');
    expect(localInputToUtc('2026-07-10T09:00', TZ)?.toISOString()).toBe('2026-07-10T06:00:00.000Z');
  });
  it('round-trips for the edit form', () => {
    const d = localInputToUtc('2026-12-10T09:30', TZ)!;
    expect(utcToLocalInput(d, TZ)).toBe('2026-12-10T09:30');
  });
  it('rejects malformed input', () => {
    expect(localInputToUtc('', TZ)).toBeNull();
    expect(localInputToUtc('2026-13-40T99:99', TZ)).toBeNull();
    expect(localInputToUtc('tomorrow', TZ)).toBeNull();
  });
});

describe('parseList', () => {
  it('splits on whitespace, commas and semicolons and removes duplicates', () => {
    expect(parseList('A1, B2;C3\nA1  d4')).toEqual(['A1', 'B2', 'C3', 'd4']);
    expect(parseList('  ')).toEqual([]);
  });
});

describe('validatePromotionForm', () => {
  it('accepts a percentage promotion and converts to basis points and UTC', () => {
    const r = validatePromotionForm(base(), TZ);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({
      type: 'PERCENT',
      value: 2000,
      names: { ro: 'Black Friday', hu: null, en: null },
      skus: ['LINA-NEG'],
      showCountdown: true,
    });
    expect(r.data!.startsAt.toISOString()).toBe('2026-11-26T22:00:00.000Z');
    expect(r.data!.endsAt?.toISOString()).toBe('2026-11-30T21:59:00.000Z');
  });
  it('accepts a fixed price in lei and converts to bani', () => {
    const r = validatePromotionForm(base({ type: 'FIXED_PRICE', value: '199,99' }), TZ);
    expect(r.data).toMatchObject({ type: 'FIXED_PRICE', value: 19999 });
  });
  it('allows no end date', () => {
    expect(validatePromotionForm(base({ endsAt: '' }), TZ).data?.endsAt).toBeNull();
  });
  it('rejects bad values', () => {
    const e = (o: Partial<PromotionFormInput>) => validatePromotionForm(base(o), TZ).errors;
    expect(e({ nameRo: ' ' }).nameRo).toBe('required');
    expect(e({ nameRo: 'x'.repeat(121) }).nameRo).toBe('too_long');
    expect(e({ badgeHu: 'x'.repeat(31) }).badgeHu).toBe('too_long');
    expect(e({ value: '' }).value).toBe('required');
    expect(e({ value: '0' }).value).toBe('out_of_range');
    expect(e({ value: '95,5' }).value).toBe('out_of_range');
    expect(e({ value: 'abc' }).value).toBe('invalid');
    expect(e({ type: 'FIXED_PRICE', value: '0' }).value).toBe('out_of_range');
    expect(e({ startsAt: '' }).startsAt).toBe('required');
    expect(e({ startsAt: 'x' }).startsAt).toBe('invalid');
    expect(e({ endsAt: '2026-11-26T23:00' }).endsAt).toBe('end_before_start');
    expect(e({ endsAt: '2026-11-27T00:00' }).endsAt).toBe('end_before_start');
  });
  it('needs at least one target', () => {
    const r = validatePromotionForm(base({ skus: '', categories: [], groups: '' }), TZ);
    expect(r.errors.skus).toBe('no_targets');
    expect(validatePromotionForm(base({ skus: '', categories: ['bags'] }), TZ).errors).toEqual({});
    expect(validatePromotionForm(base({ skus: '', groups: 'LINA' }), TZ).data?.groups).toEqual([
      'LINA',
    ]);
  });
});
