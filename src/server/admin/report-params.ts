import { currentMonth, dateRange, monthRange } from '@/domain/reports';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';

export type ReportParams = {
  /** The half-open range; null when the query is malformed. */
  range: { from: Date; to: Date } | null;
  /** The inputs as the form shows them. */
  month: string;
  from: string;
  to: string;
  /** What the range is called in file names. */
  slug: string;
};

const one = (v: string | string[] | null | undefined): string =>
  (Array.isArray(v) ? v[0] : v)?.trim() ?? '';

/** Reads `month`, or `from` and `to` (which win), from a query; the current month by default. */
export function readReportParams(
  q: Record<string, string | string[] | null | undefined>,
  now = new Date(),
): ReportParams {
  const from = one(q.from);
  const to = one(q.to);
  if (from && to)
    return {
      range: dateRange(from, to, SHOP_TIME_ZONE),
      month: '',
      from,
      to,
      slug: `${from}_${to}`,
    };
  const month = one(q.month) || currentMonth(now, SHOP_TIME_ZONE);
  return { range: monthRange(month, SHOP_TIME_ZONE), month, from: '', to: '', slug: month };
}
