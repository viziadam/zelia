/**
 * Ad proposals (S9.7): the AI writes the copy for an ad structure built from the catalog and the Search Console
 * queries, the deterministic checks drop what the shop may not claim, the owner edits and approves, and the CSV or
 * the copy blocks leave the system. No ad platform is called here and every campaign in the export is Paused.
 */
import {
  adTexts,
  adUrl,
  applyEdits,
  canApproveAd,
  canEditAd,
  canExportAd,
  fitTexts,
  googleAdsEditorCsv,
  keywordsForCategory,
  mergeNegatives,
  rejectedIssues,
  uniqueKeywords,
  validateStructure,
  AD_LIMITS,
  type AdEdits,
  type AdPlatform,
  type AdStatus,
  type AdStructure,
  type MetaAd,
  type QueryRow,
  type Rejected,
  type SearchGroup,
} from '@/domain/growth/ads';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import {
  priceFactsFor,
  runDeterministicChecks,
  emptyPriceFacts,
  type FieldKind,
  type PriceFacts,
} from '@/domain/growth/quality-checks';
import { formatMoney } from '@/domain/money';
import { lowestPriorPrice, type PricePoint } from '@/domain/omnibus';
import type { Prisma } from '@/generated/prisma/client';
import { localizedPath } from '@/i18n/paths';
import { loadPromptContext, makeTask, type PromptContext } from '@/server/ai/prompt';
import { adCreativeV1 } from '@/server/ai/prompts/ad-creative.v1';
import { liveDeps, runAi, type AiDeps } from '@/server/ai/runner';
import { prisma } from '@/server/db';
import { loadCategoryPaths } from '@/server/seo/paths';
import { getStoreInfo } from '@/server/store-settings';

export type ProposalRow = {
  id: string;
  campaignId: string | null;
  platform: AdPlatform;
  locale: VoiceLocale;
  status: AdStatus;
  name: string;
  structure: AdStructure;
  issues: string[];
  aiGenerated: boolean;
  aiJobId: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  exportedAt: Date | null;
  createdAt: Date;
};
export type NewProposal = Pick<
  ProposalRow,
  'campaignId' | 'platform' | 'locale' | 'name' | 'structure' | 'issues' | 'aiJobId'
> & { createdBy: string | null };
export type ProposalPatch = Partial<
  Pick<
    ProposalRow,
    'status' | 'name' | 'structure' | 'issues' | 'approvedBy' | 'approvedAt' | 'exportedAt'
  >
>;

export interface AdStore {
  create(p: NewProposal): Promise<ProposalRow>;
  get(id: string): Promise<ProposalRow | null>;
  update(id: string, patch: ProposalPatch): Promise<void>;
}

export type AdProduct = {
  sku: string;
  name: string;
  description: string;
  url: string;
  priceHistory: PricePoint[];
};
export type AdCategory = { id: string; name: string; url: string; products: AdProduct[] };
export type AdCampaign = { id: string; name: string; goal: string; utmCampaign: string };

export type AdDeps = {
  now(): Date;
  store: AdStore;
  campaign(id: string): Promise<AdCampaign | null>;
  /** The categories with their products, in the proposal's language. */
  categories(ids: string[], locale: VoiceLocale): Promise<AdCategory[]>;
  /** Search Console queries of the language over the last 90 days. */
  queries(locale: VoiceLocale): Promise<QueryRow[]>;
  shop(): Promise<{ siteUrl: string; brand: string }>;
  ai: AiDeps;
  promptContext(locale: VoiceLocale): Promise<PromptContext>;
};

const PLATFORM_LABEL: Record<AdPlatform, string> = {
  google_search: 'Search',
  google_pmax: 'PMax',
  meta: 'Meta',
};
const MAX_GROUPS = 8;
const MAX_META_ADS = 3;
const NOTE_PREFIXES = ['dropped_', 'text_removed:'];
const isNote = (i: string) => NOTE_PREFIXES.some((p) => i.startsWith(p));

/** A name safe in a URL: the campaign's UTM name when it has one, else the proposal name. */
export const slugUtm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'ads';

