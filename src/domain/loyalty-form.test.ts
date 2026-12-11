import { describe, expect, it } from 'vitest';
import { DEFAULT_LOYALTY_CONFIG } from './loyalty';
import { loyaltyFormFrom, validateLoyaltyForm } from './loyalty-form';

const cfg = { ...DEFAULT_LOYALTY_CONFIG, enabled: true };

describe('loyalty settings form', () => {
  it('round-trips the config through its form values', () => {
    const form = loyaltyFormFrom(cfg);
    expect(form).toMatchObject({
      earnPercent: '2',
      pointValue: '0,10',
      maxRedeemPercent: '50',
      holdDays: '14',
    });
    expect(validateLoyaltyForm(form).data).toEqual(cfg);
  });
  it('accepts decimals with a comma and converts to bps / bani', () => {
    const r = validateLoyaltyForm({
      ...loyaltyFormFrom(cfg),
      earnPercent: '2,5',
      pointValue: '0,05',
    });
    expect(r.data).toMatchObject({ earnBps: 250, pointValueBani: 5 });
  });
  it('reports each bad field', () => {
    const r = validateLoyaltyForm({
      ...loyaltyFormFrom(cfg),
      earnPercent: 'x',
      pointValue: '0',
      maxRedeemPercent: '150',
      minRedeemPoints: '0',
      holdDays: '-1',
      expiryMonths: '999',
      registrationBonus: '1.5',
    });
    expect(r.data).toBeNull();
    expect(r.errors).toEqual({
      earnPercent: 'invalid',
      pointValue: 'out_of_range',
      maxRedeemPercent: 'out_of_range',
      minRedeemPoints: 'out_of_range',
      holdDays: 'invalid',
      expiryMonths: 'out_of_range',
      registrationBonus: 'invalid',
    });
  });
});
