import {
  THRESHOLDS,
  cannibalization,
  ctrGap,
  learnCtrCurve,
  missingAlt,
  missingTranslation,
  nearFirstPage,
  rankOpportunities,
  redirect404,
  ruleRecommendationTexts,
  weakMeta,
  withoutKeys,
  type ImageGap,
  type Opportunity,
  type PageFact,
  type QueryAgg,
  type TranslationGap,
} from '@/domain/growth/opportunities';
import type { Prisma } from '@/generated/prisma/client';
import { localizedPath } from '@/i18n/paths';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { loadCategoryPaths } from '@/server/seo/paths';
import { createRecommendation, liveRecDeps, type RecDeps } from './recommendations';

export const WINDOW_DAYS = 28;

const productPath = (l: AppLocale, slug: string) => localizedPath(l, '/p/[slug]', { slug });
const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The last 28 days of Search Console rows, summed per page and query (position weighted by impressions). */
export async function loadQueryRows(now: Date): Promise<QueryAgg[]> {
  const to = new Date(now.getTime() - DAY);
  const from = new Date(now.getTime() - WINDOW_DAYS * DAY);
  const rows = await prisma.$queryRaw<
    {
      page: string;
      query: string;
      locale: string;
      clicks: number;
      impressions: number;
      position: number;
    }[]
  >`
    SELECT page, query, locale,
           SUM(clicks)::int AS clicks,
           SUM(impressions)::int AS impressions,
           CASE WHEN SUM(impressions) > 0
                THEN ROUND(SUM(position::numeric * impressions) / SUM(impressions))::int
                ELSE 0 END AS position
      FROM "SearchQueryDaily"
     WHERE date >= ${isoDay(from)}::date AND date <= ${isoDay(to)}::date
     GROUP BY page, query, locale`;
  return rows
    .filter((r) => r.locale === 'ro' || r.locale === 'hu' || r.locale === 'en')
    .map((r) => ({ ...r, locale: r.locale as AppLocale }));
}

type ShopFacts = {
  pages: PageFact[];
  gaps: TranslationGap[];
  images: ImageGap[];
  known: string[];
};

/** Meta, translation and alt-text facts of the live catalogue, with the traffic of each page. */
async function loadShopFacts(traffic: Map<string, number>): Promise<ShopFacts> {
  const facts: ShopFacts = { pages: [], gaps: [], images: [], known: [] };
  const impressions = (url: string) => traffic.get(url) ?? 0;

  const products = await prisma.product.findMany({
    where: { status: 'ACTIVE' },
    select: {
      id: true,
      translations: {
        select: { locale: true, name: true, slug: true, seoTitle: true, seoDescription: true },
      },
      images: {
        select: { id: true, translations: { select: { locale: true, alt: true } } },
        orderBy: { position: 'asc' },
      },
    },
  });
  for (const p of products) {
    const live = p.translations.filter((t) => t.name.trim() !== '');
    for (const t of live) {
      const url = productPath(t.locale, t.slug);
      facts.known.push(url);
      facts.pages.push({
        url,
        locale: t.locale,
        kind: 'product',
        id: p.id,
        name: t.name,
        seoTitle: t.seoTitle,
        seoDescription: t.seoDescription,
        impressions: impressions(url),
      });
      for (const img of p.images) {
        const alt = img.translations.find((x) => x.locale === t.locale)?.alt ?? '';
        if (alt.trim() === '')
          facts.images.push({
            imageId: img.id,
            productId: p.id,
            productName: t.name,
            locale: t.locale,
            url,
            impressions: impressions(url),
          });
      }
    }
    const ro = live.find((t) => t.locale === 'ro');
    if (ro)
      for (const l of LOCALES)
        if (l !== 'ro' && !live.some((t) => t.locale === l))
          facts.gaps.push({
            kind: 'product',
            id: p.id,
            url: productPath('ro', ro.slug),
            missing: l,
            impressions: impressions(productPath('ro', ro.slug)),
          });
  }

  const paths = await loadCategoryPaths();
  const categories = await prisma.category.findMany({
    where: { enabled: true },
    select: {
      id: true,
      translations: { select: { locale: true, name: true, seoTitle: true, seoDescription: true } },
    },
  });
  for (const c of categories) {
    const live = c.translations.filter((t) => t.name.trim() !== '');
    for (const t of live) {
      const url = paths.get(c.id)?.[t.locale];
      if (!url) continue;
      facts.known.push(url);
      facts.pages.push({
        url,
        locale: t.locale,
        kind: 'category',
        id: c.id,
        name: t.name,
        seoTitle: t.seoTitle,
        seoDescription: t.seoDescription,
        impressions: impressions(url),
      });
    }
    const roUrl = paths.get(c.id)?.ro;
    if (roUrl && live.some((t) => t.locale === 'ro'))
      for (const l of LOCALES)
        if (l !== 'ro' && !live.some((t) => t.locale === l))
          facts.gaps.push({
            kind: 'category',
            id: c.id,
            url: roUrl,
            missing: l,
            impressions: impressions(roUrl),
          });
  }
  return facts;
}