/** "20% off; lowest price of the last 30 days was X" when the Omnibus reference supports a reduction, else ''. */
function reductionFact(history: readonly PricePoint[], now: Date, locale: VoiceLocale): string {
  const current = [...history]
    .filter((p) => p.effectiveFrom.getTime() <= now.getTime())
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime())
    .at(-1);
  const ref = lowestPriorPrice(history, now);
  if (!current || ref === null || ref <= current.priceBani) return '';
  const percent = Math.floor(((ref - current.priceBani) / ref) * 100);
  return percent > 0
    ? ` ${percent}% off; lowest price of the last 30 days was ${formatMoney(ref, locale)}.`
    : '';
}

export type GenerateArgs = {
  platform: AdPlatform;
  locale: VoiceLocale;
  campaignId: string | null;
  categoryIds: string[];
  dailyBudgetBani: number;
  createdBy: string | null;
};
export type GenerateResult =
  | { status: 'ok'; id: string; issues: string[] }
  | {
      status: 'no_campaign' | 'no_category' | 'bad_budget' | 'not_connected' | 'budget' | 'failed';
    };

export async function generateProposal(a: GenerateArgs, deps: AdDeps): Promise<GenerateResult> {
  if (
    !Number.isInteger(a.dailyBudgetBani) ||
    a.dailyBudgetBani < AD_LIMITS.budgetMinBani ||
    a.dailyBudgetBani > AD_LIMITS.budgetMaxBani
  )
    return { status: 'bad_budget' };
  const campaign = a.campaignId ? await deps.campaign(a.campaignId) : null;
  if (a.campaignId && !campaign) return { status: 'no_campaign' };
  const categories = (await deps.categories(a.categoryIds, a.locale)).slice(0, MAX_GROUPS);
  if (!categories.length) return { status: 'no_category' };

  const now = deps.now();
  const shop = await deps.shop();
  const ctx = await deps.promptContext(a.locale);
  const queries = a.platform === 'meta' ? [] : await deps.queries(a.locale);
  const name = `${campaign?.name ?? shop.brand} – ${PLATFORM_LABEL[a.platform]} ${a.locale.toUpperCase()}`;
  const utm = campaign?.utmCampaign || slugUtm(name);
  const link = (url: string) => adUrl(a.platform, url, utm);

  // the facts every text is checked against: prices of the products shown, and the Omnibus-backed reductions
  const prices: PriceFacts = emptyPriceFacts();
  const products = categories.flatMap((c) =>
    c.products.slice(0, a.platform === 'google_search' ? 3 : 6),
  );
  for (const p of products) priceFactsFor('RON', p.priceHistory, now, prices);
  const productInput = (list: AdProduct[]) =>
    list.map((p) => ({
      name: p.name,
      price: formatMoney(p.priceHistory.at(-1)?.priceBani ?? 0, a.locale),
      description: `${p.description}${reductionFact(p.priceHistory, now, a.locale)}`.trim(),
    }));

  const groups = categories.map((c) => ({
    name: c.name,
    keywords: keywordsForCategory({ categoryName: c.name, queries, locale: a.locale }),
    products: c.products.slice(0, a.platform === 'google_search' ? 3 : 6),
    category: c,
  }));

  const out = await runAi(
    makeTask(adCreativeV1, ctx),
    {
      locale: a.locale,
      platform: a.platform,
      brand: shop.brand,
      goal: campaign?.goal ?? '',
      offer: '',
      groups:
        a.platform === 'google_search'
          ? groups.map((g) => ({
              name: g.name,
              keywords: g.keywords.map((k) => k.text),
              products: productInput(g.products),
            }))
          : [
              {
                name: shop.brand,
                keywords: groups.flatMap((g) => g.keywords.map((k) => k.text)).slice(0, 20),
                products: productInput(products.slice(0, a.platform === 'meta' ? MAX_META_ADS : 6)),
              },
            ],
    },
    { now: true, deps: deps.ai },
  );
  if (out.status === 'skipped')
    return { status: out.reason === 'not_connected' ? 'not_connected' : 'budget' };
  if (out.status !== 'done') return { status: 'failed' };

  const notes: string[] = [];
  const rejected: Rejected[] = [];
  /** Drops the texts the deterministic checks refuse (a claim the shop may not make) and says why. */
  const clean = (list: string[], field: FieldKind, facts: string): string[] =>
    list.filter((text) => {
      const errors = runDeterministicChecks(text, {
        field,
        locale: a.locale,
        voice: ctx.voice,
        prices,
        product: { text: facts },
        links: { ownHosts: [], requireUtm: false },
      }).filter((i) => i.severity === 'error' && i.code !== 'too_long');
      for (const e of errors) notes.push(`text_removed:${e.code}`);
      return errors.length === 0;
    });
  const fit = (
    list: string[],
    max: number,
    maxCount: number,
    noExclamation: boolean,
    field: FieldKind,
    facts: string,
  ) => {
    const r = fitTexts(list, { max, maxCount, noExclamation });
    rejected.push(...r.rejected);
    return clean(r.kept, field, facts);
  };
  const factsOf = (list: AdProduct[], extra: string[] = []) =>
    [...extra, ...list.flatMap((p) => [p.name, p.description])].join('\n');
  const negatives = mergeNegatives(a.locale);

  let structure: AdStructure;
  if (a.platform === 'google_search') {
    structure = {
      kind: 'google_search',
      campaignName: name,
      dailyBudgetBani: a.dailyBudgetBani,
      negatives,
      groups: groups.map((g, i): SearchGroup => {
        const copy = out.output.groups[i];
        const facts = factsOf(g.products, [g.name]);
        return {
          name: g.name,
          keywords: g.keywords,
          headlines: fit(
            copy?.headlines ?? [],
            AD_LIMITS.headline,
            AD_LIMITS.headlinesMax,
            true,
            'rsa_headline',
            facts,
          ),
          descriptions: fit(
            copy?.descriptions ?? [],
            AD_LIMITS.description,
            AD_LIMITS.descriptionsMax,
            false,
            'rsa_description',
            facts,
          ),
          finalUrl: link(g.category.url),
        };
      }),
    };
  } else if (a.platform === 'google_pmax') {
    const copy = out.output.groups[0];
    const facts = factsOf(
      products,
      categories.map((c) => c.name),
    );
    structure = {
      kind: 'google_pmax',
      campaignName: name,
      dailyBudgetBani: a.dailyBudgetBani,
      businessName: Array.from(shop.brand).slice(0, AD_LIMITS.businessName).join(''),
      headlines: fit(
        copy?.headlines ?? [],
        AD_LIMITS.headline,
        AD_LIMITS.headlinesMax,
        true,
        'rsa_headline',
        facts,
      ),
      longHeadlines: fit(
        copy?.longHeadlines ?? [],
        AD_LIMITS.longHeadline,
        AD_LIMITS.longHeadlinesMax,
        true,
        'body',
        facts,
      ),
      descriptions: fit(
        copy?.descriptions ?? [],
        AD_LIMITS.description,
        AD_LIMITS.pmaxDescriptionsMax,
        false,
        'rsa_description',
        facts,
      ),
      finalUrl: link(`${shop.siteUrl}${localizedPath(a.locale, '/')}`),
      searchThemes: uniqueKeywords(groups.flatMap((g) => g.keywords.map((k) => k.text))).slice(
        0,
        10,
      ),
    };
  } else {
    const picks = products.slice(0, MAX_META_ADS);
    const ads: MetaAd[] = [];
    out.output.ads.slice(0, picks.length).forEach((ad, i) => {
      const p = picks[i]!;
      const facts = factsOf([p]);
      const texts = [ad.primaryText, ad.headline, ad.description].map((t) =>
        t.replace(/\s+/g, ' ').trim(),
      );
      const limits = [AD_LIMITS.metaPrimary, AD_LIMITS.metaHeadline, AD_LIMITS.metaDescription];
      if (texts.some((t, n) => Array.from(t).length > limits[n]!) || !texts[0] || !texts[1]) {
        rejected.push({ text: texts[0] ?? '', reason: 'too_long' });
        return;
      }
      const ok = clean(texts.filter(Boolean), 'body', facts);
      if (ok.length !== texts.filter(Boolean).length) return;
      ads.push({
        name: `${name} – ${p.sku}`,
        primaryText: texts[0],
        headline: texts[1],
        description: texts[2] ?? '',
        cta: 'SHOP_NOW',
        finalUrl: link(p.url),
      });
    });
    structure = {
      kind: 'meta',
      campaignName: name,
      objective: 'sales',
      dailyBudgetBani: a.dailyBudgetBani,
      // TODO(owner-decision): default Meta audience (Romania, 25–55) and objective (sales); editable per proposal.
      audience: { country: 'RO', ageMin: 25, ageMax: 55, language: a.locale },
      ads,
    };
  }

  const issues = [
    ...new Set([...rejectedIssues(rejected), ...notes]),
    ...validateStructure(structure),
  ];
  const row = await deps.store.create({
    campaignId: a.campaignId,
    platform: a.platform,
    locale: a.locale,
    name,
    structure,
    issues,
    aiJobId: out.jobId ?? null,
    createdBy: a.createdBy,
  });
  return { status: 'ok', id: row.id, issues };
}

