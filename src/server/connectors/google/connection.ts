import { randomBytes } from 'node:crypto';
import {
  EMPTY_SELECTION,
  GOOGLE_SCOPES,
  REQUIRED_SCOPES,
  accessTokenValid,
  googleStatus,
  newOAuthStateId,
  oauthStateValid,
  type GoogleSelection,
  type GoogleStatus,
} from '@/domain/growth/google';
import { prisma } from '@/server/db';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { absoluteUrl } from '@/server/email/send-account-email';
import { signToken, verifyToken } from '@/server/signed-token';
import { ensureGoogleConnection } from '@/server/suppliers/runs';
import { GoogleApiError, getGoogleApi, type GoogleClient } from './index';

const STATE_PURPOSE = 'google-oauth';
const CALLBACK_PATH = '/api/google/callback';

/** The encrypted blob: everything that is a credential. Selected properties and the scopes live in `config`. */
type Secrets = {
  clientId?: string;
  clientSecret?: string;
  /** Google Cloud API key for the public APIs (Chrome UX Report, PageSpeed Insights). */
  apiKey?: string;
  refreshToken?: string;
  accessToken?: string;
  expiresAt?: number;
};

/** The credentials that survive a (re)connect or disconnect: the admin-entered client and the API key. */
const durable = (setup: { clientSource: 'admin' | 'env' | null; secrets: Secrets }): Secrets => ({
  ...(setup.clientSource === 'admin'
    ? { clientId: setup.secrets.clientId, clientSecret: setup.secrets.clientSecret }
    : {}),
  ...(setup.secrets.apiKey ? { apiKey: setup.secrets.apiKey } : {}),
});

const seal = (s: Secrets): string => encryptSecret(JSON.stringify(s));
function open(sealed: string | null | undefined): Secrets {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    return {
      clientId: str(raw.clientId),
      clientSecret: str(raw.clientSecret),
      apiKey: str(raw.apiKey),
      refreshToken: str(raw.refreshToken),
      accessToken: str(raw.accessToken),
      expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : undefined,
    };
  } catch {
    return {};
  }
}

type Config = {
  selection: GoogleSelection;
  scopes: string[];
  email: string | null;
  connectedAt: string | null;
};

function readConfig(raw: unknown): Config {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const sel = (c.selection && typeof c.selection === 'object' ? c.selection : {}) as Record<
    string,
    unknown
  >;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    selection: {
      gscSite: str(sel.gscSite),
      ga4Property: str(sel.ga4Property),
      merchantId: str(sel.merchantId),
    },
    scopes: Array.isArray(c.scopes)
      ? c.scopes.filter((s): s is string => typeof s === 'string')
      : [],
    email: typeof c.email === 'string' ? c.email : null,
    connectedAt: typeof c.connectedAt === 'string' ? c.connectedAt : null,
  };
}

export type GoogleSetup = {
  client: GoogleClient | null;
  clientSource: 'admin' | 'env' | null;
  secrets: Secrets;
  config: Config;
  status: GoogleStatus;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
};

/** The stored connection, decrypted. The admin-entered client wins over the environment fallback. */
export async function getGoogleSetup(): Promise<GoogleSetup> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'GOOGLE' } });
  const secrets = open(row?.encryptedCredentials);
  const config = readConfig(row?.config);
  let client: GoogleClient | null = null;
  let clientSource: GoogleSetup['clientSource'] = null;
  if (secrets.clientId && secrets.clientSecret) {
    client = { clientId: secrets.clientId, clientSecret: secrets.clientSecret };
    clientSource = 'admin';
  } else if (process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET) {
    client = {
      clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
      clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    };
    clientSource = 'env';
  }
  return {
    client,
    clientSource,
    secrets,
    config,
    status: googleStatus({
      hasClient: !!client,
      hasRefreshToken: !!secrets.refreshToken,
      grantedScopes: config.scopes,
      selection: config.selection,
    }),
    lastTestAt: row?.lastTestAt ?? null,
    lastTestOk: row?.lastTestOk ?? null,
  };
}