export type OpportunityReport = {
  /** All opportunities found, ranked. */
  list: Opportunity[];
  curve: number[];
  /** Every live catalogue page, by path (what a path is, for the AI tasks). */
  pages: PageFact[];
  range: { from: string; to: string };
};

/** Runs every rule over the live data. Nothing is written. */
export async function detectOpportunities(
  now = new Date(),
  limit = 200,
): Promise<OpportunityReport> {
  const rows = await loadQueryRows(now);
  const traffic = new Map<string, number>();
  for (const r of rows) traffic.set(r.page, (traffic.get(r.page) ?? 0) + r.impressions);
  const curve = learnCtrCurve(rows);
  const facts = await loadShopFacts(traffic);
  const notFound = await prisma.notFoundLog.findMany({
    where: { count: { gte: THRESHOLDS.redirectMinHits } },
    orderBy: { count: 'desc' },
    take: 200,
    select: { path: true, count: true },
  });
  const all = [
    ...ctrGap(rows, curve),
    ...nearFirstPage(rows, curve),
    ...cannibalization(rows),
    ...weakMeta(facts.pages),
    ...missingTranslation(facts.gaps),
    ...missingAlt(facts.images),
    ...redirect404(
      notFound.map((n) => ({ path: n.path, hits: n.count })),
      facts.known,
    ),
  ];
  return {
    list: rankOpportunities(all, limit),
    curve,
    pages: facts.pages,
    range: {
      from: isoDay(new Date(now.getTime() - WINDOW_DAYS * DAY)),
      to: isoDay(new Date(now.getTime() - DAY)),
    },
  };
}

/** How long a decided or finished recommendation keeps its opportunity from being proposed again. */
const COOLDOWN_DAYS = 60;

/** The keys that already have a recommendation: open ones always, finished ones for a while. */
export async function takenOpportunityKeys(now = new Date()): Promise<Set<string>> {
  const since = new Date(now.getTime() - COOLDOWN_DAYS * DAY);
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    SELECT DISTINCT evidence->>'key' AS key
      FROM "Recommendation"
     WHERE evidence ? 'key'
       AND (status IN ('new', 'approved', 'applied')
            OR "createdAt" > ${since})`;
  return new Set(rows.map((r) => r.key).filter(Boolean));
}

export type MaterializeResult = { created: number; skipped: number };

/**
 * Makes the recommendations that need no AI text: a 404 with a clear target becomes a redirect proposal, an
 * image without alt text one with the product name. Their autopilot level decides whether they are applied at
 * once; the others stay in the inbox. The opportunity key goes into the evidence, so it is never made twice.
 */
export async function materializeRuleRecommendations(
  list: readonly Opportunity[],
  opts: { taken?: ReadonlySet<string>; deps?: RecDeps; now?: Date } = {},
): Promise<MaterializeResult> {
  const taken = opts.taken ?? (await takenOpportunityKeys(opts.now));
  const res: MaterializeResult = { created: 0, skipped: 0 };
  for (const o of withoutKeys(list, taken)) {
    const type = o.types[0];
    const texts = ruleRecommendationTexts(o);
    let proposed: Prisma.InputJsonValue | null = null;
    if (o.rule === 'redirect_404' && type === 'redirect_404')
      proposed = { fromPath: String(o.evidence.path), toPath: String(o.evidence.candidate) };
    else if (o.rule === 'missing_alt' && type === 'missing_alt_text' && o.locale)
      proposed = {
        imageId: String(o.evidence.imageId),
        locale: o.locale,
        text: String(o.evidence.productName).slice(0, 200),
      };
    if (!proposed || !type) continue;
    const rec = await createRecommendation(
      {
        type,
        title: texts.title,
        rationale: texts.rationale,
        expectedImpact: texts.expectedImpact,
        evidence: { key: o.key, rule: o.rule, ...o.evidence },
        proposed,
        source: 'rule',
      },
      opts.now,
      opts.deps ?? liveRecDeps,
    );
    if (rec) res.created += 1;
    else res.skipped += 1; // the area is switched off (autopilot level 0)
  }
  return res;
}
