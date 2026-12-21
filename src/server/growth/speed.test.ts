import { describe, expect, it } from 'vitest';
import type { SpeedRow } from '@/domain/growth/speed';
import { GoogleApiError } from '@/server/connectors/google';
import {
  createCruxApi,
  createMockCruxApi,
  createMockPsiApi,
  createPsiApi,
  type CruxApi,
} from '@/server/connectors/speed';
import { collectCrux, collectPsi, type SpeedStore } from './speed';

function memoryStore() {
  const saved = new Map<string, SpeedRow[]>();
  const store: SpeedStore = {
    saveRows: async (source, day, rows) => {
      const k = `${source}|${day}`;
      const keep = (saved.get(k) ?? []).filter((r) => !rows.some((n) => n.dimsKey === r.dimsKey));
      saved.set(k, [...keep, ...rows]);
    },
    lastPsiDay: async () => null,
  };
  return { store, saved };
}
const now = new Date('2026-12-20T03:00:00Z');
const noSleep = async () => {};

describe('collectCrux', () => {
  it('asks origin and key pages for phone and desktop and stores the p75 rows', async () => {
    const m = memoryStore();
    const api = createMockCruxApi();
    const r = await collectCrux({
      api,
      store: m.store,
      apiKey: 'k',
      origin: 'https://zellia.ro',
      urls: ['https://zellia.ro/', 'https://zellia.ro/genti'],
      now,
      sleep: noSleep,
    });
    expect(r).toMatchObject({ asked: 6, stored: 6, noData: 0, stopped: null });
    expect(r.rows).toBe(6 * 5);
    const rows = m.saved.get('crux|2026-12-20')!;
    expect(rows.filter((x) => x.dims.scope === 'origin')).toHaveLength(10);
    expect(rows.some((x) => x.dims.scope === 'url:/genti' && x.dims.formFactor === 'desktop')).toBe(
      true,
    );
    const cls = rows.find((x) => x.metric === 'CLS')!;
    expect(Number.isInteger(cls.value)).toBe(true);
  });

  it('a URL without a record is counted, not an error', async () => {
    const m = memoryStore();
    const r = await collectCrux({
      api: createMockCruxApi(),
      store: m.store,
      apiKey: 'k',
      origin: 'https://zellia.ro',
      urls: ['https://zellia.ro/rare-page'],
      now,
      sleep: noSleep,
    });
    expect(r).toMatchObject({ asked: 4, stored: 2, noData: 2, stopped: null });
  });

  it('running twice on the same day does not duplicate', async () => {
    const m = memoryStore();
    const args = {
      api: createMockCruxApi(),
      store: m.store,
      apiKey: 'k',
      origin: 'https://zellia.ro',
      urls: [],
      now,
      sleep: noSleep,
    };
    await collectCrux(args);
    const first = m.saved.get('crux|2026-12-20')!.length;
    await collectCrux(args);
    expect(m.saved.get('crux|2026-12-20')!.length).toBe(first);
  });

  it('stops on a quota error and keeps what it already had', async () => {
    const m = memoryStore();
    let n = 0;
    const base = createMockCruxApi();
    const api: CruxApi = {
      id: 'mock',
      query: async (q) => {
        n += 1;
        if (n > 2) throw new GoogleApiError('quota', 429);
        return base.query(q);
      },
    };
    const r = await collectCrux({
      api,
      store: m.store,
      apiKey: 'k',
      origin: 'https://zellia.ro',
      urls: ['https://zellia.ro/'],
      now,
      sleep: noSleep,
    });
    expect(r).toMatchObject({ stored: 2, stopped: 'quota' });
    expect(m.saved.get('crux|2026-12-20')).toHaveLength(10);
  });
});

describe('collectPsi', () => {
  it('stores lab scores per page and strategy', async () => {
    const m = memoryStore();
    const r = await collectPsi({
      api: createMockPsiApi(),
      store: m.store,
      apiKey: 'k',
      urls: ['https://zellia.ro/', 'https://zellia.ro/cos'],
      now,
    });
    expect(r).toMatchObject({ asked: 4, stored: 4, stopped: null });
    const rows = m.saved.get('psi|2026-12-20')!;
    const perf = rows.filter((x) => x.metric === 'perf');
    expect(perf).toHaveLength(4);
    for (const p of perf) expect(p.value).toBeGreaterThanOrEqual(88);
    expect(rows.some((x) => x.dimsKey === 'page=/cos|strategy=mobile')).toBe(true);
  });
  it('an auth failure stops the run', async () => {
    const m = memoryStore();
    const r = await collectPsi({
      api: {
        id: 'mock',
        run: async () => {
          throw new GoogleApiError('auth', 403);
        },
      },
      store: m.store,
      apiKey: 'bad',
      urls: ['https://zellia.ro/'],
      now,
    });
    expect(r).toMatchObject({ stopped: 'auth', stored: 0 });
    expect(m.saved.size).toBe(0);
  });
});

describe('real CrUX and PSI requests (fake fetch)', () => {
  it('CrUX posts the target and the form factor with the key in the query', async () => {
    let seen: { url: string; body: Record<string, unknown> } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, body: JSON.parse(init.body as string) };
      return new Response(JSON.stringify({ record: {} }), { status: 200 });
    }) as unknown as typeof fetch;
    await createCruxApi(f).query({
      apiKey: 'K 1',
      target: { origin: 'https://zellia.ro' },
      formFactor: 'phone',
    });
    expect(seen!.url).toBe(
      'https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=K%201',
    );
    expect(seen!.body).toEqual({ origin: 'https://zellia.ro', formFactor: 'PHONE' });
  });
  it('CrUX: 404 is "no data", other statuses are errors', async () => {
    const call = (status: number, body: unknown = {}) =>
      createCruxApi(
        (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch,
      ).query({
        apiKey: 'k',
        target: { url: 'https://x.ro/' },
        formFactor: 'desktop',
      });
    expect(await call(404, { error: { code: 404 } })).toBeNull();
    await expect(call(429)).rejects.toMatchObject({ code: 'quota' });
    await expect(call(403)).rejects.toMatchObject({ code: 'auth' });
    await expect(call(500)).rejects.toMatchObject({ code: 'http' });
  });
  it('PSI asks for the four categories and the strategy', async () => {
    let url = '';
    const f = (async (u: string) => {
      url = u;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    await createPsiApi(f).run({ apiKey: 'k', url: 'https://zellia.ro/', strategy: 'mobile' });
    const q = new URL(url).searchParams;
    expect(q.get('strategy')).toBe('mobile');
    expect(q.getAll('category')).toEqual(['performance', 'accessibility', 'seo', 'best-practices']);
    expect(q.get('url')).toBe('https://zellia.ro/');
  });
});
