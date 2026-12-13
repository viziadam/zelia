import { describe, expect, it } from 'vitest';
import {
  baniToDecimalString,
  formatRatePercent,
  isVatMode,
  vatDisplay,
  vatIncludedBani,
} from './vat';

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

describe('vatIncludedBani', () => {
  it('is the VAT contained in a gross amount in OSS mode (21%)', () => {
    // 12100 gross at 21% = 10000 net + 2100 VAT
    expect(vatIncludedBani('OSS_RO_21', 2100, 12_100)).toBe(2100);
    expect(vatIncludedBani('OSS_RO_21', 2100, 0)).toBe(0);
  });
  it('rounds to the nearest ban without floats drifting', () => {
    expect(vatIncludedBani('OSS_RO_21', 2100, 9999)).toBe(1735); // 9999*2100/12100 = 1735.4
    expect(vatIncludedBani('OSS_RO_21', 900, 10_900)).toBe(900);
  });
  it('is zero when prices carry no VAT', () => {
    expect(vatIncludedBani('HU_SUBJECT_EXEMPT', 2100, 50_000)).toBe(0);
    expect(vatIncludedBani('EU_SME_CROSS_BORDER', 2100, 50_000)).toBe(0);
  });
});
