/**
 * Google connection (SPEC-GROWTH S6.1): OAuth 2 with offline access for the owner's account. Pure helpers: the
 * authorization URL, reading token responses, expiry, scope checks and validating the chosen properties.
 */

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

/** Read-only scopes; Google Ads is asked for separately (S9.8) with its own "connect" button, so a shop without ads is not asked for it. */
export const GOOGLE_SCOPES = {
  identity: ['openid', 'email'],
  searchConsole: ['https://www.googleapis.com/auth/webmasters.readonly'],
  analytics: ['https://www.googleapis.com/auth/analytics.readonly'],
  merchant: ['https://www.googleapis.com/auth/content'],
  /** Reading campaigns and changing them (S9.8); every change still needs the owner's approval in the shop. */
  ads: ['https://www.googleapis.com/auth/adwords'],
} as const;

export const REQUIRED_SCOPES: readonly string[] = [
  ...GOOGLE_SCOPES.identity,
  ...GOOGLE_SCOPES.searchConsole,
  ...GOOGLE_SCOPES.analytics,
  ...GOOGLE_SCOPES.merchant,
];

/** Whether the granted scopes include Google Ads access. */
export const hasAdsScope = (granted: readonly string[]): boolean =>
  GOOGLE_SCOPES.ads.every((s) => granted.includes(s));

export function buildAuthUrl(a: {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes?: readonly string[];
}): string {
  const u = new URL(GOOGLE_AUTH_ENDPOINT);
  u.searchParams.set('client_id', a.clientId);
  u.searchParams.set('redirect_uri', a.redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', (a.scopes ?? REQUIRED_SCOPES).join(' '));
  // Offline access with a forced consent screen: only then does Google hand out a refresh token every time.
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent');
  u.searchParams.set('include_granted_scopes', 'true');
  u.searchParams.set('state', a.state);
  return u.toString();
}

export type GoogleTokens = {
  accessToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  refreshToken: string | null;
  scopes: string[];
};

/** Reads Google's token endpoint response; null when it holds no usable access token. */
export function parseTokenResponse(raw: unknown, now: number): GoogleTokens | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.access_token !== 'string' || !r.access_token) return null;
  const expiresIn = typeof r.expires_in === 'number' && r.expires_in > 0 ? r.expires_in : 3600;
  return {
    accessToken: r.access_token,
    expiresAt: now + expiresIn * 1000,
    refreshToken: typeof r.refresh_token === 'string' && r.refresh_token ? r.refresh_token : null,
    scopes: typeof r.scope === 'string' ? r.scope.split(/\s+/).filter(Boolean) : [],
  };
}

/** True while the access token can still be used (a minute of margin). */
export const accessTokenValid = (expiresAt: number | null | undefined, now: number): boolean =>
  typeof expiresAt === 'number' && expiresAt - 60_000 > now;

export const missingScopes = (granted: readonly string[], required = REQUIRED_SCOPES): string[] =>
  required.filter((s) => !granted.includes(s));

export type GoogleSelection = {
  /** Search Console property: `sc-domain:example.ro` or a URL prefix. */
  gscSite: string;
  /** GA4 property id (digits). */
  ga4Property: string;
  /** Merchant Center account id (digits). */
  merchantId: string;
};

export const EMPTY_SELECTION: GoogleSelection = { gscSite: '', ga4Property: '', merchantId: '' };

const GSC_SITE = /^(sc-domain:[a-z0-9.-]+|https?:\/\/[^\s]+\/)$/i;

/**
 * Validates the property picker. Every id is optional (the owner may use Search Console only), but one that is
 * given must have the right shape and, when the list Google returned is known, be one of them.
 */
export function validateSelection(
  input: Partial<Record<keyof GoogleSelection, unknown>>,
  known?: { sites?: string[]; ga4?: string[]; merchant?: string[] },
): { ok: true; data: GoogleSelection } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const gscSite = str(input.gscSite);
  const ga4Property = str(input.ga4Property).replace(/^properties\//, '');
  const merchantId = str(input.merchantId).replace(/^accounts\//, '');
  if (gscSite && !GSC_SITE.test(gscSite)) errors.gscSite = 'invalid';
  else if (gscSite && known?.sites && !known.sites.includes(gscSite)) errors.gscSite = 'unknown';
  if (ga4Property && !/^\d{3,15}$/.test(ga4Property)) errors.ga4Property = 'invalid';
  else if (ga4Property && known?.ga4 && !known.ga4.includes(ga4Property))
    errors.ga4Property = 'unknown';
  if (merchantId && !/^\d{3,15}$/.test(merchantId)) errors.merchantId = 'invalid';
  else if (merchantId && known?.merchant && !known.merchant.includes(merchantId))
    errors.merchantId = 'unknown';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { gscSite, ga4Property, merchantId } };
}

export type GoogleStatus =
  | 'no_client' // the OAuth client id/secret are missing
  | 'disconnected' // the client is stored, the owner has not connected yet
  | 'needs_scopes' // connected, but some permission was not granted
  | 'needs_selection' // connected, no property chosen
  | 'ready';

export function googleStatus(s: {
  hasClient: boolean;
  hasRefreshToken: boolean;
  grantedScopes: readonly string[];
  selection: GoogleSelection;
}): GoogleStatus {
  if (!s.hasClient) return 'no_client';
  if (!s.hasRefreshToken) return 'disconnected';
  if (missingScopes(s.grantedScopes).length > 0) return 'needs_scopes';
  const { gscSite, ga4Property, merchantId } = s.selection;
  if (!gscSite && !ga4Property && !merchantId) return 'needs_selection';
  return 'ready';
}

/** The `state` value of the OAuth round trip: bound to the admin, time-limited, unguessable. */
export function newOAuthStateId(adminId: string, now: number, random: string): string {
  return `${adminId}-${now.toString(36)}-${random}`;
}

const STATE_MAX_AGE_MS = 15 * 60_000;

/** True when the state id was issued to this admin within the last 15 minutes. */
export function oauthStateValid(id: string | null, adminId: string, now: number): boolean {
  if (!id) return false;
  const m = /^(.+)-([0-9a-z]+)-([A-Za-z0-9_]+)$/.exec(id);
  if (!m || m[1] !== adminId) return false;
  const issued = parseInt(m[2]!, 36);
  return Number.isFinite(issued) && issued <= now + 60_000 && now - issued <= STATE_MAX_AGE_MS;
}
