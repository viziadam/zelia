import { psiDue } from '@/domain/growth/speed';
import { prisma } from '@/server/db';
import { getCruxApi, getPsiApi } from '@/server/connectors/speed';
import { getGoogleApiKey } from '@/server/connectors/google/connection';
import { googleMockEnabled } from '@/server/connectors/google';
import { sitemapEntries } from '@/server/seo/sitemap';
import { getStoreInfo } from '@/server/store-settings';
import { recordRun } from '@/server/suppliers/runs';
import { collectCrux, collectPsi, type SpeedCollectResult } from './speed';
import { bucharestDay, bucharestParts } from './gsc-run';
import { prismaSpeedStore } from './speed-store';

const CRUX_LAST_KEY = 'crux.lastRunDay';
const RUN_HOUR = 3;

export type SpeedRunOutcome =
  ({ ok: true } & SpeedCollectResult) | { ok: false; code: 'no_key' | 'not_public' };

const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);

/** The pages that matter: home, one category, one product and the cart (the four Lighthouse pages of S4.5). */
export async function keyPages(): Promise<{ origin: string; urls: string[]; cart: string }> {
  const { siteUrl } = await getStoreInfo();
  const origin = new URL(siteUrl).origin;
  const entries = (await sitemapEntries('ro')).map((e) => e.loc);
  const path = (u: string) => new URL(u).pathname;
  const home = entries.find((u) => path(u) === '/') ?? `${origin}/`;
  const product = entries.find((u) => path(u).startsWith('/p/'));
  const category = entries.find((u) => {
    const p = path(u);
    return (
      p !== '/' &&
      !p.startsWith('/p/') &&
      !p.startsWith('/ghiduri') &&
      p.split('/').filter(Boolean).length === 1
    );
  });
  return {
    origin,
    urls: [home, category, product].filter((u): u is string => !!u),
    cart: `${origin}/cos`,
  };
}

async function prepare() {
  const { key } = await getGoogleApiKey();
  if (!key) return { ok: false as const, code: 'no_key' as const };
  const pages = await keyPages();
  if (!googleMockEnabled() && isLocal(pages.origin))
    return { ok: false as const, code: 'not_public' as const };
  return { ok: true as const, key, pages };
}

export async function runCruxCollection(now = new Date()): Promise<SpeedRunOutcome> {
  const p = await prepare();
  if (!p.ok) return p;
  const r = await collectCrux({
    api: getCruxApi(),
    store: prismaSpeedStore,
    apiKey: p.key,
    origin: p.pages.origin,
    urls: p.pages.urls,
    now,
  });
  await prisma.setting.upsert({
    where: { key: CRUX_LAST_KEY },
    create: { key: CRUX_LAST_KEY, value: bucharestDay(now) },
    update: { value: bucharestDay(now) },
  });
  await recordRun({
    connection: 'GOOGLE',
    job: 'crux-collect',
    ok: r.stopped === null || r.stopped === 'quota',
    stats: { asked: r.asked, stored: r.stored, noData: r.noData, rows: r.rows, stopped: r.stopped },
    error: r.stopped && r.stopped !== 'quota' ? `stopped: ${r.stopped}` : null,
  });
  return { ok: true, ...r };
}

export async function runPsiCollection(now = new Date()): Promise<SpeedRunOutcome> {
  const p = await prepare();
  if (!p.ok) return p;
  const r = await collectPsi({
    api: getPsiApi(),
    store: prismaSpeedStore,
    apiKey: p.key,
    urls: [...p.pages.urls, p.pages.cart],
    now,
  });
  await recordRun({
    connection: 'GOOGLE',
    job: 'psi-collect',
    ok: r.stopped === null || r.stopped === 'quota',
    stats: { asked: r.asked, stored: r.stored, noData: r.noData, rows: r.rows, stopped: r.stopped },
    error: r.stopped && r.stopped !== 'quota' ? `stopped: ${r.stopped}` : null,
  });
  return { ok: true, ...r };
}

export async function isCruxDue(now = new Date()): Promise<boolean> {
  const { day, hour } = bucharestParts(now);
  if (hour < RUN_HOUR) return false;
  const last = await prisma.setting.findUnique({ where: { key: CRUX_LAST_KEY } });
  if (last?.value === day) return false;
  return !!(await getGoogleApiKey()).key;
}

/** Weekly: the last PageSpeed day is a week old (or there is none), after 03:00 Bucharest time. */
export async function isPsiDue(now = new Date()): Promise<boolean> {
  if (bucharestParts(now).hour < RUN_HOUR) return false;
  const last = await prismaSpeedStore.lastPsiDay();
  if (!psiDue(last ? Date.parse(`${last}T00:00:00Z`) : null, now.getTime())) return false;
  return !!(await getGoogleApiKey()).key;
}
