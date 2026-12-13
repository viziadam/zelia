import { describe, expect, it } from 'vitest';
import {
  validateAddress,
  validatePassword,
  validateProfile,
  validateRegistration,
} from './account';

describe('validatePassword', () => {
  it('requires at least 10 characters', () => {
    expect(validatePassword('short1', 'a@b.ro')).toBe('too_short');
    expect(validatePassword('longenough1', 'a@b.ro')).toBeNull();
  });
  it('rejects a password that is the e-mail address', () => {
    expect(validatePassword('ana@example.ro', 'ana@example.ro')).toBe('same_as_email');
    expect(validatePassword('ANA@example.ro', 'ana@example.ro')).toBe('same_as_email');
  });
  it('rejects very long passwords (bcrypt only reads 72 bytes)', () => {
    expect(validatePassword('x'.repeat(73), 'a@b.ro')).toBe('too_long');
  });
  it('counts bytes, so multi-byte characters cannot be silently truncated', () => {
    expect(validatePassword('ș'.repeat(37), 'a@b.ro')).toBe('too_long'); // 74 bytes
    expect(validatePassword('ș'.repeat(36), 'a@b.ro')).toBeNull(); // 72 bytes
  });
});

describe('validateRegistration', () => {
  const ok = {
    email: ' Ana@Example.RO ',
    password: 'correct horse',
    firstName: ' Ana ',
    lastName: 'Popescu',
    termsAccepted: true,
  };
  it('normalises the e-mail and names', () => {
    const r = validateRegistration(ok);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({
      email: 'ana@example.ro',
      firstName: 'Ana',
      lastName: 'Popescu',
    });
  });
  it('reports each missing or wrong field', () => {
    const r = validateRegistration({
      email: 'nope',
      password: 'x',
      firstName: '',
      lastName: '',
      termsAccepted: false,
    });
    expect(r.data).toBeNull();
    expect(r.errors).toEqual({
      email: 'invalid',
      password: 'too_short',
      firstName: 'required',
      lastName: 'required',
      termsAccepted: 'required',
    });
  });
});

describe('validateProfile', () => {
  it('accepts an empty phone but rejects a wrong one, and checks the language', () => {
    expect(
      validateProfile({ firstName: 'A', lastName: 'B', phone: '', locale: 'hu', newsletter: true })
        .data,
    ).toMatchObject({ phone: null, locale: 'hu', newsletter: true });
    expect(
      validateProfile({
        firstName: 'A',
        lastName: 'B',
        phone: '123',
        locale: 'ro',
        newsletter: false,
      }).errors,
    ).toEqual({ phone: 'invalid' });
    expect(
      validateProfile({ firstName: 'A', lastName: 'B', phone: '', locale: 'xx', newsletter: false })
        .errors,
    ).toEqual({ locale: 'invalid' });
  });
});

describe('validateAddress', () => {
  const base = {
    firstName: 'Ana',
    lastName: 'Popescu',
    phone: '0721 234 567',
    county: 'Cluj',
    city: 'Cluj-Napoca',
    street: 'Strada Memorandumului 10',
    details: '',
    postalCode: '400 114',
    isDefault: true,
  };
  it('normalises phone and postal code', () => {
    expect(validateAddress(base).data).toMatchObject({
      phone: '+40721234567',
      postalCode: '400114',
      details: null,
      isDefault: true,
    });
  });
  it('rejects an unknown county and a bad postal code', () => {
    expect(validateAddress({ ...base, county: 'Atlantida', postalCode: '12' }).errors).toEqual({
      county: 'invalid',
      postalCode: 'invalid',
    });
  });
});
