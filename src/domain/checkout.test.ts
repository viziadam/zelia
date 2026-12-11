import { describe, expect, it } from 'vitest';
import { checkoutTotals, validateCheckout, type CheckoutInput } from './checkout';

const valid: CheckoutInput = {
  firstName: 'Ana',
  lastName: 'Popescu',
  phone: '0721 234 567',
  email: 'ana@example.ro',
  county: 'Cluj',
  city: 'Cluj-Napoca',
  street: 'Strada Memorandumului 10',
  details: '',
  postalCode: '400114',
  shippingMethod: 'courier',
  paymentMethod: 'COD',
  termsAccepted: true,
  newsletter: false,
};

describe('validateCheckout', () => {
  it('accepts a complete order and normalizes the data', () => {
    const r = validateCheckout(valid);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({ phone: '+40721234567', email: 'ana@example.ro', details: null });
  });

  it('trims, and lower-cases the e-mail', () => {
    const r = validateCheckout({ ...valid, firstName: '  Ana ', email: ' Ana@Example.RO ' });
    expect(r.data?.firstName).toBe('Ana');
    expect(r.data?.email).toBe('ana@example.ro');
  });

  it('reports every missing required field', () => {
    const r = validateCheckout({
      ...valid,
      firstName: '',
      lastName: ' ',
      email: '',
      phone: '',
      county: '',
      city: '',
      street: '',
      postalCode: '',
    });
    expect(Object.keys(r.errors).sort()).toEqual(
      ['city', 'county', 'email', 'firstName', 'lastName', 'phone', 'postalCode', 'street'].sort(),
    );
    expect(Object.values(r.errors).every((e) => e === 'required')).toBe(true);
    expect(r.data).toBeNull();
  });

  it('flags malformed e-mail, phone, county and postal code', () => {
    const r = validateCheckout({
      ...valid,
      email: 'not-an-email',
      phone: '+36 30 123 4567',
      county: 'Budapest',
      postalCode: '12345',
    });
    expect(r.errors).toEqual({
      email: 'invalid',
      phone: 'invalid',
      county: 'invalid',
      postalCode: 'invalid',
    });
  });

  it('requires the terms checkbox but not the newsletter', () => {
    expect(validateCheckout({ ...valid, termsAccepted: false }).errors).toEqual({
      termsAccepted: 'required',
    });
    expect(validateCheckout({ ...valid, newsletter: true }).errors).toEqual({});
  });

  it('caps field lengths', () => {
    const r = validateCheckout({ ...valid, street: 'x'.repeat(300), firstName: 'y'.repeat(200) });
    expect(r.errors).toEqual({ street: 'too_long', firstName: 'too_long' });
  });

  it('has no company, CUI or legal-entity field at all', () => {
    const r = validateCheckout({
      ...valid,
      // @ts-expect-error – there is deliberately no such input
      companyName: 'SC Test SRL',
      cui: 'RO123',
    });
    expect(JSON.stringify(r.data)).not.toMatch(/company|cui|SRL|RO123/i);
  });

  it('only knows the COD and card payment methods', () => {
    expect(validateCheckout({ ...valid, paymentMethod: 'CASH' as never }).errors).toEqual({
      paymentMethod: 'invalid',
    });
    expect(validateCheckout({ ...valid, paymentMethod: 'CARD' }).errors).toEqual({});
  });
});

describe('checkoutTotals', () => {
  const courier = { priceBani: 1999, freeOverBani: 30_000, codFeeBani: 999 };
  it('adds shipping and the COD fee', () => {
    expect(checkoutTotals(10_000, courier, 'COD')).toMatchObject({
      shippingBani: 1999,
      codFeeBani: 999,
      totalBani: 12_998,
    });
  });
  it('no COD fee for card; free shipping over the threshold, but COD still charged', () => {
    expect(checkoutTotals(10_000, courier, 'CARD').codFeeBani).toBe(0);
    expect(checkoutTotals(30_000, courier, 'COD')).toMatchObject({
      shippingBani: 0,
      codFeeBani: 999,
      totalBani: 30_999,
    });
  });
  it('takes the coupon off before the shipping threshold and the COD fee', () => {
    expect(checkoutTotals(31_000, courier, 'COD', { couponDiscountBani: 3100 })).toMatchObject({
      couponDiscountBani: 3100,
      shippingBani: 1999,
      codFeeBani: 999,
      totalBani: 30_898,
    });
    expect(checkoutTotals(10_000, courier, 'CARD', { freeShippingCoupon: true })).toMatchObject({
      shippingBani: 0,
      totalBani: 10_000,
    });
  });
});
