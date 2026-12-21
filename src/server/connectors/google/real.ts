import { REQUIRED_SCOPES, buildAuthUrl, parseTokenResponse } from '@/domain/growth/google';
import { GoogleApiError, type GoogleApi } from './types';

type Fetch = typeof fetch;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const SITES_URL = 'https://www.googleapis.com/webmasters/v3/sites';
const GA4_URL = 'https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200';
const MERCHANT_URL = 'https://merchantapi.googleapis.com/accounts/v1/accounts?pageSize=250';

/** The real Google endpoints. `fetchImpl` is injectable so the request shapes are unit tested without network. */
export function createGoogleApi(fetchImpl: Fetch = fetch, now: () => number = Date.now): GoogleApi {
  async function call(url: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new GoogleApiError('network');
    }
    const body: unknown = await res.json().catch(() => null);
    if (res.ok) return body;
    const err = (body as { error?: unknown } | null)?.error;
    if (err === 'invalid_grant') throw new GoogleApiError('invalid_grant', res.status);
    if (res.status === 401 || res.status === 403) throw new GoogleApiError('auth', res.status);
    if (res.status === 429) throw new GoogleApiError('quota', res.status);
    throw new GoogleApiError('http', res.status);
  }
  const bearer = (t: string): RequestInit => ({ headers: { authorization: `Bearer ${t}` } });
  const form = (data: Record<string, string>): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(data).toString(),
  });
  const tokens = (raw: unknown) => {
    const t = parseTokenResponse(raw, now());
    if (!t) throw new GoogleApiError('http');
    return t;
  };

  return {
    id: 'google',
    authUrl: ({ client, redirectUri, state, scopes }) =>
      buildAuthUrl({
        clientId: client.clientId,
        redirectUri,
        state,
        scopes: scopes ?? REQUIRED_SCOPES,
      }),
    async exchangeCode({ client, code, redirectUri }) {
      return tokens(
        await call(
          TOKEN_URL,
          form({
            code,
            client_id: client.clientId,
            client_secret: client.clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
        ),
      );
    },
    async refresh({ client, refreshToken }) {
      return tokens(
        await call(
          TOKEN_URL,
          form({
            refresh_token: refreshToken,
            client_id: client.clientId,
            client_secret: client.clientSecret,
            grant_type: 'refresh_token',
          }),
        ),
      );
    },
    async revoke(token) {
      await call(REVOKE_URL, form({ token })).catch(() => undefined);
    },
    async userEmail(accessToken) {
      const r = (await call(USERINFO_URL, bearer(accessToken))) as { email?: unknown } | null;
      return typeof r?.email === 'string' ? r.email : null;
    },
    async listSites(accessToken) {
      const r = (await call(SITES_URL, bearer(accessToken))) as {
        siteEntry?: { siteUrl?: unknown }[];
      } | null;
      return (r?.siteEntry ?? [])
        .map((s) => s.siteUrl)
        .filter((u): u is string => typeof u === 'string');
    },
    async listGa4Properties(accessToken) {
      const r = (await call(GA4_URL, bearer(accessToken))) as {
        accountSummaries?: {
          propertySummaries?: { property?: unknown; displayName?: unknown }[];
        }[];
      } | null;
      const out: { id: string; name: string }[] = [];
      for (const a of r?.accountSummaries ?? [])
        for (const p of a.propertySummaries ?? [])
          if (typeof p.property === 'string')
            out.push({
              id: p.property.replace(/^properties\//, ''),
              name: typeof p.displayName === 'string' ? p.displayName : p.property,
            });
      return out;
    },
    async listMerchantAccounts(accessToken) {
      const r = (await call(MERCHANT_URL, bearer(accessToken))) as {
        accounts?: { name?: unknown; accountName?: unknown }[];
      } | null;
      const out: { id: string; name: string }[] = [];
      for (const a of r?.accounts ?? [])
        if (typeof a.name === 'string')
          out.push({
            id: a.name.replace(/^accounts\//, ''),
            name: typeof a.accountName === 'string' ? a.accountName : a.name,
          });
      return out;
    },
  };
}
