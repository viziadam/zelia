import { prisma } from '@/server/db';
import { getGoogleAccessToken, getGoogleSetup } from '@/server/connectors/google/connection';
import { getGscApi } from '@/server/connectors/gsc';
import { recordRun } from '@/server/suppliers/runs';
import { collectSearchConsole, type GscCollectResult } from './gsc';
import { prismaGscStore } from './gsc-store';

const LAST_RUN_KEY = 'gsc.lastRunDay';
/** The nightly run starts after 03:00 Bucharest time (SPEC-GROWTH chapter 2). */
const RUN_HOUR = 3;

export type GscRunOutcome =
  ({ ok: true } & GscCollectResult) | { ok: false; code: 'not_connected' | 'no_site' | 'no_token' };

/** Fetches the next days of Search Console data and logs the run on the integration. Never throws. */
export async function runGscCollection(now = new Date()): Promise<GscRunOutcome> {
  const setup = await getGoogleSetup();
  if (!setup.secrets.refreshToken || !setup.client) return { ok: false, code: 'not_connected' };
  const site = setup.config.selection.gscSite;
  if (!site) return { ok: false, code: 'no_site' };
  const token = await getGoogleAccessToken(now.getTime());
  if (!token) return { ok: false, code: 'no_token' };
  const r = await collectSearchConsole({
    api: getGscApi(),
    store: prismaGscStore,
    accessToken: token,
    site,
    now,
  });
  await prisma.setting.upsert({
    where: { key: LAST_RUN_KEY },
    create: { key: LAST_RUN_KEY, value: bucharestDay(now) },
    update: { value: bucharestDay(now) },
  });
  await recordRun({
    connection: 'GOOGLE',
    job: 'gsc-collect',
    ok: r.stopped === null || r.stopped === 'quota',
    stats: { days: r.days, rows: r.rows, cursor: r.cursor, stopped: r.stopped },
    error: r.stopped && r.stopped !== 'quota' ? `stopped: ${r.stopped}` : null,
  });
  return { ok: true, ...r };
}

export const bucharestParts = (d: Date) => {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
};
export const bucharestDay = (d: Date): string => bucharestParts(d).day;

/** True once per Bucharest day, after 03:00, while the connection and a Search Console site are set. */
export async function isGscDue(now = new Date()): Promise<boolean> {
  const { day, hour } = bucharestParts(now);
  if (hour < RUN_HOUR) return false;
  const last = await prisma.setting.findUnique({ where: { key: LAST_RUN_KEY } });
  if (last?.value === day) return false;
  const setup = await getGoogleSetup();
  return !!setup.secrets.refreshToken && !!setup.config.selection.gscSite;
}
