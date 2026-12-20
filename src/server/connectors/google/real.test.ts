import { describe, expect, it } from 'vitest';
import { createGoogleApi } from './real';
import { createMockGoogleApi } from './mock';

type Call = { url: string; init: RequestInit };
const fakeFetch = (responses: { status?: number; body: unknown }[]) => {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
};
const client = { clientId: 'cid', clientSecret: 'sec' };

describe('real Google API (fake fetch)', () => {
  it('exchanges a code with the client credentials as a form post', async () => {
    const { f, calls } = fakeFetch([
      { body: { access_token: 'a', expires_in: 3600, refresh_token: 'r', scope: 's' } },
    ]);
    const t = await createGoogleApi(f, () => 0).exchangeCode({
      client,
      code: 'c',
      redirectUri: 'https://x.ro/cb',
    });
    expect(t).toMatchObject({ accessToken: 'a', refreshToken: 'r', expiresAt: 3_600_000 });
    expect(calls[0]!.url).toBe('https://oauth2.googleapis.com/token');
    const body = new URLSearchParams(calls[0]!.init.body as string);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('client_secret')).toBe('sec');
    expect(body.get('redirect_uri')).toBe('https://x.ro/cb');
  });

  it('maps invalid_grant, auth, quota and network failures', async () => {
    const run = (res: { status?: number; body: unknown }) =>
      createGoogleApi(fakeFetch([res]).f).refresh({ client, refreshToken: 'r' });
    await expect(run({ status: 400, body: { error: 'invalid_grant' } })).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    await expect(run({ status: 401, body: {} })).rejects.toMatchObject({ code: 'auth' });
    await expect(run({ status: 429, body: {} })).rejects.toMatchObject({ code: 'quota' });
    await expect(run({ status: 500, body: {} })).rejects.toMatchObject({ code: 'http' });
    const failing = (async () => {
      throw new Error('boom');
    }) as unknown as typeof fetch;
    await expect(
      createGoogleApi(failing).refresh({ client, refreshToken: 'r' }),
    ).rejects.toMatchObject({
      code: 'network',
    });
  });

  it('lists sites, GA4 properties and merchant accounts with the bearer token', async () => {
    const { f, calls } = fakeFetch([
      { body: { siteEntry: [{ siteUrl: 'sc-domain:zellia.ro' }, { nope: 1 }] } },
      {
        body: {
          accountSummaries: [
            { propertySummaries: [{ property: 'properties/42', displayName: 'Shop' }] },
            {},
          ],
        },
      },
      { body: { accounts: [{ name: 'accounts/7', accountName: 'Zellia' }] } },
    ]);
    const api = createGoogleApi(f);
    expect(await api.listSites('tok')).toEqual(['sc-domain:zellia.ro']);
    expect(await api.listGa4Properties('tok')).toEqual([{ id: '42', name: 'Shop' }]);
    expect(await api.listMerchantAccounts('tok')).toEqual([{ id: '7', name: 'Zellia' }]);
    for (const c of calls)
      expect((c.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('never throws from revoke', async () => {
    const { f } = fakeFetch([{ status: 400, body: {} }]);
    await expect(createGoogleApi(f).revoke('t')).resolves.toBeUndefined();
  });
});

describe('mock Google API', () => {
  const api = createMockGoogleApi(() => 1000);
  it('round-trips with the fixed code and refresh token', async () => {
    expect(api.authUrl({ client, redirectUri: 'x', state: 'a b' })).toBe(
      '/api/google/callback?code=mock-code&state=a%20b',
    );
    const t = await api.exchangeCode({ client, code: 'mock-code', redirectUri: 'x' });
    expect(t.refreshToken).toBe('mock-refresh-token');
    const r = await api.refresh({ client, refreshToken: t.refreshToken! });
    expect(r.refreshToken).toBeNull();
  });
  it('fails like invalid_grant for other values', async () => {
    await expect(api.exchangeCode({ client, code: 'x', redirectUri: 'x' })).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    await expect(api.refresh({ client, refreshToken: 'x' })).rejects.toMatchObject({
      code: 'invalid_grant',
    });
  });
});
