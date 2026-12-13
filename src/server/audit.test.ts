import { describe, expect, it } from 'vitest';
import { redactSecrets } from './audit';

describe('redactSecrets', () => {
  it('masks secret-looking fields at any depth', () => {
    const out = redactSecrets({
      name: 'Zellia',
      client_secret: 'abc',
      nested: { stripeSecretKey: 'sk_live', smtpPassword: 'x', ok: 1 },
      list: [{ apiKey: 'k', value: 2 }],
      totpSecretEncrypted: 'v1.x',
    });
    expect(out).toEqual({
      name: 'Zellia',
      client_secret: '[REDACTED]',
      nested: { stripeSecretKey: '[REDACTED]', smtpPassword: '[REDACTED]', ok: 1 },
      list: [{ apiKey: '[REDACTED]', value: 2 }],
      totpSecretEncrypted: '[REDACTED]',
    });
  });
  it('keeps dates, nulls and primitives', () => {
    expect(redactSecrets(null)).toBeNull();
    expect(redactSecrets(5)).toBe(5);
    expect(redactSecrets({ at: new Date('2026-01-01T00:00:00Z') })).toEqual({
      at: '2026-01-01T00:00:00.000Z',
    });
  });
});
