import { describe, expect, it } from 'vitest';
import type { MetricRow } from '@/domain/growth/ga4';
import { GoogleApiError } from '@/server/connectors/google';
import { createGa4Api, createMockGa4Api } from '@/server/connectors/ga4';
import { collectGa4, type Ga4Store } from './ga4';

function memoryStore(cursor: string | null = null) {
  let rows: MetricRow[] = [];
  let cur = cursor;
  const store: Ga4Store = {
    getCursor: async () => cur,
    setCursor: async (d) => {
      cur = d;
    },
    replaceRange: async (start, end, next) => {
      rows = [...rows.filter((r) => r.date < start || r.date > end), ...next];
    },
  };
  return { store, rows: () => rows, cursor: () => cur };
}
const base = { accessToken: 't', property: '123456789', now: new Date('2026-12-20T03:00:00Z') };

describe('collectGa4', () => {
  it('backfills 90 days on the first run and moves the cursor to yesterday', async () => {
    const m = memoryStore();
    const r = await collectGa4({ ...base, api: createMockGa4Api(), store: m.store });
    expect(r).toMatchObject({ start: '2026-09-21', end: '2026-12-19', stopped: null });
    expect(r.rows).toBeGreaterThan(90 * 5);
    expect(m.cursor()).toBe('2026-12-19');
    const days = new Set(m.rows().map((x) => x.date));
    expect(days.size).toBe(90);
  });

  it('a repeated run replaces the overlap and does not duplicate', async () => {
    const m = memoryStore();
    const api = createMockGa4Api();
    await collectGa4({ ...base, api, store: m.store });
    const first = m.rows().length;
    const b = await collectGa4({ ...base, api, store: m.store });
    expect(b).toMatchObject({ start: '2026-12-17', end: '2026-12-19' });
    expect(m.rows().length).toBe(first);
    const keys = m.rows().map((r) => `${r.date}|${r.metric}|${r.dimsKey}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps revenue in bani and counts as integers', async () => {
    const m = memoryStore();
    await collectGa4({ ...base, api: createMockGa4Api(), store: m.store });
    for (const r of m.rows()) expect(Number.isInteger(r.value)).toBe(true);
    const revenue = m.rows().filter((r) => r.metric === 'revenueBani' && r.value > 0);
    expect(revenue.length).toBeGreaterThan(0);
    expect(revenue.every((r) => r.value % 10 === 0)).toBe(true);
  });

  it('a quota or auth error changes nothing and stops', async () => {
    const m = memoryStore('2026-12-10');
    const quota = await collectGa4({
      ...base,
      api: createMockGa4Api({ failWith: new GoogleApiError('quota', 429) }),
      store: m.store,
    });
    expect(quota).toMatchObject({ stopped: 'quota', rows: 0, cursor: '2026-12-10' });
    const auth = await collectGa4({
      ...base,
      api: createMockGa4Api({ failWith: new GoogleApiError('auth', 401) }),
      store: m.store,
    });
    expect(auth.stopped).toBe('auth');
    expect(m.rows()).toEqual([]);
    expect(m.cursor()).toBe('2026-12-10');
  });
});

describe('real GA4 API (fake fetch)', () => {
  const q = { accessToken: 'tok', property: '42', startDate: '2026-12-01', endDate: '2026-12-02' };
  it('posts the report with the five metrics and three dimensions', async () => {
    let seen: { url: string; body: Record<string, unknown> } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, body: JSON.parse(init.body as string) };
      return new Response(JSON.stringify({ rows: [{}] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await createGa4Api(f).runReport(q)).toHaveLength(1);
    expect(seen!.url).toBe('https://analyticsdata.googleapis.com/v1beta/properties/42:runReport');
    expect(seen!.body.dateRanges).toEqual([{ startDate: '2026-12-01', endDate: '2026-12-02' }]);
    expect((seen!.body.dimensions as { name: string }[]).map((d) => d.name)).toEqual([
      'date',
      'sessionDefaultChannelGroup',
      'landingPage',
    ]);
    expect((seen!.body.metrics as { name: string }[]).map((d) => d.name)).toContain(
      'purchaseRevenue',
    );
  });
  it('maps errors', async () => {
    const call = (status: number, body: unknown) =>
      createGa4Api(
        (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch,
      ).runReport(q);
    await expect(call(429, {})).rejects.toMatchObject({ code: 'quota' });
    await expect(call(400, { error: { status: 'RESOURCE_EXHAUSTED' } })).rejects.toMatchObject({
      code: 'quota',
    });
    await expect(call(403, {})).rejects.toMatchObject({ code: 'auth' });
    await expect(call(500, {})).rejects.toMatchObject({ code: 'http' });
    expect(await call(200, {})).toEqual([]);
  });
});
