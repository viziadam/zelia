import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, safeEqual } from './crypto';

const key = randomBytes(32).toString('base64');

describe('secret encryption (AES-256-GCM)', () => {
  it('round-trips unicode text', () => {
    const enc = encryptSecret('client_secret: șțăîâ ✓', key);
    expect(enc.startsWith('v1.')).toBe(true);
    expect(enc).not.toContain('client_secret');
    expect(decryptSecret(enc, key)).toBe('client_secret: șțăîâ ✓');
  });
  it('uses a fresh IV every time', () => {
    expect(encryptSecret('x', key)).not.toBe(encryptSecret('x', key));
  });
  it('rejects tampering and a wrong key', () => {
    const enc = encryptSecret('secret', key);
    const parts = enc.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decryptSecret(parts.join('.'), key)).toThrow();
    expect(() => decryptSecret(enc, randomBytes(32).toString('base64'))).toThrow();
  });
  it('requires a 32 byte key', () => {
    expect(() => encryptSecret('x', Buffer.from('short').toString('base64'))).toThrow(/32 bytes/);
  });
  it('compares strings in constant time', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
