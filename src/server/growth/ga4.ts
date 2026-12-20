import { ga4Range, normalizeGa4Rows, type MetricRow } from '@/domain/growth/ga4';
import { GoogleApiError } from '@/server/connectors/google';
import type { Ga4Api } from '@/server/connectors/ga4';

export interface Ga4Store {
  getCursor(): Promise<string | null>;
  setCursor(day: string): Promise<void>;
  /** Replaces every GA4 row between the two days (inclusive), so a repeated fetch never duplicates. */
  replaceRange(start: string, end: string, rows: MetricRow[]): Promise<void>;
}

export type Ga4CollectResult = {
  start: string | null;
  end: string | null;
  rows: number;
  cursor: string | null;
  stopped: 'quota' | 'auth' | 'error' | null;
};

/** One GA4 collection run: one report for the whole range; on any error nothing is replaced and the cursor stays. */
export async function collectGa4(a: {
  api: Ga4Api;
  store: Ga4Store;
  accessToken: string;
  property: string;
  now?: Date;
}): Promise<Ga4CollectResult> {
  const cursor = await a.store.getCursor();
  const range = ga4Range({ now: a.now ?? new Date(), cursor });
  const result: Ga4CollectResult = { start: null, end: null, rows: 0, cursor, stopped: null };
  if (!range) return result;
  try {
    const raw = await a.api.runReport({
      accessToken: a.accessToken,
      property: a.property,
      startDate: range.start,
      endDate: range.end,
    });
    const rows = normalizeGa4Rows(raw);
    await a.store.replaceRange(range.start, range.end, rows);
    await a.store.setCursor(range.end);
    return {
      start: range.start,
      end: range.end,
      rows: rows.length,
      cursor: range.end,
      stopped: null,
    };
  } catch (e) {
    result.stopped =
      e instanceof GoogleApiError && (e.code === 'quota' || e.code === 'auth') ? e.code : 'error';
    return result;
  }
}
