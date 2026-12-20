import {
  GSC_MAX_DAYS_PER_RUN,
  GSC_ROWS_PER_DAY,
  normalizeRows,
  plannedDays,
  type SearchRow,
} from '@/domain/growth/gsc';
import { GoogleApiError } from '@/server/connectors/google';
import type { GscApi } from '@/server/connectors/gsc';

/** Where the collector keeps its progress and the rows; the database implementation is `prismaGscStore`. */
export interface GscStore {
  getCursor(): Promise<string | null>;
  setCursor(day: string): Promise<void>;
  /** Replaces everything stored for the day, so fetching a day twice never duplicates. */
  replaceDay(day: string, rows: SearchRow[]): Promise<void>;
}

export type GscCollectResult = {
  days: number;
  rows: number;
  /** The last day fetched successfully. */
  cursor: string | null;
  /** Why the run ended early; null when it did all it planned. */
  stopped: 'quota' | 'auth' | 'error' | null;
};

/**
 * One collection run (SPEC-GROWTH chapter 7): the planned days oldest first, one request per day. A quota
 * error stops the run gently; the cursor stays on the last finished day, so the next run carries on from there.
 */
export async function collectSearchConsole(a: {
  api: GscApi;
  store: GscStore;
  accessToken: string;
  site: string;
  now?: Date;
  maxDays?: number;
  rowsPerDay?: number;
}): Promise<GscCollectResult> {
  const now = a.now ?? new Date();
  let cursor = await a.store.getCursor();
  const days = plannedDays({ now, cursor, maxDays: a.maxDays ?? GSC_MAX_DAYS_PER_RUN });
  const result: GscCollectResult = { days: 0, rows: 0, cursor, stopped: null };
  for (const day of days) {
    try {
      const raw = await a.api.queryDay({
        accessToken: a.accessToken,
        site: a.site,
        day,
        rowLimit: a.rowsPerDay ?? GSC_ROWS_PER_DAY,
      });
      const rows = normalizeRows(raw);
      await a.store.replaceDay(day, rows);
      result.days += 1;
      result.rows += rows.length;
      if (!cursor || day > cursor) {
        cursor = day;
        await a.store.setCursor(day);
      }
      result.cursor = cursor;
    } catch (e) {
      result.stopped =
        e instanceof GoogleApiError
          ? e.code === 'quota'
            ? 'quota'
            : e.code === 'auth'
              ? 'auth'
              : 'error'
          : 'error';
      break;
    }
  }
  return result;
}
