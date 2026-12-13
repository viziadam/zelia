import { describe, expect, it } from 'vitest';
import {
  makeConsent,
  parseConsent,
  readConsentFromCookieString,
  serializeConsent,
} from './consent';

describe('consent cookie', () => {
  it('round-trips and defaults to necessary only', () => {
    const c = makeConsent(false, false, 1000);
    const cookie = serializeConsent(c);
    expect(cookie).toContain('cookie_consent=');
    expect(readConsentFromCookieString(`a=1; ${cookie.split(';')[0]}`)).toEqual(c);
  });
  it('rejects malformed values', () => {
    expect(parseConsent('')).toBeNull();
    expect(parseConsent('not-json')).toBeNull();
    expect(parseConsent(encodeURIComponent('{"v":2}'))).toBeNull();
  });
});