export type MutationResult =
  | { status: 'ok'; issues: string[] }
  | { status: 'has_issues'; issues: string[] }
  | { status: 'not_found' | 'locked' };

/** The generation's notes stay; the validation part is recomputed from the structure. */
const reissue = (old: readonly string[], s: AdStructure) => [
  ...old.filter(isNote),
  ...validateStructure(s),
];

/** Saves the owner's edits (only while a draft) and recomputes what is still wrong. */
export async function saveProposal(
  id: string,
  edits: AdEdits,
  deps: AdDeps,
): Promise<MutationResult> {
  const row = await deps.store.get(id);
  if (!row) return { status: 'not_found' };
  if (!canEditAd(row.status)) return { status: 'locked' };
  const structure = applyEdits(row.structure, edits);
  const issues = reissue(row.issues, structure);
  await deps.store.update(id, { structure, issues, name: structure.campaignName });
  return { status: 'ok', issues };
}

/** Approval is the owner's act and needs a proposal without open problems; it changes nothing on any platform. */
export async function approveProposal(
  id: string,
  adminId: string,
  deps: AdDeps,
): Promise<MutationResult> {
  const row = await deps.store.get(id);
  if (!row) return { status: 'not_found' };
  if (row.status !== 'draft') return { status: 'locked' };
  const issues = validateStructure(row.structure);
  if (!canApproveAd(row.status, issues))
    return { status: 'has_issues', issues: reissue(row.issues, row.structure) };
  await deps.store.update(id, {
    status: 'approved',
    approvedBy: adminId,
    approvedAt: deps.now(),
    issues: reissue(row.issues, row.structure),
  });
  return { status: 'ok', issues: [] };
}

