import type { Prisma } from '@/generated/prisma/client';
import {
  isFeedSyncDue,
  priceColumns,
  type FeedConfig,
  type FeedRow,
  type FeedRowError,
} from '@/domain/supplier-feed';
import { prisma } from '@/server/db';
import { getFeedSetup, getSupplierConfig } from '@/server/suppliers';
import { loadFeed } from './feed';
import { ensureSupplierConnection, recordRun } from './runs';

export const FEED_JOB = 'feed-sync';
/** The lists shown to the operator are capped so a broken mapping cannot bloat the log. */
const LIST_LIMIT = 500;
const BATCH = 200;

export type FeedSyncStats = {
  rows: number;
  matched: number;
  stockUpdated: number;
  stockUnchanged: number;
  priceUpdated: number;
  unmatched: number;
  missing: number;
  zeroed: number;
  errors: number;
};

export type FeedSyncResult =
  | { ok: true; stats: FeedSyncStats; unmatched: string[]; missing: string[] }
  | { ok: false; code: string };

/**
 * Applies a read feed to the catalogue: each row is matched to a product by its supplier SKU
 * (falling back to our own SKU while a product is not mapped yet), the stock and — when the feed
 * has one — the supplier's forint price are written. Rows that match nothing are listed; products
 * mapped to a supplier SKU that the feed no longer has are listed too (and zeroed on request).
 * Nothing is written for an empty feed, so a broken export can never empty the shop.
 */
export async function applyFeedRows(
  rows: FeedRow[],
  config: Pick<FeedConfig, 'priceKind' | 'missingAsZero'>,
  now = new Date(),
): Promise<{ stats: Omit<FeedSyncStats, 'errors'>; unmatched: string[]; missing: string[] }> {
  const skus = rows.map((r) => r.sku);
  const inFeed = new Set(skus);
  const products = await prisma.product.findMany({
    where: { OR: [{ supplierSku: { in: skus } }, { sku: { in: skus } }] },
    select: {
      id: true,
      sku: true,
      supplierSku: true,
      supplierStock: true,
      supplierPriceNetHuf: true,
      supplierPriceGrossHuf: true,
    },
  });
  const bySupplierSku = new Map(
    products.filter((p) => p.supplierSku).map((p) => [p.supplierSku!, p]),
  );
  const byOwnSku = new Map(products.map((p) => [p.sku, p]));

  const stats = {
    rows: rows.length,
    matched: 0,
    stockUpdated: 0,
    stockUnchanged: 0,
    priceUpdated: 0,
    unmatched: 0,
    missing: 0,
    zeroed: 0,
  };
  const unmatched: string[] = [];
  const touched = new Set<string>();
  const writes: Prisma.PrismaPromise<unknown>[] = [];

  for (const row of rows) {
    const p = bySupplierSku.get(row.sku) ?? byOwnSku.get(row.sku);
    if (!p) {
      stats.unmatched++;
      if (unmatched.length < LIST_LIMIT) unmatched.push(row.sku);
      continue;
    }
    stats.matched++;
    touched.add(p.id);
    const data: Prisma.ProductUpdateInput = { supplierStockSyncedAt: now };
    if (p.supplierStock === row.quantity) stats.stockUnchanged++;
    else {
      stats.stockUpdated++;
      data.supplierStock = row.quantity;
    }
    // TODO(owner-decision): only the supplier's forint price is stored; the selling price is not recalculated.
    if (row.priceHuf !== null) {
      const cols = priceColumns(row.priceHuf, config.priceKind);
      const changed =
        (cols.supplierPriceNetHuf !== undefined &&
          cols.supplierPriceNetHuf !== p.supplierPriceNetHuf) ||
        (cols.supplierPriceGrossHuf !== undefined &&
          cols.supplierPriceGrossHuf !== p.supplierPriceGrossHuf);
      if (changed) {
        stats.priceUpdated++;
        Object.assign(data, cols);
      }
    }
    writes.push(prisma.product.update({ where: { id: p.id }, data }));
  }

  // Products the supplier no longer lists: reported, and set to zero stock only when asked.
  const gone = (
    await prisma.product.findMany({
      where: { supplierSku: { not: null }, id: { notIn: [...touched] } },
      select: { id: true, supplierSku: true, supplierStock: true },
    })
  ).filter((p) => !inFeed.has(p.supplierSku!));
  stats.missing = gone.length;
  const missing = gone.slice(0, LIST_LIMIT).map((p) => p.supplierSku!);
  if (config.missingAsZero)
    for (const p of gone) {
      if (p.supplierStock === 0) continue;
      stats.zeroed++;
      writes.push(
        prisma.product.update({
          where: { id: p.id },
          data: { supplierStock: 0, supplierStockSyncedAt: now },
        }),
      );
    }

  for (let i = 0; i < writes.length; i += BATCH)
    await prisma.$transaction(writes.slice(i, i + BATCH));
  return { stats, unmatched, missing };
}

