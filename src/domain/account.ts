import { isCounty, isPostalCode, normalizeRoPhone } from './romania';

/** Customer account rules (SPEC 4.7). Pure validation; the database layer stores what passes. */

export type FieldError = 'required' | 'invalid' | 'too_long' | 'too_short' | 'same_as_email';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PASSWORD_MIN = 10;
/** bcrypt ignores everything after 72 bytes, so longer passwords would be silently weaker. */
export const PASSWORD_MAX_BYTES = 72;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const normalizeEmail = (v: unknown): string => text(v).toLowerCase();
export const isEmail = (v: string): boolean => v.length <= 120 && EMAIL.test(v);

export function validatePassword(
  password: string,
  email: string,
): 'too_short' | 'too_long' | 'same_as_email' | null {
  if ([...password].length < PASSWORD_MIN) return 'too_short';
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return 'too_long';
  if (password.toLowerCase() === email.toLowerCase()) return 'same_as_email';
  return null;
}

export type RegistrationInput = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  termsAccepted: boolean;
};
export type RegistrationErrors = Partial<Record<keyof RegistrationInput, FieldError>>;
export type RegistrationData = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
};

export function validateRegistration(input: RegistrationInput): {
  errors: RegistrationErrors;
  data: RegistrationData | null;
} {
  const errors: RegistrationErrors = {};
  const email = normalizeEmail(input.email);
  const firstName = text(input.firstName);
  const lastName = text(input.lastName);
  if (!email) errors.email = 'required';
  else if (!isEmail(email)) errors.email = 'invalid';
  const password = typeof input.password === 'string' ? input.password : '';
  if (!password) errors.password = 'required';
  else {
    const p = validatePassword(password, email);
    if (p) errors.password = p;
  }
  if (!firstName) errors.firstName = 'required';
  else if (firstName.length > 80) errors.firstName = 'too_long';
  if (!lastName) errors.lastName = 'required';
  else if (lastName.length > 80) errors.lastName = 'too_long';
  if (input.termsAccepted !== true) errors.termsAccepted = 'required';
  if (Object.keys(errors).length) return { errors, data: null };
  return { errors, data: { email, password, firstName, lastName } };
}

export type ProfileInput = {
  firstName: string;
  lastName: string;
  phone: string;
  locale: string;
  newsletter: boolean;
};
export type ProfileErrors = Partial<Record<keyof ProfileInput, FieldError>>;
export type ProfileData = {
  firstName: string;
  lastName: string;
  phone: string | null;
  locale: 'ro' | 'hu' | 'en';
  newsletter: boolean;
};

export function validateProfile(input: ProfileInput): {
  errors: ProfileErrors;
  data: ProfileData | null;
} {
  const errors: ProfileErrors = {};
  const firstName = text(input.firstName);
  const lastName = text(input.lastName);
  if (!firstName) errors.firstName = 'required';
  else if (firstName.length > 80) errors.firstName = 'too_long';
  if (!lastName) errors.lastName = 'required';
  else if (lastName.length > 80) errors.lastName = 'too_long';
  const rawPhone = text(input.phone);
  const phone = rawPhone ? normalizeRoPhone(rawPhone) : null;
  if (rawPhone && !phone) errors.phone = 'invalid';
  const locale = input.locale;
  if (locale !== 'ro' && locale !== 'hu' && locale !== 'en') errors.locale = 'invalid';
  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors,
    data: {
      firstName,
      lastName,
      phone,
      locale: locale as ProfileData['locale'],
      newsletter: input.newsletter === true,
    },
  };
}

export type AddressInput = {
  firstName: string;
  lastName: string;
  phone: string;
  county: string;
  city: string;
  street: string;
  details: string;
  postalCode: string;
  isDefault: boolean;
};
export type AddressErrors = Partial<Record<keyof AddressInput, FieldError>>;
export type AddressData = Omit<AddressInput, 'details' | 'phone'> & {
  phone: string;
  details: string | null;
};

export function validateAddress(input: AddressInput): {
  errors: AddressErrors;
  data: AddressData | null;
} {
  const errors: AddressErrors = {};
  const firstName = text(input.firstName);
  const lastName = text(input.lastName);
  const city = text(input.city);
  const street = text(input.street);
  const details = text(input.details);
  const county = text(input.county);
  const postalCode = text(input.postalCode).replace(/\s+/g, '');
  const req = (k: keyof AddressInput, v: string, max: number) => {
    if (!v) errors[k] = 'required';
    else if (v.length > max) errors[k] = 'too_long';
  };
  req('firstName', firstName, 80);
  req('lastName', lastName, 80);
  req('city', city, 80);
  req('street', street, 160);
  if (details.length > 120) errors.details = 'too_long';
  const rawPhone = text(input.phone);
  const phone = rawPhone ? normalizeRoPhone(rawPhone) : null;
  if (!rawPhone) errors.phone = 'required';
  else if (!phone) errors.phone = 'invalid';
  if (!county) errors.county = 'required';
  else if (!isCounty(county)) errors.county = 'invalid';
  if (!postalCode) errors.postalCode = 'required';
  else if (!isPostalCode(postalCode)) errors.postalCode = 'invalid';
  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors,
    data: {
      firstName,
      lastName,
      phone: phone!,
      county,
      city,
      street,
      details: details || null,
      postalCode,
      isDefault: input.isDefault === true,
    },
  };
}
