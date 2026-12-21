import { type CruxResult } from '@/domain/growth/speed';
import { prisma } from '@/server/db';
import { RUM_METRICS, type RumMetric } from '@/domain/rum';

export type PsiView = {
  page: string;
  strategy: 'mobile' | 'desktop';
  perf: number | null;
  accessibility: number | null;
  seo: number | null;
  lcp: number | null;
  tbt: number | null;
  cls: number | null;
};

export type SpeedCompareData = {
  /** Origin-level Chrome UX Report p75 per device, from the newest day that has any. */
  cruxDay: string | null;
  crux: { phone: CruxResult | null; desktop: CruxResult | null };
  psiDay: string | null;
  psi: PsiView[];
};

const DAY = 86_400_000;

export async function getSpeedCompareData(now = new Date()): Promise<SpeedCompareData> {
  const from = new Date(now.getTime() - 14 * DAY);
  const cruxRows = await prisma.metricDaily.findMany({
    where: { source: 'crux', date: { gte: from }, dimsKey: { startsWith: 'scope=origin|' } },
    orderBy: { date: 'desc' },
  });
  const cruxDay = cruxRows[0]?.date.toISOString().slice(0, 10) ?? null;
  const pick = (ff: 'phone' | 'desktop'): CruxResult | null => {
    const metrics: Record<string, unknown> = {};
    for (const r of cruxRows) {
      if (
        r.date.toISOString().slice(0, 10) !== cruxDay ||
        r.dimsKey !== `scope=origin|formFactor=${ff}`
      )
        continue;
      if (RUM_METRICS.includes(r.metric as RumMetric)) metrics[r.metric] = Number(r.value);
    }
    return Object.keys(metrics).length ? (metrics as CruxResult) : null;
  };

  const last = await prisma.metricDaily.aggregate({
    where: { source: 'psi' },
    _max: { date: true },
  });
  const psiDate = last._max.date;
  const psiRows = psiDate
    ? await prisma.metricDaily.findMany({ where: { source: 'psi', date: psiDate } })
    : [];
  const grouped = new Map<string, PsiView>();
  for (const r of psiRows) {
    const d = r.dims as { page?: string; strategy?: string };
    if (!d.page || (d.strategy !== 'mobile' && d.strategy !== 'desktop')) continue;
    const g =
      grouped.get(r.dimsKey) ??
      ({
        page: d.page,
        strategy: d.strategy,
        perf: null,
        accessibility: null,
        seo: null,
        lcp: null,
        tbt: null,
        cls: null,
      } satisfies PsiView);
    const v = Number(r.value);
    if (r.metric === 'perf') g.perf = v;
    else if (r.metric === 'accessibility') g.accessibility = v;
    else if (r.metric === 'seo') g.seo = v;
    else if (r.metric === 'lcp') g.lcp = v;
    else if (r.metric === 'tbt') g.tbt = v;
    else if (r.metric === 'cls') g.cls = v;
    grouped.set(r.dimsKey, g);
  }
  return {
    cruxDay,
    crux: { phone: pick('phone'), desktop: pick('desktop') },
    psiDay: psiDate?.toISOString().slice(0, 10) ?? null,
    psi: [...grouped.values()].sort(
      (a, b) => a.page.localeCompare(b.page) || a.strategy.localeCompare(b.strategy),
    ),
  };
}
