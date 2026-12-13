import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hotp,
  otpauthUri,
  verifyTotp,
} from './totp';

// RFC 4226 / RFC 6238 test vectors (secret "12345678901234567890").
const rfcSecret = Buffer.from('12345678901234567890');

describe('totp', () => {
  it('matches the RFC 4226 HOTP vectors', () => {
    const expected = [
      '755224',
      '287082',
      '359152',
      '969429',
      '338314',
      '254676',
      '287922',
      '162583',
      '399871',
      '520489',
    ];
    expected.forEach((code, counter) => expect(hotp(rfcSecret, counter)).toBe(code));
  });
  it('matches the RFC 6238 SHA-1 vector at t=59 (8 digits → last 6 = 287082)', () => {
    const secretB32 = base32Encode(rfcSecret);
    expect(verifyTotp(secretB32, '287082', 59_000, 0)).toBe(1);
  });
  it('accepts ±1 step, rejects further and malformed codes', () => {
    const s = base32Encode(rfcSecret);
    expect(verifyTotp(s, '287082', 59_000 + 30_000, 1)).toBe(1);
    expect(verifyTotp(s, '287082', 59_000 + 90_000, 1)).toBeNull();
    expect(verifyTotp(s, '12345', 59_000)).toBeNull();
    expect(verifyTotp(s, 'abcdef', 59_000)).toBeNull();
  });
  it('rejects replays of an already accepted step', () => {
    const s = base32Encode(rfcSecret);
    expect(verifyTotp(s, '287082', 59_000, 1, 1)).toBeNull();
    expect(verifyTotp(s, '287082', 59_000, 1, 0)).toBe(1);
  });
  it('round-trips base32 and builds an otpauth URI', () => {
    const secret = generateTotpSecret();
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    const uri = otpauthUri(secret, 'admin@example.com', 'My Shop');
    expect(uri).toContain('otpauth://totp/My%20Shop%3Aadmin%40example.com');
    expect(uri).toContain(`secret=${secret}`);
  });
  it('generates distinct recovery codes', () => {
    const codes = generateRecoveryCodes(8);
    expect(new Set(codes).size).toBe(8);
    expect(codes[0]).toMatch(/^[a-z0-9]{5}-[a-z0-9]{5}$/);
  });
});