async function write(secrets: Secrets, config: Config) {
  await ensureGoogleConnection();
  await prisma.integrationConnection.update({
    where: { type: 'GOOGLE' },
    data: { encryptedCredentials: seal(secrets), config: { ...config }, enabled: true },
  });
}

/** Stores the OAuth client. An empty secret keeps the stored one; a new client id drops the old tokens. */
export async function saveGoogleClient(input: {
  clientId: string;
  clientSecret: string;
}): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const clientId = input.clientId.trim();
  const errors: Record<string, string> = {};
  if (clientId.length < 10 || clientId.length > 200 || /\s/.test(clientId))
    errors.clientId = 'invalid';
  const setup = await getGoogleSetup();
  const stored = setup.clientSource === 'admin' ? setup.secrets : {};
  const secret =
    input.clientSecret.trim() || (stored.clientId === clientId ? stored.clientSecret : '');
  if (!secret) errors.clientSecret = 'required';
  else if (secret.length > 200 || /\s/.test(secret)) errors.clientSecret = 'invalid';
  if (Object.keys(errors).length) return { ok: false, errors };
  const same = stored.clientId === clientId;
  await write(
    {
      clientId,
      clientSecret: secret,
      ...(setup.secrets.apiKey ? { apiKey: setup.secrets.apiKey } : {}),
      ...(same
        ? {
            refreshToken: stored.refreshToken,
            accessToken: stored.accessToken,
            expiresAt: stored.expiresAt,
          }
        : {}),
    },
    same ? setup.config : readConfig({}),
  );
  return { ok: true };
}

const redirectUri = () => absoluteUrl(CALLBACK_PATH);

/** The address to send the owner to; null without a client. */
export async function startGoogleConnect(
  adminId: string,
  opts: { ads?: boolean } = {},
): Promise<string | null> {
  const { client } = await getGoogleSetup();
  if (!client) return null;
  const state = signToken(
    STATE_PURPOSE,
    newOAuthStateId(adminId, Date.now(), randomBytes(12).toString('base64url')),
  );
  return getGoogleApi().authUrl({
    client,
    redirectUri: await redirectUri(),
    state,
    ...(opts.ads ? { scopes: [...REQUIRED_SCOPES, ...GOOGLE_SCOPES.ads] } : {}),
  });
}

export type FinishResult =
  { ok: true } | { ok: false; code: 'state' | 'no_client' | 'exchange' | 'no_refresh' };

/** Completes the round trip: checks the state, trades the code for tokens and stores them encrypted. */
export async function finishGoogleConnect(
  adminId: string,
  code: string,
  state: string | null,
): Promise<FinishResult> {
  if (!oauthStateValid(verifyToken(STATE_PURPOSE, state), adminId, Date.now()))
    return { ok: false, code: 'state' };
  const setup = await getGoogleSetup();
  if (!setup.client) return { ok: false, code: 'no_client' };
  const api = getGoogleApi();
  let tokens;
  try {
    tokens = await api.exchangeCode({
      client: setup.client,
      code,
      redirectUri: await redirectUri(),
    });
  } catch {
    return { ok: false, code: 'exchange' };
  }
  const refreshToken = tokens.refreshToken ?? setup.secrets.refreshToken;
  if (!refreshToken) return { ok: false, code: 'no_refresh' };
  const email = await api.userEmail(tokens.accessToken).catch(() => null);
  await write(
    {
      ...durable(setup),
      refreshToken,
      accessToken: tokens.accessToken,
      expiresAt: tokens.expiresAt,
    },
    { ...setup.config, scopes: tokens.scopes, email, connectedAt: new Date().toISOString() },
  );
  return { ok: true };
}

