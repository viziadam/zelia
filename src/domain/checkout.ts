import { isCounty, isPostalCode, normalizeRoPhone } from './romania';
import type { ShippingRule } from './cart';
import { discountedTotals, type DiscountInput } from './pricing';
import type { Bani } from './money';

/**
 * Checkout rules (SPEC 4.6). The shop sells to private individuals only: there is intentionally no
 * company name, CUI or legal-entity field anywhere in this model.
 */

export type PaymentMethodCode = 'COD' | 'CARD';

export type CheckoutInput = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  county: string;
  city: string;
  street: string;
  /** Bloc / scară / apartament (optional). */
  details: string;
  postalCode: string;
  shippingMethod: string;
  paymentMethod: PaymentMethodCode;
  /** Terms and privacy policy accepted. */
  termsAccepted: boolean;
  newsletter: boolean;
};

export type CheckoutField = keyof CheckoutInput;
export type CheckoutErrorCode = 'required' | 'invalid' | 'too_long';
export type CheckoutErrors = Partial<Record<CheckoutField, CheckoutErrorCode>>;

export type CheckoutData = Omit<CheckoutInput, 'details'> & { details: string | null };

const MAX = { name: 80, email: 120, city: 80, street: 160, details: 120 } as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateCheckout(input: CheckoutInput): {
  errors: CheckoutErrors;
  data: CheckoutData | null;
} {
  const errors: CheckoutErrors = {};
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const firstName = text(input.firstName);
  const lastName = text(input.lastName);
  const email = text(input.email).toLowerCase();
  const city = text(input.city);
  const street = text(input.street);
  const details = text(input.details);
  const county = text(input.county);
  const postalCode = text(input.postalCode).replace(/\s+/g, '');

  const required = (field: CheckoutField, value: string, max: number) => {
    if (!value) errors[field] = 'required';
    else if (value.length > max) errors[field] = 'too_long';
  };
  required('firstName', firstName, MAX.name);
  required('lastName', lastName, MAX.name);
  required('city', city, MAX.city);
  required('street', street, MAX.street);
  if (details.length > MAX.details) errors.details = 'too_long';

  if (!email) errors.email = 'required';
  else if (email.length > MAX.email || !EMAIL.test(email)) errors.email = 'invalid';

  const rawPhone = text(input.phone);
  const phone = rawPhone ? normalizeRoPhone(rawPhone) : null;
  if (!rawPhone) errors.phone = 'required';
  else if (!phone) errors.phone = 'invalid';

  if (!county) errors.county = 'required';
  else if (!isCounty(county)) errors.county = 'invalid';

  if (!postalCode) errors.postalCode = 'required';
  else if (!isPostalCode(postalCode)) errors.postalCode = 'invalid';

  if (!text(input.shippingMethod)) errors.shippingMethod = 'required';
  if (input.paymentMethod !== 'COD' && input.paymentMethod !== 'CARD')
    errors.paymentMethod = 'invalid';
  if (input.termsAccepted !== true) errors.termsAccepted = 'required';

  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors,
    data: {
      firstName,
      lastName,
      phone: phone!,
      email,
      county,
      city,
      street,
      details: details || null,
      postalCode,
      shippingMethod: text(input.shippingMethod),
      paymentMethod: input.paymentMethod,
      termsAccepted: true,
      newsletter: input.newsletter === true,
    },
  };
}

export type CheckoutShipping = ShippingRule & { codFeeBani: Bani };

export type CheckoutDiscounts = Omit<DiscountInput, 'subtotalBani'>;

/**
 * Discounts, shipping, cash-on-delivery fee and grand total for a goods subtotal (integer bani).
 * The discount order is `discountedTotals`'s (SPEC 5.7).
 */
export function checkoutTotals(
  subtotalBani: Bani,
  shipping: CheckoutShipping,
  payment: PaymentMethodCode,
  discounts: CheckoutDiscounts = {},
): {
  couponDiscountBani: Bani;
  volumeDiscountBani: Bani;
  pointsDiscountBani: Bani;
  shippingBani: Bani;
  codFeeBani: Bani;
  totalBani: Bani;
} {
  const t = discountedTotals(
    { subtotalBani, ...discounts },
    shipping,
    payment === 'COD' ? shipping.codFeeBani : 0,
  );
  return {
    couponDiscountBani: t.couponDiscountBani,
    volumeDiscountBani: t.volumeDiscountBani,
    pointsDiscountBani: t.pointsDiscountBani,
    shippingBani: t.shippingBani,
    codFeeBani: t.codFeeBani,
    totalBani: t.totalBani,
  };
}