export async function rejectProposal(id: string, deps: AdDeps): Promise<MutationResult> {
  const row = await deps.store.get(id);
  if (!row) return { status: 'not_found' };
  if (row.status !== 'draft') return { status: 'locked' };
  await deps.store.update(id, { status: 'rejected' });
  return { status: 'ok', issues: row.issues };
}

export type ExportResult =
  | { status: 'ok'; csv: string; filename: string }
  | { status: 'not_found' | 'not_approved' | 'no_file' };

/** The Google Ads Editor file of an approved proposal (everything Paused); Meta has no file. */
export async function exportProposal(id: string, deps: AdDeps): Promise<ExportResult> {
  const row = await deps.store.get(id);
  if (!row) return { status: 'not_found' };
  if (!canExportAd(row.status)) return { status: 'not_approved' };
  const csv = googleAdsEditorCsv(row.structure, row.locale);
  if (csv === null) return { status: 'no_file' };
  await deps.store.update(id, { exportedAt: deps.now() });
  return { status: 'ok', csv, filename: `${slugUtm(row.name)}-google-ads-editor.csv` };
}

/** Whether a proposal's texts still pass the shop's claim checks (shown next to the edit form). */
export const proposalTexts = (s: AdStructure) => adTexts(s);

// ---- live wiring ----------------------------------------------------------------------------------------------

const toRow = (r: Prisma.AdProposalGetPayload<object>): ProposalRow => ({
  id: r.id,
  campaignId: r.campaignId,
  platform: r.platform as AdPlatform,
  locale: r.locale as VoiceLocale,
  status: r.status as AdStatus,
  name: r.name,
  structure: r.structure as unknown as AdStructure,
  issues: Array.isArray(r.issues) ? (r.issues as string[]) : [],
  aiGenerated: r.aiGenerated,
  aiJobId: r.aiJobId,
  approvedBy: r.approvedBy,
  approvedAt: r.approvedAt,
  exportedAt: r.exportedAt,
  createdAt: r.createdAt,
});

