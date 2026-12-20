import { prisma } from '@/server/db';
import { getGoogleAccessToken, getGoogleSetup } from '@/server/connectors/google/connection';
import { getMerchantApi } from '@/server/connectors/merchant';
import { recordRun } from '@/server/suppliers/runs';
import { collectMerchant, type MerchantCollectResult } from './merchant';
import { prismaMerchantStore } from './merchant-store';
import { bucharestDay, bucharestParts } from './gsc-run';

const LAST_RUN_KEY = 'merchant.lastRunDay';
const RUN_HOUR = 3;

export type MerchantRunOutcome =
  | ({ ok: true } & MerchantCollectResult)
  | { ok: false; code: 'not_connected' | 'no_merchant' | 'no_token' };

/** Reads every product's Merchant Center status and logs the run. Never throws. */
export async function runMerchantCollection(now = new Date()): Promise<MerchantRunOutcome> {
  const setup = await getGoogleSetup();
  if (!setup.secrets.refreshToken || !setup.client) return { ok: false, code: 'not_connected' };
  const merchantId = setup.config.selection.merchantId;
  if (!merchantId) return { ok: false, code: 'no_merchant' };
  const token = await getGoogleAccessToken(now.getTime());
  if (!token) return { ok: false, code: 'no_token' };
  const day = bucharestDay(now);
  const r = await collectMerchant({
    api: getMerchantApi(),
    store: prismaMerchantStore,
    accessToken: token,
    merchantId,
    day,
  });
  await prisma.setting.upsert({
    where: { key: LAST_RUN_KEY },
    create: { key: LAST_RUN_KEY, value: day },
    update: { value: day },
  });
  await recordRun({
    connection: 'GOOGLE',
    job: 'merchant-collect',
    ok: r.stopped === null || r.stopped === 'quota',
    stats: { pages: r.pages, products: r.products, errors: r.errors, stopped: r.stopped },
    error: r.stopped && r.stopped !== 'quota' ? `stopped: ${r.stopped}` : null,
  });
  return { ok: true, ...r };
}

/** Once a Bucharest day, after 03:00, while the connection and a Merchant account are set. */
export async function isMerchantDue(now = new Date()): Promise<boolean> {
  const { day, hour } = bucharestParts(now);
  if (hour < RUN_HOUR) return false;
  const last = await prisma.setting.findUnique({ where: { key: LAST_RUN_KEY } });
  if (last?.value === day) return false;
  const setup = await getGoogleSetup();
  return !!setup.secrets.refreshToken && !!setup.config.selection.merchantId;
}
