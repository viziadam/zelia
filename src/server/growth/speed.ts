import {
  cruxRows,
  parseCrux,
  parsePsi,
  psiRows,
  type FormFactor,
  type SpeedRow,
} from '@/domain/growth/speed';
import { GoogleApiError } from '@/server/connectors/google';
import type { CruxApi, PsiApi } from '@/server/connectors/speed';

export interface SpeedStore {
  /**
   * Stores the rows of one source for one day. Rows with the same key on that day are replaced, so
   * collecting twice never duplicates; other keys of the day stay.
   */
  saveRows(source: 'crux' | 'psi', day: string, rows: SpeedRow[]): Promise<void>;
  /** The newest day with PageSpeed rows, `YYYY-MM-DD`, or null. */
  lastPsiDay(): Promise<string | null>;
}

export type SpeedCollectResult = {
  /** Targets (CrUX: origin/URL × device; PSI: page × strategy) asked for. */
  asked: number;
  /** Targets that gave data. */
  stored: number;
  /** Targets Google had no data for (normal for low-traffic URLs). */
  noData: number;
  rows: number;
  stopped: 'quota' | 'auth' | 'error' | null;
};

const stopReason = (e: unknown): 'quota' | 'auth' | 'error' =>
  e instanceof GoogleApiError && (e.code === 'quota' || e.code === 'auth') ? e.code : 'error';

const pathOf = (url: string): string => {
  try {
    return new URL(url).pathname || '/';
  } catch {
    return url;
  }
};

/** Daily Chrome UX Report run: the origin and the key pages, phone and desktop. A quota error stops the run. */
export async function collectCrux(a: {
  api: CruxApi;
  store: SpeedStore;
  apiKey: string;
  origin: string;
  urls: string[];
  now?: Date;
  sleep?: (ms: number) => Promise<void>;
}): Promise<SpeedCollectResult> {
  const day = (a.now ?? new Date()).toISOString().slice(0, 10);
  const sleep = a.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const targets: { scope: string; target: { origin: string } | { url: string } }[] = [
    { scope: 'origin', target: { origin: a.origin } },
    ...a.urls.map((url) => ({ scope: `url:${pathOf(url)}`, target: { url } })),
  ];
  const result: SpeedCollectResult = { asked: 0, stored: 0, noData: 0, rows: 0, stopped: null };
  const rows: SpeedRow[] = [];
  outer: for (const t of targets) {
    for (const ff of ['phone', 'desktop'] as FormFactor[]) {
      result.asked += 1;
      try {
        const parsed = parseCrux(
          await a.api.query({ apiKey: a.apiKey, target: t.target, formFactor: ff }),
        );
        if (!parsed) result.noData += 1;
        else {
          result.stored += 1;
          rows.push(...cruxRows(t.scope, ff, parsed));
        }
      } catch (e) {
        result.stopped = stopReason(e);
        break outer;
      }
      await sleep(100);
    }
  }
  if (rows.length) await a.store.saveRows('crux', day, rows);
  result.rows = rows.length;
  return result;
}

/** Weekly PageSpeed Insights run on the key pages, mobile and desktop. */
export async function collectPsi(a: {
  api: PsiApi;
  store: SpeedStore;
  apiKey: string;
  urls: string[];
  now?: Date;
}): Promise<SpeedCollectResult> {
  const day = (a.now ?? new Date()).toISOString().slice(0, 10);
  const result: SpeedCollectResult = { asked: 0, stored: 0, noData: 0, rows: 0, stopped: null };
  const rows: SpeedRow[] = [];
  outer: for (const url of a.urls) {
    for (const strategy of ['mobile', 'desktop'] as const) {
      result.asked += 1;
      try {
        const parsed = parsePsi(await a.api.run({ apiKey: a.apiKey, url, strategy }));
        if (!parsed) result.noData += 1;
        else {
          result.stored += 1;
          rows.push(...psiRows(pathOf(url), strategy, parsed));
        }
      } catch (e) {
        result.stopped = stopReason(e);
        break outer;
      }
    }
  }
  if (rows.length) await a.store.saveRows('psi', day, rows);
  result.rows = rows.length;
  return result;
}