export const prismaAdStore: AdStore = {
  async create(p) {
    const r = await prisma.adProposal.create({
      data: {
        campaignId: p.campaignId,
        platform: p.platform,
        locale: p.locale,
        name: p.name,
        structure: p.structure as unknown as Prisma.InputJsonValue,
        issues: p.issues,
        aiJobId: p.aiJobId,
        createdBy: p.createdBy,
      },
    });
    return toRow(r);
  },
  async get(id) {
    const r = await prisma.adProposal.findUnique({ where: { id } });
    return r ? toRow(r) : null;
  },
  async update(id, patch) {
    const { structure, ...rest } = patch;
    await prisma.adProposal.update({
      where: { id },
      data: {
        ...rest,
        ...(structure ? { structure: structure as unknown as Prisma.InputJsonValue } : {}),
      },
    });
  },
};

export async function listProposals(limit = 50): Promise<ProposalRow[]> {
  const rows = await prisma.adProposal.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  return rows.map(toRow);
}

export async function getProposal(id: string): Promise<ProposalRow | null> {
  return prismaAdStore.get(id);
}

export async function liveAdDeps(): Promise<AdDeps> {
  return {
    now: () => new Date(),
    store: prismaAdStore,
    campaign: async (id) => {
      const c = await prisma.campaign.findUnique({ where: { id } });
      return c ? { id: c.id, name: c.name, goal: c.goal, utmCampaign: c.utmCampaign } : null;
    },
    categories: async (ids, locale) => {
      const { siteUrl } = await getStoreInfo();
      const paths = await loadCategoryPaths();
      const rows = await prisma.category.findMany({
        where: { id: { in: ids }, enabled: true },
        include: { translations: true },
      });
      const out: AdCategory[] = [];
      for (const c of rows) {
        const t = c.translations.find((x) => x.locale === locale);
        const path = paths.get(c.id)?.[locale];
        if (!t || !path) continue;
        const products = await prisma.product.findMany({
          where: { status: 'ACTIVE', categories: { some: { categoryId: c.id } } },
          include: {
            translations: true,
            priceHistory: { orderBy: { effectiveFrom: 'asc' } },
          },
          orderBy: { updatedAt: 'desc' },
          take: 6,
        });
        out.push({
          id: c.id,
          name: t.name,
          url: `${siteUrl}${path}`,
          products: products.flatMap((p): AdProduct[] => {
            const pt = p.translations.find((x) => x.locale === locale);
            if (!pt) return [];
            const history: PricePoint[] = p.priceHistory.map((h) => ({
              priceBani: h.priceBani,
              effectiveFrom: h.effectiveFrom,
            }));
            // the price in force is the product's own price: keep the history consistent with it
            if (history.at(-1)?.priceBani !== p.priceBani)
              history.push({
                priceBani: p.priceBani,
                effectiveFrom: history.length ? p.updatedAt : new Date(0),
              });
            return [
              {
                sku: p.sku,
                name: pt.name,
                description: (pt.descriptionShort ?? '').slice(0, 300),
                url: `${siteUrl}${localizedPath(locale, '/p/[slug]', { slug: pt.slug })}`,
                priceHistory: history,
              },
            ];
          }),
        });
      }
      return out;
    },
    queries: async (locale) => {
      const since = new Date(Date.now() - 90 * 86_400_000);
      const rows = await prisma.searchQueryDaily.groupBy({
        by: ['query'],
        where: { locale, date: { gte: since } },
        _sum: { clicks: true, impressions: true },
        _avg: { position: true },
        orderBy: { _sum: { impressions: 'desc' } },
        take: 500,
      });
      return rows.map((r) => ({
        query: r.query,
        clicks: r._sum.clicks ?? 0,
        impressions: r._sum.impressions ?? 0,
        position: Math.round(r._avg.position ?? 0),
      }));
    },
    shop: async () => {
      const s = await getStoreInfo();
      return { siteUrl: s.siteUrl, brand: s.brandName };
    },
    ai: await liveDeps(),
    promptContext: (locale) => loadPromptContext(adCreativeV1, locale, { learningsArea: 'ads' }),
  };
}
