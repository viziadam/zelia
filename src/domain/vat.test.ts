import { describe, expect, it } from 'vitest';
import { baniToDecimalString, formatRatePercent, isVatMode, vatDisplay } from './vat';

describe('vatDisplay', () => {
  it('exempt and SME modes show net prices', () => {
    expect(vatDisplay('HU_SUBJECT_EXEMPT', 2100)).toEqual({
      priceIncludesVat: false,
      noteKey: 'exempt',
      rateBps: 2100,
    });
    expect(vatDisplay('EU_SME_CROSS_BORDER', 2100).priceIncludesVat).toBe(false);
    expect(vatDisplay('EU_SME_CROSS_BORDER', 2100).noteKey).toBe('smeCrossBorder');
  });
  it('OSS mode shows VAT-inclusive prices with the configured rate', () => {
    expect(vatDisplay('OSS_RO_21', 1900)).toEqual({
      priceIncludesVat: true,
      noteKey: 'ossIncluded',
      rateBps: 1900,
    });
  });
});

describe('helpers', () => {
  it('validates modes', () => {
    expect(isVatMode('OSS_RO_21')).toBe(true);
    expect(isVatMode('X')).toBe(false);
  });
  it('formats rates', () => {
    expect(formatRatePercent(2100)).toBe('21');
    expect(formatRatePercent(950)).toBe('9.5');
  });
  it('formats bani as a decimal string without floats', () => {
    expect(baniToDecimalString(21999)).toBe('219.99');
    expect(baniToDecimalString(5)).toBe('0.05');
    expect(baniToDecimalString(30000)).toBe('300.00');
  });
});