/**
 * A usable access token for the collectors (S6.2+); refreshes and stores a new one when needed. When Google
 * says the grant is gone (revoked, expired), the refresh token is dropped so the admin shows "reconnect".
 */
export async function getGoogleAccessToken(now = Date.now()): Promise<string | null> {
  const setup = await getGoogleSetup();
  const { secrets, client } = setup;
  if (!client || !secrets.refreshToken) return null;
  if (secrets.accessToken && accessTokenValid(secrets.expiresAt, now)) return secrets.accessToken;
  try {
    const t = await getGoogleApi().refresh({ client, refreshToken: secrets.refreshToken });
    await write(
      {
        ...durable(setup),
        refreshToken: secrets.refreshToken,
        accessToken: t.accessToken,
        expiresAt: t.expiresAt,
      },
      setup.config,
    );
    return t.accessToken;
  } catch (e) {
    if (e instanceof GoogleApiError && e.code === 'invalid_grant') {
      await write(durable(setup), { ...setup.config, scopes: [], connectedAt: null });
    }
    return null;
  }
}

export type GoogleChoices = {
  sites: string[];
  ga4: { id: string; name: string }[];
  merchant: { id: string; name: string }[];
  /** Lists that Google refused (e.g. the API is not enabled in the Cloud project). */
  failed: ('sites' | 'ga4' | 'merchant')[];
};

export async function loadGoogleChoices(): Promise<GoogleChoices | null> {
  const token = await getGoogleAccessToken();
  if (!token) return null;
  const api = getGoogleApi();
  const failed: GoogleChoices['failed'] = [];
  const guard = async <T>(key: GoogleChoices['failed'][number], p: Promise<T[]>): Promise<T[]> =>
    p.catch(() => {
      failed.push(key);
      return [] as T[];
    });
  const [sites, ga4, merchant] = await Promise.all([
    guard('sites', api.listSites(token)),
    guard('ga4', api.listGa4Properties(token)),
    guard('merchant', api.listMerchantAccounts(token)),
  ]);
  return { sites, ga4, merchant, failed };
}

export async function saveGoogleSelection(selection: GoogleSelection): Promise<void> {
  const setup = await getGoogleSetup();
  await write(setup.secrets, { ...setup.config, selection });
}

/** Forgets the grant at Google and here; the OAuth client stays so reconnecting is one click. */
export async function disconnectGoogle(): Promise<void> {
  const setup = await getGoogleSetup();
  const token = setup.secrets.refreshToken ?? setup.secrets.accessToken;
  if (token) await getGoogleApi().revoke(token);
  await write(durable(setup), {
    selection: EMPTY_SELECTION,
    scopes: [],
    email: null,
    connectedAt: null,
  });
}

export type ApiKeySource = 'admin' | 'env' | null;

/** The Google Cloud API key for the Chrome UX Report and PageSpeed Insights (S6.4); the admin-entered one wins. */
export async function getGoogleApiKey(): Promise<{ key: string | null; source: ApiKeySource }> {
  const { secrets } = await getGoogleSetup();
  if (secrets.apiKey) return { key: secrets.apiKey, source: 'admin' };
  const env = process.env.GOOGLE_PSI_API_KEY?.trim();
  return env ? { key: env, source: 'env' } : { key: null, source: null };
}

/** Stores (or, with an empty value and `clear`, removes) the API key. Returns false for an unusable key. */
export async function saveGoogleApiKey(input: {
  apiKey: string;
  clear: boolean;
}): Promise<boolean> {
  const setup = await getGoogleSetup();
  const key = input.apiKey.trim();
  if (!input.clear && !key) return true; // empty keeps the stored key
  if (!input.clear && (key.length < 20 || key.length > 200 || /\s/.test(key))) return false;
  const secrets: Secrets = { ...setup.secrets };
  if (input.clear) delete secrets.apiKey;
  else secrets.apiKey = key;
  await write(secrets, setup.config);
  return true;
}
