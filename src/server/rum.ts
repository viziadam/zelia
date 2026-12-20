import {
  RUM_DEVICES,
  RUM_METRICS,
  RUM_PAGE_TYPES,
  bucketIndex,
  p75FromBuckets,
  type RumDevice,
  type RumMetric,
  type RumPageType,
  type RumSample,
} from '@/domain/rum';
import { prisma } from '@/server/db';

const RETENTION_DAYS = 90;

/** UTC calendar day (the column is a DATE). */
export function utcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Counts one validated beacon into the day's histogram buckets. Nothing identifying is stored. */
export async function recordRum(sample: RumSample, now = new Date()): Promise<void> {
  const day = utcDay(now);
  await prisma.$transaction(
    sample.metrics.map(({ metric, units }) => {
      const bucket = bucketIndex(metric, units);
      return prisma.rumBucket.upsert({
        where: {
          day_metric_pageType_device_bucket: {
            day,
            metric,
            pageType: sample.pageType,
            device: sample.device,
            bucket,
          },
        },
        create: { day, metric, pageType: sample.pageType, device: sample.device, bucket, count: 1 },
        update: { count: { increment: 1 } },
      });
    }),
  );
}

export type RumCell = { p75: number | null; samples: number };
export type RumSummary = {
  days: number;
  /** pageType → device → metric → cell, only for combinations that have samples */
  cells: { pageType: RumPageType; device: RumDevice; metrics: Record<RumMetric, RumCell> }[];
  /** p75 over all page types, per device (what Google's field data is compared with). */
  overall: Record<RumDevice, Record<RumMetric, RumCell>>;
  /** Daily mobile LCP p75 (null where a day has no samples), oldest first. */
  trend: { day: string; p75: number | null; samples: number }[];
};

const emptyCell = (): RumCell => ({ p75: null, samples: 0 });

export async function getRumSummary(days: number, now = new Date()): Promise<RumSummary> {
  const today = utcDay(now);
  const from = new Date(today.getTime() - (days - 1) * 86_400_000);
  const rows = await prisma.rumBucket.findMany({ where: { day: { gte: from, lte: today } } });

  const group = new Map<string, { bucket: number; count: number }[]>();
  const trendRows = new Map<string, { bucket: number; count: number }[]>();
  for (const r of rows) {
    const key = `${r.pageType}|${r.device}|${r.metric}`;
    (group.get(key) ?? group.set(key, []).get(key)!).push(r);
    if (r.metric === 'LCP' && r.device === 'mobile') {
      const d = r.day.toISOString().slice(0, 10);
      (trendRows.get(d) ?? trendRows.set(d, []).get(d)!).push(r);
    }
  }

  const cells: RumSummary['cells'] = [];
  for (const pageType of RUM_PAGE_TYPES) {
    for (const device of RUM_DEVICES) {
      const metrics = {} as Record<RumMetric, RumCell>;
      let any = false;
      for (const metric of RUM_METRICS) {
        const list = group.get(`${pageType}|${device}|${metric}`);
        if (!list) {
          metrics[metric] = emptyCell();
          continue;
        }
        any = true;
        metrics[metric] = {
          p75: p75FromBuckets(metric, list),
          samples: list.reduce((a, b) => a + b.count, 0),
        };
      }
      if (any) cells.push({ pageType, device, metrics });
    }
  }

  const overall = {} as RumSummary['overall'];
  for (const device of RUM_DEVICES) {
    overall[device] = {} as Record<RumMetric, RumCell>;
    for (const metric of RUM_METRICS) {
      const list = rows.filter((r) => r.device === device && r.metric === metric);
      overall[device][metric] = {
        p75: p75FromBuckets(metric, list),
        samples: list.reduce((a, b) => a + b.count, 0),
      };
    }
  }

  const trend: RumSummary['trend'] = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(from.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const list = trendRows.get(d) ?? [];
    trend.push({
      day: d,
      p75: p75FromBuckets('LCP', list),
      samples: list.reduce((a, b) => a + b.count, 0),
    });
  }
  return { days, cells, overall, trend };
}

/** Drops buckets older than the retention window; returns the number of rows removed. */
export async function pruneRum(now = new Date()): Promise<number> {
  const cutoff = new Date(utcDay(now).getTime() - RETENTION_DAYS * 86_400_000);
  const r = await prisma.rumBucket.deleteMany({ where: { day: { lt: cutoff } } });
  return r.count;
}
