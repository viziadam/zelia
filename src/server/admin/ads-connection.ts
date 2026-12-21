import { hasAdsScope } from '@/domain/growth/google';
import { writeAudit } from '@/server/audit';
import { getGoogleSetup } from '@/server/connectors/google/connection';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { prisma } from '@/server/db';
import {
  adsMockEnabled,
  getAdsConfig,
  liveClients,
  type AdsConfig,
} from '@/server/growth/ads-control';
import { ensureAdsConnection, recordRun } from '@/server/suppliers/runs';

export type AdsConnectionView = AdsConfig & {
  mock: boolean;
  googleTokenSet: boolean;
  metaTokenSet: boolean;
  /** Whether the Google connection was granted Google Ads access. */
  googleAdsScope: boolean;
  googleConnected: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
};

export async function getAdsConnectionView(): Promise<AdsConnectionView> {
  const [cfg, google, row] = await Promise.all([
    getAdsConfig(),
    getGoogleSetup(),
    prisma.integrationConnection.findUnique({ where: { type: 'ADS' } }),
  ]);
  const mock = adsMockEnabled();
  return {
    ...cfg,
    mock,
    googleAdsScope: mock || hasAdsScope(google.config.scopes),
    googleConnected: mock || !!google.secrets.refreshToken,
    lastTestAt: row?.lastTestAt?.toISOString() ?? null,
    lastTestOk: row?.lastTestOk ?? null,
  };
}

const CUSTOMER = /^\d{3}-?\d{3}-?\d{4}$/;
const META_ACCOUNT = /^(act_)?\d{5,30}$/;
const TOKEN = /^\S{10,600}$/;

export type SaveAdsInput = {
  googleDeveloperToken: string;
  clearGoogleToken: boolean;
  googleCustomerId: string;
  googleLoginCustomerId: string;
  metaAccessToken: string;
  clearMetaToken: boolean;
  metaAdAccountId: string;
};

function readSecrets(sealed: string | null | undefined): Record<string, string> {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1]),
    );
  } catch {
    return {};
  }
}

/** Saves ids and tokens. A blank token keeps the stored one; tokens are write-only and never audited. */
export async function saveAdsConnection(
  adminId: string,
  input: SaveAdsInput,
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const customer = input.googleCustomerId.trim();
  const login = input.googleLoginCustomerId.trim();
  const account = input.metaAdAccountId.trim();
  if (customer && !CUSTOMER.test(customer)) errors.googleCustomerId = 'invalid';
  if (login && !CUSTOMER.test(login)) errors.googleLoginCustomerId = 'invalid';
  if (account && !META_ACCOUNT.test(account)) errors.metaAdAccountId = 'invalid';
  const gTok = input.googleDeveloperToken.trim();
  const mTok = input.metaAccessToken.trim();
  if (!input.clearGoogleToken && gTok && !TOKEN.test(gTok)) errors.googleDeveloperToken = 'invalid';
  if (!input.clearMetaToken && mTok && !TOKEN.test(mTok)) errors.metaAccessToken = 'invalid';
  if (Object.keys(errors).length) return { ok: false, errors };

  const before = await getAdsConfig();
  const row = await ensureAdsConnection();
  const secrets = readSecrets(row.encryptedCredentials);
  if (input.clearGoogleToken) delete secrets.googleDeveloperToken;
  else if (gTok) secrets.googleDeveloperToken = gTok;
  if (input.clearMetaToken) delete secrets.metaAccessToken;
  else if (mTok) secrets.metaAccessToken = mTok;
  const config: AdsConfig = {
    googleCustomerId: customer.replace(/-/g, ''),
    googleLoginCustomerId: login.replace(/-/g, ''),
    metaAdAccountId: account.replace(/^act_/, ''),
  };
  await prisma.integrationConnection.update({
    where: { type: 'ADS' },
    data: {
      config,
      encryptedCredentials: Object.keys(secrets).length
        ? encryptSecret(JSON.stringify(secrets))
        : null,
      enabled: true,
      lastTestAt: null,
      lastTestOk: null,
    },
  });
  // The audit trail says that a token changed, never what it is.
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.ads.settings',
    entityType: 'IntegrationConnection',
    before: {
      googleTokenSet: before.googleTokenSet,
      metaTokenSet: before.metaTokenSet,
      googleCustomerId: before.googleCustomerId,
      metaAdAccountId: before.metaAdAccountId,
    },
    after: {
      googleTokenSet: !!secrets.googleDeveloperToken,
      metaTokenSet: !!secrets.metaAccessToken,
      googleCustomerId: config.googleCustomerId,
      metaAdAccountId: config.metaAdAccountId,
    },
  });
  return { ok: true };
}

export type TestAdsResult = {
  ok: boolean;
  platforms: Partial<Record<'google_ads' | 'meta', 'ok' | 'auth' | 'network' | 'currency'>>;
};

/** Read-only: lists the campaigns of every configured account and checks the currency is RON. */
export async function testAdsConnection(): Promise<TestAdsResult> {
  const clients = await liveClients();
  const platforms: TestAdsResult['platforms'] = {};
  for (const [platform, client] of Object.entries(clients) as [
    'google_ads' | 'meta',
    NonNullable<(typeof clients)['meta']>,
  ][]) {
    try {
      const snap = await client.snapshot();
      platforms[platform] = snap.currency === 'RON' ? 'ok' : 'currency';
    } catch (e) {
      platforms[platform] =
        e instanceof Error && 'code' in e && (e as { code: unknown }).code === 'unauthorized'
          ? 'auth'
          : 'network';
    }
  }
  const ok = Object.keys(platforms).length > 0 && Object.values(platforms).every((v) => v === 'ok');
  await ensureAdsConnection();
  await prisma.integrationConnection.update({
    where: { type: 'ADS' },
    data: { lastTestAt: new Date(), lastTestOk: ok },
  });
  await recordRun({
    connection: 'ADS',
    job: 'ads-test',
    ok,
    stats: { platforms },
    error: ok
      ? null
      : Object.entries(platforms)
          .map(([k, v]) => `${k}:${v}`)
          .join(', ') || 'not_connected',
  });
  return { ok, platforms };
}
