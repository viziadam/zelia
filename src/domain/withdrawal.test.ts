import { describe, expect, it } from 'vitest';
import {
  WITHDRAWAL_DAYS,
  decideWithdrawal,
  validateReturnsForm,
  withdrawalDeadline,
} from './withdrawal';

describe('withdrawalDeadline', () => {
  it('is 14 days after delivery, to the end of that day', () => {
    expect(WITHDRAWAL_DAYS).toBe(14);
    expect(withdrawalDeadline(new Date('2030-03-01T10:00:00Z')).toISOString()).toBe(
      '2030-03-15T23:59:59.999Z',
    );
  });
});

describe('decideWithdrawal', () => {
  const now = new Date('2030-03-10T12:00:00Z');
  const o = (status: string, deliveredAt: Date | null = null) => ({ status, deliveredAt });

  it('moves a shipped or delivered order to "return in progress"', () => {
    expect(decideWithdrawal(o('SHIPPED'), now)).toEqual({ action: 'start_return', late: false });
    expect(decideWithdrawal(o('DELIVERED', new Date('2030-03-05T10:00:00Z')), now)).toEqual({
      action: 'start_return',
      late: false,
    });
  });

  it('flags a notice after the 14 days but still accepts it for the operator to decide', () => {
    expect(decideWithdrawal(o('DELIVERED', new Date('2030-02-20T10:00:00Z')), now)).toEqual({
      action: 'start_return',
      late: true,
    });
  });

  it('only records the notice before the order has shipped (the operator cancels it)', () => {
    for (const s of ['NEW', 'AWAITING_PAYMENT', 'CONFIRMED', 'FORWARDED', 'SUPPLIER_CONFIRMED']) {
      expect(decideWithdrawal(o(s), now)).toEqual({ action: 'note_only', late: false });
    }
  });

  it('only records the notice for a closed order, late or not', () => {
    expect(decideWithdrawal(o('CLOSED', new Date('2030-01-01T10:00:00Z')), now)).toEqual({
      action: 'note_only',
      late: true,
    });
  });

  it('changes nothing when the order is already returning, refunded or cancelled', () => {
    expect(decideWithdrawal(o('RETURN_IN_PROGRESS'), now).action).toBe('already');
    expect(decideWithdrawal(o('REFUNDED'), now).action).toBe('already');
    expect(decideWithdrawal(o('CANCELLED'), now).action).toBe('already');
  });
});

describe('validateReturnsForm', () => {
  const ok = {
    address: 'Strada Exemplu 1\n1000 Budapest',
    instructionsRo: 'Trimite coletul prin GLS.',
    instructionsHu: 'Küldd vissza GLS-sel.',
    instructionsEn: 'Send it back with GLS.',
    costBearer: 'CUSTOMER',
    anpcLink: 'https://anpc.ro/ce-este-sal/',
  };
  it('accepts a complete form and trims it', () => {
    const r = validateReturnsForm({ ...ok, address: '  A  ' });
    expect(r.data).toMatchObject({ address: 'A', costBearer: 'CUSTOMER', anpcLink: ok.anpcLink });
  });
  it('allows empty optional fields', () => {
    const r = validateReturnsForm({
      address: '',
      instructionsRo: '',
      instructionsHu: '',
      instructionsEn: '',
      costBearer: 'SELLER',
      anpcLink: '',
    });
    expect(r.data).toMatchObject({ address: '', costBearer: 'SELLER', anpcLink: '' });
  });
  it('rejects a bad cost bearer, a non-http link and over-long text', () => {
    expect(validateReturnsForm({ ...ok, costBearer: 'X' }).errors).toEqual({
      costBearer: 'invalid',
    });
    expect(validateReturnsForm({ ...ok, anpcLink: 'javascript:alert(1)' }).errors).toEqual({
      anpcLink: 'invalid',
    });
    expect(validateReturnsForm({ ...ok, instructionsHu: 'x'.repeat(2001) }).errors).toEqual({
      instructionsHu: 'too_long',
    });
    expect(validateReturnsForm({ ...ok, address: 'x'.repeat(501) }).errors).toEqual({
      address: 'too_long',
    });
  });
});
