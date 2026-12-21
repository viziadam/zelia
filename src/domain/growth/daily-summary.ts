/**
 * Facts for the daily AI summary (S7.4). Only aggregated numbers go to the model: no customer, order, address or
 * e-mail data (SPEC-GROWTH legal rules). Pure.
 */
import type { Kpi } from './overview';

export type SummaryFacts = {
  /** "metric: value (previous X, +Y%)" lines, numbers already in plain units. */
  lines: string[];
  pendingRecommendations: number;
  appliedLast7Days: number;
};

const fmt = (k: Kpi, v: number | null): string => {
  if (v === null) return 'n/a';
  switch (k.key) {
    case 'ctr':
    case 'conversion':
      return `${(v / 100).toFixed(2)}%`;
    case 'position':
      return (v / 100).toFixed(1);
    case 'revenue':
      return `${(v / 100).toFixed(0)} RON`;
    default:
      return String(v);
  }
};

export function summaryFacts(
  kpis: readonly Kpi[],
  pendingRecommendations: number,
  appliedLast7Days: number,
): SummaryFacts {
  return {
    lines: kpis.map((k) => {
      const delta =
        k.deltaPercent === null ? '' : `, ${k.deltaPercent >= 0 ? '+' : ''}${k.deltaPercent}%`;
      const better = k.betterWhen === 'down' ? ' (lower is better)' : '';
      return `${k.key}${better}: ${fmt(k, k.value)} (previous period ${fmt(k, k.previous)}${delta})`;
    }),
    pendingRecommendations,
    appliedLast7Days,
  };
}

/** Five sentences at most: the model is told to write five, the page enforces the cap. */
export function limitSentences(text: string, max = 5): string {
  const parts = text
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  return parts.slice(0, max).join(' ');
}
