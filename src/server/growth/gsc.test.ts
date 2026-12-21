import { describe, expect, it } from 'vitest';
import type { SearchRow } from '@/domain/growth/gsc';
import { createMockGscApi } from '@/server/connectors/gsc';
import { collectSearchConsole, type GscStore } from './gsc';

function memoryStore(cursor: string | null = null) {
  const days = new Map<string, SearchRow[]>();
  let cur = cursor;
  const store: GscStore = {
    getCursor: async () => cur,
    setCursor: async (d) => {
      cur = d;
    },
    replaceDay: async (d, rows) => {
      days.set(d, rows);
    },
  };
  return { store, days, cursor: () => cur };
}
const base = {
  accessToken: 't',
  site: 'sc-domain:zellia.ro',
  now: new Date('2026-12-20T03:00:00Z'),
};

describe('collectSearchConsole', () => {
  it('backfills oldest first, up to the per-run cap, and moves the cursor', async () => {
    const m = memoryStore();
    const r = await collectSearchConsole({
      ...base,
      api: createMockGscApi(),
      store: m.store,
      maxDays: 5,
    });
    expect(r).toMatchObject({ days: 5, stopped: null });
    expect(m.days.size).toBe(5);
    const first = [...m.days.keys()].sort()[0]!;
    expect(first).toBe('2025-08-21'); // 486 days back from 2026-12-19
    expect(m.cursor()).toBe([...m.days.keys()].sort().at(-1));
    expect(r.rows).toBe([...m.days.values()].reduce((a, d) => a + d.length, 0));
  });

  it('a second run with the same data does not duplicate: the days are replaced', async () => {
    const m = memoryStore('2026-12-19');
    const api = createMockGscApi();
    const a = await collectSearchConsole({ ...base, api, store: m.store });
    const snapshot = JSON.stringify([...m.days.entries()].sort());
    const b = await collectSearchConsole({ ...base, api, store: m.store });
    expect(JSON.stringify([...m.days.entries()].sort())).toBe(snapshot);
    expect(a.days).toBe(3); // the last three days are fetched again
    expect(b.days).toBe(3);
    expect(m.days.size).toBe(3);
    expect(m.cursor()).toBe('2026-12-19');
  });

  it('derives the language and stores integers', async () => {
    const m = memoryStore('2026-12-18');
    await collectSearchConsole({ ...base, api: createMockGscApi(), store: m.store, maxDays: 30 });
    const rows = [...m.days.values()].flat();
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(['ro', 'hu', 'en']).toContain(r.locale);
      expect(Number.isInteger(r.ctr) && Number.isInteger(r.position)).toBe(true);
      expect(r.page.startsWith('/')).toBe(true);
    }
    expect(rows.some((r) => r.page.startsWith('/hu') && r.locale === 'hu')).toBe(true);
  });

  it('stops gently on a quota error and the next run continues from the cursor', async () => {
    const m = memoryStore();
    const flaky = createMockGscApi({ failAfterCalls: 2 });
    const r1 = await collectSearchConsole({ ...base, api: flaky, store: m.store, maxDays: 10 });
    expect(r1).toMatchObject({ days: 2, stopped: 'quota' });
    expect(m.days.size).toBe(2);
    const cursor1 = m.cursor()!;
    const r2 = await collectSearchConsole({
      ...base,
      api: createMockGscApi(),
      store: m.store,
      maxDays: 10,
    });
    expect(r2.stopped).toBeNull();
    // It re-fetches the last 3 completed days and then goes on: nothing is skipped.
    const sorted = [...m.days.keys()].sort();
    expect(sorted[0]).toBe('2025-08-21');
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = (Date.parse(sorted[i]!) - Date.parse(sorted[i - 1]!)) / 86_400_000;
      expect(gap).toBe(1);
    }
    expect(m.cursor()! > cursor1).toBe(true);
  });

  it('an auth failure stops the run without moving the cursor', async () => {
    const m = memoryStore('2026-12-10');
    const { GoogleApiError } = await import('@/server/connectors/google');
    const api = {
      id: 'mock' as const,
      queryDay: async () => {
        throw new GoogleApiError('auth', 401);
      },
    };
    const r = await collectSearchConsole({ ...base, api, store: m.store });
    expect(r).toMatchObject({ days: 0, stopped: 'auth', cursor: '2026-12-10' });
    expect(m.cursor()).toBe('2026-12-10');
  });
});
