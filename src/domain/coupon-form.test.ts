import { describe, expect, it } from 'vitest';
import { emptyCouponForm, validateCouponForm, type CouponFormInput } from './coupon-form';

const TZ = 'Europe/Bucharest';
const base = (over: Partial<CouponFormInput> = {}): CouponFormInput => ({
  ...emptyCouponForm(),
  code: 'welcome10',
  value: '10',
  descriptionRo: 'Reducere de bun venit',
  ...over,
});

describe('validateCouponForm', () => {
  it('accepts a minimal percent coupon and normalizes the code', () => {
    const r = validateCouponForm(base(), TZ);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({
      code: 'WELCOME10',
      type: 'PERCENT',
      value: 1000,
      minCartBani: 0,
      startsAt: null,
      endsAt: null,
      maxRedemptions: null,
      maxPerCustomer: null,
      combinable: false,
      descriptions: { ro: 'Reducere de bun venit', hu: null, en: null },
    });
  });
  it('a fixed coupon takes lei and stores bani; the minimum cart too', () => {
    const r = validateCouponForm(base({ type: 'FIXED', value: '25,50', minCart: '150' }), TZ);
    expect(r.data).toMatchObject({ type: 'FIXED', value: 2550, minCartBani: 15_000 });
  });
  it('a free-shipping coupon needs no value', () => {
    expect(validateCouponForm(base({ type: 'FREE_SHIPPING', value: '' }), TZ).data?.value).toBe(0);
  });
  it('reports field error codes', () => {
    const r = validateCouponForm(
      base({
        code: 'x',
        value: '150',
        minCart: 'abc',
        maxRedemptions: '0',
        maxPerCustomer: '1.5',
        descriptionRo: '',
      }),
      TZ,
    );
    expect(r.data).toBeNull();
    expect(r.errors).toEqual({
      code: 'invalid',
      value: 'out_of_range',
      minCart: 'invalid',
      maxRedemptions: 'out_of_range',
      maxPerCustomer: 'invalid',
      descriptionRo: 'required',
    });
  });
  it('requires a code and a value for percent and fixed', () => {
    const r = validateCouponForm(base({ code: '', value: '' }), TZ);
    expect(r.errors).toMatchObject({ code: 'required', value: 'required' });
  });
  it('validates the window in the shop time zone and the order of the dates', () => {
    const ok = validateCouponForm(
      base({ startsAt: '2030-03-04T10:00', endsAt: '2030-03-05T10:00' }),
      TZ,
    );
    expect(ok.data?.startsAt?.toISOString()).toBe('2030-03-04T08:00:00.000Z');
    expect(
      validateCouponForm(base({ startsAt: '2030-03-05T10:00', endsAt: '2030-03-04T10:00' }), TZ)
        .errors.endsAt,
    ).toBe('end_before_start');
    expect(validateCouponForm(base({ startsAt: 'nope' }), TZ).errors.startsAt).toBe('invalid');
  });
  it('collects unique SKUs and category keys; no targets means the whole cart', () => {
    const r = validateCouponForm(
      base({ skus: 'A-1, B-2\nA-1', categories: ['bags', 'bags', 'luggage'] }),
      TZ,
    );
    expect(r.data).toMatchObject({ skus: ['A-1', 'B-2'], categoryKeys: ['bags', 'luggage'] });
  });
});
