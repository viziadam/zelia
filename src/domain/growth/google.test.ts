import { describe, expect, it } from 'vitest';
import {
  EMPTY_SELECTION,
  REQUIRED_SCOPES,
  accessTokenValid,
  buildAuthUrl,
  googleStatus,
  missingScopes,
  newOAuthStateId,
  oauthStateValid,
  parseTokenResponse,
  validateSelection,
} from './google';

describe('buildAuthUrl', () => {
  it('asks for offline access, consent and every required scope', () => {
    const u = new URL(
      buildAuthUrl({ clientId: 'cid', redirectUri: 'https://x.ro/cb', state: 's1' }),
    );
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(u.searchParams.get('access_type')).toBe('offline');
    expect(u.searchParams.get('prompt')).toBe('consent');
    expect(u.searchParams.get('response_type')).toBe('code');
    expect(u.searchParams.get('state')).toBe('s1');
    expect(u.searchParams.get('redirect_uri')).toBe('https://x.ro/cb');
    expect(u.searchParams.get('scope')!.split(' ')).toEqual([...REQUIRED_SCOPES]);
  });
  it('requests read-only analytics and search console scopes', () => {
    expect(REQUIRED_SCOPES).toContain('https://www.googleapis.com/auth/webmasters.readonly');
    expect(REQUIRED_SCOPES).toContain('https://www.googleapis.com/auth/analytics.readonly');
    expect(REQUIRED_SCOPES.some((s) => s.includes('adwords'))).toBe(false);
  });
});

describe('parseTokenResponse', () => {
  it('reads the tokens and computes the expiry', () => {
    const t = parseTokenResponse(
      { access_token: 'a', expires_in: 3599, refresh_token: 'r', scope: 'x y' },
      1000,
    );
    expect(t).toEqual({
      accessToken: 'a',
      expiresAt: 1000 + 3599_000,
      refreshToken: 'r',
      scopes: ['x', 'y'],
    });
  });
  it('has no refresh token on a refresh response and defaults the lifetime', () => {
    const t = parseTokenResponse({ access_token: 'a' }, 0);
    expect(t?.refreshToken).toBeNull();
    expect(t?.expiresAt).toBe(3_600_000);
  });
  it('rejects responses without an access token', () => {
    expect(parseTokenResponse({ error: 'invalid_grant' }, 0)).toBeNull();
    expect(parseTokenResponse(null, 0)).toBeNull();
    expect(parseTokenResponse({ access_token: '' }, 0)).toBeNull();
  });
});

describe('accessTokenValid / missingScopes', () => {
  it('keeps a minute of margin', () => {
    expect(accessTokenValid(100_000, 0)).toBe(true);
    expect(accessTokenValid(50_000, 0)).toBe(false);
    expect(accessTokenValid(null, 0)).toBe(false);
  });
  it('lists the scopes that were not granted', () => {
    expect(missingScopes([...REQUIRED_SCOPES])).toEqual([]);
    expect(missingScopes(REQUIRED_SCOPES.slice(1))).toEqual([REQUIRED_SCOPES[0]]);
  });
});

describe('validateSelection', () => {
  it('accepts a domain property, a GA4 id (also with the properties/ prefix) and a merchant id', () => {
    const r = validateSelection({
      gscSite: 'sc-domain:zellia.ro',
      ga4Property: 'properties/123456789',
      merchantId: '987654321',
    });
    expect(r).toEqual({
      ok: true,
      data: { gscSite: 'sc-domain:zellia.ro', ga4Property: '123456789', merchantId: '987654321' },
    });
  });
  it('allows empty fields and URL-prefix properties', () => {
    expect(validateSelection({}).ok).toBe(true);
    expect(validateSelection({ gscSite: 'https://zellia.ro/' }).ok).toBe(true);
  });
  it('rejects malformed values', () => {
    const r = validateSelection({ gscSite: 'zellia.ro', ga4Property: 'abc', merchantId: '1' });
    expect(r).toEqual({
      ok: false,
      errors: { gscSite: 'invalid', ga4Property: 'invalid', merchantId: 'invalid' },
    });
  });
  it('rejects ids that Google did not list for this account', () => {
    const r = validateSelection(
      { gscSite: 'sc-domain:other.ro', ga4Property: '111222333' },
      { sites: ['sc-domain:zellia.ro'], ga4: ['123456789'] },
    );
    expect(r).toEqual({ ok: false, errors: { gscSite: 'unknown', ga4Property: 'unknown' } });
  });
});

describe('googleStatus', () => {
  const base = {
    hasClient: true,
    hasRefreshToken: true,
    grantedScopes: [...REQUIRED_SCOPES],
    selection: { ...EMPTY_SELECTION, gscSite: 'sc-domain:zellia.ro' },
  };
  it('walks through the setup steps', () => {
    expect(googleStatus({ ...base, hasClient: false })).toBe('no_client');
    expect(googleStatus({ ...base, hasRefreshToken: false })).toBe('disconnected');
    expect(googleStatus({ ...base, grantedScopes: [] })).toBe('needs_scopes');
    expect(googleStatus({ ...base, selection: EMPTY_SELECTION })).toBe('needs_selection');
    expect(googleStatus(base)).toBe('ready');
  });
});

describe('OAuth state', () => {
  const id = newOAuthStateId('adm1', 1_000_000, 'abcDEF_9');
  it('is valid for the admin it was issued to, within 15 minutes', () => {
    expect(oauthStateValid(id, 'adm1', 1_000_000 + 60_000)).toBe(true);
    expect(oauthStateValid(id, 'adm1', 1_000_000 + 16 * 60_000)).toBe(false);
  });
  it('is bound to the admin and must be well formed', () => {
    expect(oauthStateValid(id, 'adm2', 1_000_000)).toBe(false);
    expect(oauthStateValid(null, 'adm1', 0)).toBe(false);
    expect(oauthStateValid('garbage', 'adm1', 0)).toBe(false);
  });
  it('rejects a state from the future', () => {
    expect(oauthStateValid(newOAuthStateId('adm1', 9_000_000, 'abc'), 'adm1', 1_000_000)).toBe(
      false,
    );
  });
});