const codeOf = (e: FeedRowError) => e.code;

/** Fetches the feed now and applies it; the outcome is recorded as a run on the Integrations page. */
export async function runFeedSync(now = new Date()): Promise<FeedSyncResult> {
  const { config, creds } = await getFeedSetup();
  if (!creds) {
    await recordRun({ job: FEED_JOB, ok: false, error: 'no_feed_url' });
    return { ok: false, code: 'no_feed_url' };
  }
  const loaded = await loadFeed(creds, config);
  if (!loaded.ok) {
    await recordRun({ job: FEED_JOB, ok: false, error: loaded.code });
    return { ok: false, code: loaded.code };
  }
  const { rows, errors } = loaded.parsed;
  if (rows.length === 0) {
    await recordRun({
      job: FEED_JOB,
      ok: false,
      error: 'empty_feed',
      stats: { errors: errors.length },
    });
    return { ok: false, code: 'empty_feed' };
  }
  const applied = await applyFeedRows(rows, config, now);
  const stats: FeedSyncStats = { ...applied.stats, errors: errors.length };
  const logs: Parameters<typeof recordRun>[0]['logs'] = [];
  if (applied.unmatched.length)
    logs.push({ level: 'warn', message: 'unmatched', data: { skus: applied.unmatched } });
  if (applied.missing.length)
    logs.push({ level: 'warn', message: 'missing', data: { skus: applied.missing } });
  if (errors.length)
    logs.push({
      level: 'warn',
      message: 'row_errors',
      data: { sample: errors.slice(0, 20).map((e) => `${e.at}:${codeOf(e)}`) },
    });
  await recordRun({ job: FEED_JOB, ok: true, stats, logs });
  return { ok: true, stats, unmatched: applied.unmatched, missing: applied.missing };
}

/** The worker's call: only when the feed mode is on and the interval has passed since the last run. */
export async function runFeedSyncIfDue(now = new Date()): Promise<FeedSyncResult | null> {
  const supplier = await getSupplierConfig();
  if (supplier.adapterId !== 'feed') return null;
  const { config } = await getFeedSetup();
  const conn = await ensureSupplierConnection();
  const last = await prisma.integrationRun.findFirst({
    where: { connectionId: conn.id, job: FEED_JOB },
    orderBy: { startedAt: 'desc' },
    select: { startedAt: true },
  });
  if (!isFeedSyncDue(last?.startedAt ?? null, config.intervalMinutes, now)) return null;
  return runFeedSync(now);
}

export type FeedReport = {
  at: Date;
  ok: boolean;
  error: string | null;
  stats: Partial<FeedSyncStats>;
  unmatched: string[];
  missing: string[];
} | null;

/** The newest feed run with the SKU lists it found (for the Integrations page). */
export async function latestFeedReport(job: string = FEED_JOB): Promise<FeedReport> {
  const conn = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  if (!conn) return null;
  const run = await prisma.integrationRun.findFirst({
    where: { connectionId: conn.id, job },
    orderBy: { startedAt: 'desc' },
    include: { logs: true },
  });
  if (!run) return null;
  const list = (msg: string): string[] => {
    const d = run.logs.find((l) => l.message === msg)?.data as { skus?: unknown } | null;
    return Array.isArray(d?.skus) ? d.skus.filter((s): s is string => typeof s === 'string') : [];
  };
  return {
    at: run.startedAt,
    ok: run.status === 'SUCCESS',
    error: run.error,
    stats: (run.stats ?? {}) as Partial<FeedSyncStats>,
    unmatched: list('unmatched'),
    missing: list('missing'),
  };
}
