import { describe, expect, it } from 'vitest';
import { COUNTIES, isCounty, isPostalCode, normalizeRoPhone } from './romania';

describe('COUNTIES', () => {
  it('has the 41 counties and București, with comma-below letters', () => {
    expect(COUNTIES).toHaveLength(42);
    expect(new Set(COUNTIES).size).toBe(42);
    expect(COUNTIES).toContain('București');
    expect(COUNTIES).toContain('Maramureș');
    expect(COUNTIES).toContain('Bistrița-Năsăud');
    // no cedilla forms (ş ţ) anywhere
    expect(COUNTIES.join('')).not.toMatch(/[şţŞŢ]/);
  });
  it('isCounty only accepts listed names', () => {
    expect(isCounty('Cluj')).toBe(true);
    expect(isCounty('Budapest')).toBe(false);
    expect(isCounty('')).toBe(false);
  });
});

describe('isPostalCode', () => {
  it('needs exactly six digits', () => {
    expect(isPostalCode('400001')).toBe(true);
    expect(isPostalCode('40000')).toBe(false);
    expect(isPostalCode('4000011')).toBe(false);
    expect(isPostalCode('40000A')).toBe(false);
  });
});

describe('normalizeRoPhone', () => {
  it('normalizes the common spellings to +40…', () => {
    for (const raw of [
      '0721 234 567',
      '0721-234-567',
      '+40 721 234 567',
      '+40(721)234567',
      '0040721234567',
      '721234567',
    ])
      expect(normalizeRoPhone(raw)).toBe('+40721234567');
  });
  it('accepts landlines', () => {
    expect(normalizeRoPhone('0264 123 456')).toBe('+40264123456');
  });
  it('rejects other countries, short numbers and junk', () => {
    expect(normalizeRoPhone('+36 30 123 4567')).toBeNull();
    expect(normalizeRoPhone('0721 234')).toBeNull();
    expect(normalizeRoPhone('abc')).toBeNull();
    expect(normalizeRoPhone('')).toBeNull();
    expect(normalizeRoPhone('0121 234 567')).toBeNull();
  });
});
