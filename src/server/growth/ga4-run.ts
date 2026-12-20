import { prisma } from '@/server/db';
import { getGa4Api } from '@/server/connectors/ga4';
import { getGoogleAccessToken, getGoogleSetup } from '@/server/connectors/google/connection';
import { recordRun } from '@/server/suppliers/runs';
import { collectGa4, type Ga4CollectResult } from './ga4';
import { prismaGa4Store } from './ga4-store';
import { bucharestDay, bucharestParts } from './gsc-run';

const LAST_RUN_KEY = 'ga4.lastRunDay';
const RUN_HOUR = 3;

export type Ga4RunOutcome =
  | ({ ok: true } & Ga4CollectResult)
  | { ok: false; code: 'not_connected' | 'no_property' | 'no_token' };

/** Fetches the next GA4 numbers and logs the run on the integration. */
export async function runGa4Collection(now = new Date()): Promise<Ga4RunOutcome> {
  const setup = await getGoogleSetup();
  if (!setup.secrets.refreshToken || !setup.client) return { ok: false, code: 'not_connected' };
  const property = setup.config.selection.ga4Property;
  if (!property) return { ok: false, code: 'no_property' };
  const token = await getGoogleAccessToken(now.getTime());
  if (!token) return { ok: false, code: 'no_token' };
  const r = await collectGa4({
    api: getGa4Api(),
    store: prismaGa4Store,
    accessToken: token,
    property,
    now,
  });
  await prisma.setting.upsert({
    where: { key: LAST_RUN_KEY },
    create: { key: LAST_RUN_KEY, value: bucharestDay(now) },
    update: { value: bucharestDay(now) },
  });
  await recordRun({
    connection: 'GOOGLE',
    job: 'ga4-collect',
    ok: r.stopped === null || r.stopped === 'quota',
    stats: { start: r.start, end: r.end, rows: r.rows, stopped: r.stopped },
    error: r.stopped && r.stopped !== 'quota' ? `stopped: ${r.stopped}` : null,
  });
  return { ok: true, ...r };
}

/** True once per Bucharest day, after 03:00, while a GA4 property is selected. */
export async function isGa4Due(now = new Date()): Promise<boolean> {
  const { day, hour } = bucharestParts(now);
  if (hour < RUN_HOUR) return false;
  const last = await prisma.setting.findUnique({ where: { key: LAST_RUN_KEY } });
  if (last?.value === day) return false;
  const setup = await getGoogleSetup();
  return !!setup.secrets.refreshToken && !!setup.config.selection.ga4Property;
}
