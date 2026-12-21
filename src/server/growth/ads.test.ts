import { describe, expect, it } from 'vitest';
import { parseCsv } from '@/domain/csv';
import { validateStructure, type QueryRow } from '@/domain/growth/ads';
import { defaultVoice } from '@/domain/growth/brand-voice';
import { createMockProvider } from '@/server/ai/mock';
import { testDeps } from '@/server/ai/test-support';
import type { AiRequest } from '@/server/ai/provider';
import {
  approveProposal,
  exportProposal,
  generateProposal,
  rejectProposal,
  saveProposal,
  slugUtm,
  type AdCategory,
  type AdDeps,
  type AdStore,
  type ProposalRow,
} from './ads';

const NOW = new Date('2026-12-10T10:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

function memoryStore(): AdStore & { rows: ProposalRow[] } {
  const rows: ProposalRow[] = [];
  return {
    rows,
    async create(p) {
      const row: ProposalRow = {
        id: `ad${rows.length + 1}`,
        status: 'draft',
        aiGenerated: true,
        approvedBy: null,
        approvedAt: null,
        exportedAt: null,
        createdAt: NOW,
        ...p,
      };
      rows.push(row);
      return row;
    },
    async get(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
  };
}

const CATEGORIES: AdCategory[] = [
  {
    id: 'cat1',
    name: 'Troleri de cabină',
    url: 'https://shop.example/ro/trolere',
    products: [
      {
        sku: 'A1',
        name: 'Troler Lina',
        description: 'Troler negru din poliester, 40 L.',
        url: 'https://shop.example/ro/p/troler-lina',
        priceHistory: [
          { priceBani: 30000, effectiveFrom: day(60) },
          { priceBani: 24000, effectiveFrom: day(2) },
        ],
      },
    ],
  },
  {
    id: 'cat2',
    name: 'Rucsacuri',
    url: 'https://shop.example/ro/rucsacuri',
    products: [
      {
        sku: 'B1',
        name: 'Rucsac Tom',
        description: 'Rucsac gri, 22 L.',
        url: 'https://shop.example/ro/p/rucsac-tom',
        priceHistory: [{ priceBani: 19999, effectiveFrom: day(60) }],
      },
    ],
  },
];
const QUERIES: QueryRow[] = [
  { query: 'troler cabina wizz air', clicks: 4, impressions: 300, position: 6 },
  { query: 'rucsac laptop', clicks: 1, impressions: 120, position: 9 },
  { query: 'troler gratis', clicks: 0, impressions: 900, position: 3 },
];

/** A provider that answers with the given output instead of the prompt's recorded one. */
function providerSaying(output: unknown) {
  const base = createMockProvider();
  return {
    ...base,
    calls: base.calls,
    complete: (req: AiRequest) => base.complete({ ...req, mockOutput: output }),
  } as typeof base;
}

function harness(output?: unknown) {
  const store = memoryStore();
  const ai = testDeps(output === undefined ? undefined : providerSaying(output));
  const deps: AdDeps = {
    now: () => NOW,
    store,
    campaign: async (id) =>
      id === 'c1' ? { id, name: 'Toamna 2026', goal: 'sales', utmCampaign: 'toamna-2026' } : null,
    categories: async (ids) => CATEGORIES.filter((c) => ids.includes(c.id)),
    queries: async () => QUERIES,
    shop: async () => ({ siteUrl: 'https://shop.example', brand: 'Zellia' }),
    ai,
    promptContext: async (locale) => ({
      voice: defaultVoice(locale),
      glossary: [],
      glossaryLocales: [locale],
      examples: [],
    }),
  };
  return { deps, store, ai };
}
type H = ReturnType<typeof harness>;

const gen = (
  h: H,
  platform: 'google_search' | 'google_pmax' | 'meta',
  categoryIds = ['cat1', 'cat2'],
) =>
  generateProposal(
    {
      platform,
      locale: 'ro',
      campaignId: 'c1',
      categoryIds,
      dailyBudgetBani: 5000,
      createdBy: 'u1',
    },
    h.deps,
  );

describe('search proposal', () => {
  it('builds an ad group per category with keywords from the catalog and Search Console', async () => {
    const h = harness();
    const r = await gen(h, 'google_search');
    expect(r.status).toBe('ok');
    const row = h.store.rows[0]!;
    expect(row).toMatchObject({ status: 'draft', platform: 'google_search', aiGenerated: true });
    if (row.structure.kind !== 'google_search') throw new Error('kind');
    const s = row.structure;
    expect(s.campaignName).toBe('Toamna 2026 – Search RO');
    expect(s.groups.map((g) => g.name)).toEqual(['Troleri de cabină', 'Rucsacuri']);
    expect(s.groups[0]!.keywords.map((k) => k.text)).toEqual([
      'troleri de cabină',
      'troler cabina wizz air',
    ]);
    expect(s.groups[1]!.keywords.map((k) => k.text)).toEqual(['rucsacuri']);
    // a query with a baseline negative in it is not a keyword
    expect(s.groups.flatMap((g) => g.keywords).some((k) => k.text.includes('gratis'))).toBe(false);
    expect(s.negatives).toContain('gratis');
    expect(s.dailyBudgetBani).toBe(5000);
  });

  it('writes texts within the limits and links with the campaign UTM', async () => {
    const h = harness();
    await gen(h, 'google_search');
    const s = h.store.rows[0]!.structure;
    if (s.kind !== 'google_search') throw new Error('kind');
    for (const g of s.groups) {
      expect(g.headlines.length).toBeGreaterThanOrEqual(3);
      expect(g.headlines.every((t) => Array.from(t).length <= 30 && !t.includes('!'))).toBe(true);
      expect(g.descriptions.every((t) => Array.from(t).length <= 90)).toBe(true);
      const u = new URL(g.finalUrl);
      expect([
        u.searchParams.get('utm_source'),
        u.searchParams.get('utm_medium'),
        u.searchParams.get('utm_campaign'),
      ]).toEqual(['google', 'cpc', 'toamna-2026']);
    }
    expect(validateStructure(s)).toEqual([]);
    expect(h.store.rows[0]!.issues).toEqual([]);
  });

  it('is one AI call, sends no personal data and never calls a platform', async () => {
    const h = harness();
    await gen(h, 'google_search');
    expect(h.ai.provider.calls).toHaveLength(1);
    const user = (h.ai.provider.calls[0] as { user: string }).user;
    expect(user).toContain('Troleri de cabină');
    expect(user).toContain('troler cabina wizz air');
    expect(user).not.toMatch(/@|street|phone/i);
  });

  it('drops over-long, duplicate and "!" headlines and says so', async () => {
    const h = harness({
      groups: [
        {
          headlines: [
            'A'.repeat(31),
            'Bun venit!',
            'Troler',
            'troler',
            'Alege Troler Lina',
            'Livrare rapidă',
          ],
          descriptions: ['Troler practic pentru drumuri scurte.', 'Descoperă modelul potrivit.'],
        },
        { headlines: [], descriptions: [] },
      ],
    });
    await gen(h, 'google_search');
    const row = h.store.rows[0]!;
    if (row.structure.kind !== 'google_search') throw new Error('kind');
    expect(row.structure.groups[0]!.headlines).toEqual([
      'Troler',
      'Alege Troler Lina',
      'Livrare rapidă',
    ]);
    expect(row.issues).toEqual(
      expect.arrayContaining([
        'dropped_too_long:1',
        'dropped_exclamation:1',
        'dropped_duplicate:1',
        'g2.headlines_min:0/3',
        'g2.descriptions_min:0/2',
      ]),
    );
  });

  it('removes a text that claims a price or a discount the shop cannot back', async () => {
    const h = harness({
      groups: [
        {
          headlines: [
            'Troler -50% acum',
            'Troler la 99 lei',
            'Troler Lina',
            'Cabină 55x40x20 cm',
            'Livrare rapidă',
          ],
          descriptions: ['Troler negru din poliester.', 'Troler piele naturală, rezistent.'],
        },
        {
          headlines: ['Rucsac Tom', 'Rucsac gri', 'Pentru oraș'],
          descriptions: ['Rucsac gri, 22 L.', 'Alege rucsacul tău.'],
        },
      ],
    });
    await gen(h, 'google_search');
    const row = h.store.rows[0]!;
    if (row.structure.kind !== 'google_search') throw new Error('kind');
    const g = row.structure.groups[0]!;
    expect(g.headlines).toEqual(['Troler Lina', 'Livrare rapidă']);
    expect(g.descriptions).toEqual(['Troler negru din poliester.']);
    expect(row.issues).toEqual(
      expect.arrayContaining(['text_removed:unverified_percent', 'text_removed:unverified_price']),
    );
    // the product really is reduced from 300 to 240 lei: that percent (20%) is a fact, 50% is not
    expect(row.issues).toContain('g1.headlines_min:2/3');
  });

  it('lets a text state the price and the reduction the Omnibus rule supports', async () => {
    const h = harness({
      groups: [
        {
          headlines: ['Troler -20% acum', 'Troler la 240 lei', 'Troler Lina'],
          descriptions: ['Troler negru din poliester.', 'Alege modelul potrivit.'],
        },
        {
          headlines: ['Rucsac Tom', 'Rucsac gri', 'Pentru oraș'],
          descriptions: ['Rucsac gri, 22 L.', 'Alege rucsacul tău.'],
        },
      ],
    });
    await gen(h, 'google_search');
    const s = h.store.rows[0]!.structure;
    if (s.kind !== 'google_search') throw new Error('kind');
    expect(s.groups[0]!.headlines).toEqual([
      'Troler -20% acum',
      'Troler la 240 lei',
      'Troler Lina',
    ]);
    expect(h.store.rows[0]!.issues).toEqual([]);
  });

  it('refuses a bad budget, a missing campaign or no category before any AI call', async () => {
    const h = harness();
    expect(
      (
        await generateProposal(
          {
            platform: 'google_search',
            locale: 'ro',
            campaignId: null,
            categoryIds: ['cat1'],
            dailyBudgetBani: 10,
            createdBy: null,
          },
          h.deps,
        )
      ).status,
    ).toBe('bad_budget');
    expect(
      (
        await generateProposal(
          {
            platform: 'meta',
            locale: 'ro',
            campaignId: 'nope',
            categoryIds: ['cat1'],
            dailyBudgetBani: 5000,
            createdBy: null,
          },
          h.deps,
        )
      ).status,
    ).toBe('no_campaign');
    expect((await gen(h, 'google_search', ['zzz'])).status).toBe('no_category');
    expect(h.ai.provider.calls).toHaveLength(0);
    expect(h.store.rows).toHaveLength(0);
  });

  it('does not write when the AI budget is used up', async () => {
    const h = harness();
    h.ai.settings.budgetMicro = 0;
    expect((await gen(h, 'google_search')).status).toBe('budget');
    expect(h.store.rows).toHaveLength(0);
  });
});

describe('performance max and meta', () => {
  it('builds one asset group with long headlines, a business name and search themes', async () => {
    const h = harness();
    await gen(h, 'google_pmax');
    const s = h.store.rows[0]!.structure;
    if (s.kind !== 'google_pmax') throw new Error('kind');
    expect(s.businessName).toBe('Zellia');
    expect(s.longHeadlines.length).toBeGreaterThan(0);
    expect(s.searchThemes).toContain('troler cabina wizz air');
    expect(new URL(s.finalUrl).searchParams.get('utm_medium')).toBe('cpc');
    expect(validateStructure(s)).toEqual([]);
  });

  it('builds one Meta ad per product with facebook / paid_social links', async () => {
    const h = harness();
    await gen(h, 'meta');
    const s = h.store.rows[0]!.structure;
    if (s.kind !== 'meta') throw new Error('kind');
    expect(s.ads.map((a) => a.headline)).toEqual(['Troler Lina', 'Rucsac Tom']);
    const u = new URL(s.ads[0]!.finalUrl);
    expect(u.pathname).toBe('/ro/p/troler-lina');
    expect([u.searchParams.get('utm_source'), u.searchParams.get('utm_medium')]).toEqual([
      'facebook',
      'paid_social',
    ]);
    expect(validateStructure(s)).toEqual([]);
  });

  it('drops a Meta ad whose text is too long', async () => {
    const h = harness({
      ads: [
        { primaryText: 'P'.repeat(126), headline: 'Troler', description: '' },
        { primaryText: 'Un rucsac practic pentru oraș.', headline: 'Rucsac Tom', description: '' },
      ],
    });
    await gen(h, 'meta');
    const s = h.store.rows[0]!.structure;
    if (s.kind !== 'meta') throw new Error('kind');
    expect(s.ads.map((a) => a.headline)).toEqual(['Rucsac Tom']);
    expect(h.store.rows[0]!.issues).toContain('dropped_too_long:1');
  });
});

describe('edit, approval and export', () => {
  it('edits a draft and recomputes the problems, keeping the generation notes', async () => {
    const h = harness({
      groups: [
        {
          headlines: ['A'.repeat(31), 'Troler', 'Troler Lina', 'Livrare rapidă'],
          descriptions: ['Troler negru.', 'Alege modelul.'],
        },
        {
          headlines: ['Rucsac Tom', 'Rucsac gri', 'Pentru oraș'],
          descriptions: ['Rucsac gri.', 'Alege rucsacul.'],
        },
      ],
    });
    await gen(h, 'google_search');
    const row = h.store.rows[0]!;
    expect(row.issues).toEqual(['dropped_too_long:1']);
    const r = await saveProposal(row.id, { groups: [{ headlines: ['x'] }] }, h.deps);
    expect(r).toMatchObject({
      status: 'ok',
      issues: ['dropped_too_long:1', 'g1.headlines_min:1/3'],
    });
    const r2 = await saveProposal(
      row.id,
      { groups: [{ headlines: ['a', 'b', 'c'] }], dailyBudgetBani: 7000 },
      h.deps,
    );
    expect(r2).toMatchObject({ status: 'ok', issues: ['dropped_too_long:1'] });
    expect(row.structure.dailyBudgetBani).toBe(7000);
  });

  it('approves only a clean draft, once, and records who did it', async () => {
    const h = harness();
    await gen(h, 'google_search');
    const id = h.store.rows[0]!.id;
    await saveProposal(id, { groups: [{ headlines: ['a'] }] }, h.deps);
    expect(await approveProposal(id, 'owner', h.deps)).toMatchObject({ status: 'has_issues' });
    expect(h.store.rows[0]!.status).toBe('draft');
    await saveProposal(id, { groups: [{ headlines: ['a', 'b', 'c'] }] }, h.deps);
    expect(await approveProposal(id, 'owner', h.deps)).toMatchObject({ status: 'ok' });
    expect(h.store.rows[0]).toMatchObject({
      status: 'approved',
      approvedBy: 'owner',
      approvedAt: NOW,
    });
    expect(await approveProposal(id, 'owner', h.deps)).toEqual({ status: 'locked' });
    expect(await saveProposal(id, { campaignName: 'x' }, h.deps)).toEqual({ status: 'locked' });
    expect(await rejectProposal(id, h.deps)).toEqual({ status: 'locked' });
    expect(await approveProposal('nope', 'owner', h.deps)).toEqual({ status: 'not_found' });
  });

  it('exports only after approval, as a Paused Google Ads Editor file', async () => {
    const h = harness();
    await gen(h, 'google_search');
    const id = h.store.rows[0]!.id;
    expect(await exportProposal(id, h.deps)).toEqual({ status: 'not_approved' });
    await approveProposal(id, 'owner', h.deps);
    const r = await exportProposal(id, h.deps);
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.filename).toBe('toamna-2026-search-ro-google-ads-editor.csv');
    const t = parseCsv(r.csv).rows;
    const head = t[0]!;
    const col = (name: string) => head.indexOf(name);
    const statuses = t
      .slice(1)
      .flatMap((x) => [x[col('Campaign Status')], x[col('Ad Group Status')], x[col('Status')]])
      .filter(Boolean);
    expect(statuses.length).toBeGreaterThan(3);
    expect(statuses.every((s) => s === 'Paused')).toBe(true);
    expect(h.store.rows[0]!.exportedAt).toEqual(NOW);
  });

  it('has no file for a Meta proposal', async () => {
    const h = harness();
    await gen(h, 'meta');
    const id = h.store.rows[0]!.id;
    await approveProposal(id, 'owner', h.deps);
    expect(await exportProposal(id, h.deps)).toEqual({ status: 'no_file' });
  });

  it('rejects a draft', async () => {
    const h = harness();
    await gen(h, 'google_pmax');
    expect(await rejectProposal(h.store.rows[0]!.id, h.deps)).toMatchObject({ status: 'ok' });
    expect(h.store.rows[0]!.status).toBe('rejected');
  });
});

describe('slugUtm', () => {
  it('makes a URL-safe name', () => {
    expect(slugUtm('Toamna 2026 – Search RO')).toBe('toamna-2026-search-ro');
    expect(slugUtm('Ținută')).toBe('tinuta');
    expect(slugUtm('!!!')).toBe('ads');
  });
});
