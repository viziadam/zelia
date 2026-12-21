/**
 * The SEO opportunity detector (SPEC-GROWTH S8.1): rules over aggregated Search Console rows and shop facts.
 * Pure: the server loads the data and passes it in. Every opportunity has a stable key (so it is never proposed
 * twice), the evidence it was found from, and an estimate of the extra clicks per 28 days that ranks the list.
 */
import type { VoiceLocale } from './brand-voice';
import type { RecType } from './recommendations';

export type OpportunityRule =
  | 'ctr_gap'
  | 'near_first_page'
  | 'cannibalization'
  | 'weak_meta'
  | 'missing_translation'
  | 'missing_alt'
  | 'redirect_404';
export const OPPORTUNITY_RULES: readonly OpportunityRule[] = [
  'ctr_gap',
  'near_first_page',
  'cannibalization',
  'weak_meta',
  'missing_translation',
  'missing_alt',
  'redirect_404',
];

export type Evidence = Record<string, string | number | string[]>;
export type Opportunity = {
  key: string;
  rule: OpportunityRule;
  /** The recommendation types an action may take; the AI generator picks, rule-solvable ones are made directly. */
  types: RecType[];
  locale: VoiceLocale | null;
  url: string | null;
  /** Estimated extra clicks in 28 days if solved. */
  score: number;
  evidence: Evidence;
};

/** A (page, query) pair over the window: clicks and impressions summed, CTR ×10000, position ×100 (impression-weighted). */
export type QueryAgg = {
  page: string;
  query: string;
  locale: VoiceLocale;
  clicks: number;
  impressions: number;
  position: number;
};

export const THRESHOLDS = {
  /** CTR gap: enough impressions for the rate to mean something, and a result that is on page 1–2. */
  ctrGapMinImpressions: 100,
  ctrGapMaxPosition: 1500,
  /** CTR below this share of the expected one counts as a gap. */
  ctrGapRatioPercent: 60,
  nearFirstMinImpressions: 50,
  nearFirstMinPosition: 500,
  nearFirstMaxPosition: 2000,
  cannibalMinImpressions: 20,
  translationMinImpressions: 30,
  redirectMinHits: 3,
  redirectMinSimilarityPercent: 50,
} as const;
export type Thresholds = typeof THRESHOLDS;

// ---- CTR curve ----------------------------------------------------------------------------------------------

/** Organic CTR by position 1..20, ×10000. The starting point; the shop's own data pulls it toward its reality. */
export const DEFAULT_CTR_CURVE: readonly number[] = [
  2850, 1570, 1100, 800, 610, 470, 370, 300, 250, 210, 170, 140, 120, 100, 90, 80, 70, 60, 50, 50,
];
const PRIOR_IMPRESSIONS = 500;

const positionBucket = (position: number): number =>
  Math.min(20, Math.max(1, Math.round(position / 100)));

/**
 * The expected CTR per position, learned from the shop's own rows: each position's rate is blended with the
 * default as if it had `PRIOR_IMPRESSIONS` impressions of default behaviour, so a position with little data stays
 * close to the default and one with a lot of data follows the shop.
 */
export function learnCtrCurve(
  rows: readonly Pick<QueryAgg, 'clicks' | 'impressions' | 'position'>[],
  prior: readonly number[] = DEFAULT_CTR_CURVE,
): number[] {
  const clicks = new Array<number>(20).fill(0);
  const impressions = new Array<number>(20).fill(0);
  for (const r of rows) {
    const i = positionBucket(r.position) - 1;
    clicks[i]! += r.clicks;
    impressions[i]! += r.impressions;
  }
  return prior.map((p, i) =>
    Math.round(
      ((clicks[i]! + (p / 10000) * PRIOR_IMPRESSIONS) / (impressions[i]! + PRIOR_IMPRESSIONS)) *
        10000,
    ),
  );
}

export const expectedCtr = (curve: readonly number[], position: number): number =>
  curve[positionBucket(position) - 1]!;

const ctrOf = (clicks: number, impressions: number): number =>
  impressions > 0 ? Math.round((clicks / impressions) * 10000) : 0;

// ---- rules over search rows ----------------------------------------------------------------------------------

/** Per page, the query that loses the most clicks against the expected CTR of its position. */
export function ctrGap(
  rows: readonly QueryAgg[],
  curve: readonly number[],
  t: Thresholds = THRESHOLDS,
): Opportunity[] {
  const best = new Map<string, { row: QueryAgg; lost: number; expected: number; ctr: number }>();
  for (const r of rows) {
    if (r.impressions < t.ctrGapMinImpressions || r.position > t.ctrGapMaxPosition) continue;
    const expected = expectedCtr(curve, r.position);
    const ctr = ctrOf(r.clicks, r.impressions);
    if (ctr * 100 >= expected * t.ctrGapRatioPercent) continue;
    const lost = Math.round((r.impressions * (expected - ctr)) / 10000);
    if (lost < 1) continue;
    const cur = best.get(r.page);
    if (!cur || lost > cur.lost) best.set(r.page, { row: r, lost, expected, ctr });
  }
  return [...best.values()].map(({ row, lost, expected, ctr }) => ({
    key: `ctr_gap:${row.page}`,
    rule: 'ctr_gap',
    types: ['meta_rewrite'],
    locale: row.locale,
    url: row.page,
    score: lost,
    evidence: {
      query: row.query,
      impressions: row.impressions,
      clicks: row.clicks,
      ctr,
      expectedCtr: expected,
      position: row.position,
    },
  }));
}

/** Per page, the queries that stand just behind page 1 (average position 5–20) with real demand. */
export function nearFirstPage(
  rows: readonly QueryAgg[],
  curve: readonly number[],
  t: Thresholds = THRESHOLDS,
): Opportunity[] {
  const byPage = new Map<string, QueryAgg[]>();
  for (const r of rows) {
    if (
      r.impressions < t.nearFirstMinImpressions ||
      r.position < t.nearFirstMinPosition ||
      r.position > t.nearFirstMaxPosition
    )
      continue;
    byPage.set(r.page, [...(byPage.get(r.page) ?? []), r]);
  }
  const target = expectedCtr(curve, 400);
  return [...byPage].map(([page, list]) => {
    const sorted = [...list].sort(
      (a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query),
    );
    const top = sorted[0]!;
    const gain = sorted.reduce(
      (n, r) =>
        n +
        Math.max(
          0,
          Math.round((r.impressions * (target - ctrOf(r.clicks, r.impressions))) / 10000),
        ),
      0,
    );
    return {
      key: `near_first_page:${page}`,
      rule: 'near_first_page' as const,
      types: ['category_text', 'internal_link'] as RecType[],
      locale: top.locale,
      url: page,
      score: gain,
      evidence: {
        queries: sorted.slice(0, 5).map((r) => r.query),
        impressions: sorted.reduce((n, r) => n + r.impressions, 0),
        position: top.position,
      },
    };
  });
}

/** A query for which several own URLs of the same language are shown. */
export function cannibalization(
  rows: readonly QueryAgg[],
  t: Thresholds = THRESHOLDS,
): Opportunity[] {
  const groups = new Map<string, QueryAgg[]>();
  for (const r of rows) {
    if (r.impressions < t.cannibalMinImpressions) continue;
    const k = `${r.locale}\u0000${r.query}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: Opportunity[] = [];
  for (const list of groups.values()) {
    const pages = new Map<string, number>();
    for (const r of list) pages.set(r.page, (pages.get(r.page) ?? 0) + r.impressions);
    if (pages.size < 2) continue;
    const ranked = [...pages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const secondary = ranked.slice(1).reduce((n, [, i]) => n + i, 0);
    const first = list[0]!;
    out.push({
      key: `cannibalization:${first.locale}:${first.query}`,
      rule: 'cannibalization',
      types: ['internal_link'],
      locale: first.locale,
      url: ranked[0]![0],
      // Consolidating the signals is worth roughly the secondary pages' impressions at a page-1 click rate.
      score: Math.round((secondary * 300) / 10000),
      evidence: {
        query: first.query,
        urls: ranked.map(([p]) => p),
        impressions: ranked.reduce((n, [, i]) => n + i, 0),
      },
    });
  }
  return out;
}

// ---- rules over shop facts ------------------------------------------------------------------------------------

export type PageFact = {
  url: string;
  locale: VoiceLocale;
  kind: 'product' | 'category';
  id: string;
  name?: string;
  seoTitle: string | null;
  seoDescription: string | null;
  impressions: number;
};

const len = (s: string) => Array.from(s.trim()).length;

/** Missing or badly sized meta description, or a title Google will cut. Pages with traffic rank first. */
export function weakMeta(pages: readonly PageFact[]): Opportunity[] {
  const out: Opportunity[] = [];
  for (const p of pages) {
    const problems: string[] = [];
    const d = p.seoDescription?.trim() ?? '';
    if (d === '') problems.push('description_missing');
    else if (len(d) < 120) problems.push('description_short');
    else if (len(d) > 160) problems.push('description_long');
    if (p.seoTitle && len(p.seoTitle) > 60) problems.push('title_long');
    if (!problems.length) continue;
    out.push({
      key: `weak_meta:${p.url}`,
      rule: 'weak_meta',
      types: [d === '' ? 'missing_meta_description' : 'meta_rewrite'],
      locale: p.locale,
      url: p.url,
      score: Math.round((p.impressions * 2) / 100),
      evidence: { kind: p.kind, id: p.id, problems, impressions: p.impressions },
    });
  }
  return out;
}

export type TranslationGap = {
  kind: 'product' | 'category';
  id: string;
  /** The Romanian page that has the traffic. */
  url: string;
  missing: VoiceLocale;
  impressions: number;
};

export function missingTranslation(
  gaps: readonly TranslationGap[],
  t: Thresholds = THRESHOLDS,
): Opportunity[] {
  return gaps
    .filter((g) => g.impressions >= t.translationMinImpressions)
    .map((g) => ({
      key: `missing_translation:${g.kind}:${g.id}:${g.missing}`,
      rule: 'missing_translation' as const,
      types: ['translation_draft'] as RecType[],
      locale: g.missing,
      url: g.url,
      score: Math.round((g.impressions * 3) / 100),
      evidence: { kind: g.kind, id: g.id, impressions: g.impressions },
    }));
}

export type ImageGap = {
  imageId: string;
  productId: string;
  productName: string;
  locale: VoiceLocale;
  url: string;
  impressions: number;
};

export const missingAlt = (images: readonly ImageGap[]): Opportunity[] =>
  images.map((i) => ({
    key: `missing_alt:${i.imageId}:${i.locale}`,
    rule: 'missing_alt' as const,
    types: ['missing_alt_text'] as RecType[],
    locale: i.locale,
    url: i.url,
    score: Math.round(i.impressions / 100),
    evidence: { imageId: i.imageId, productId: i.productId, productName: i.productName },
  }));

// ---- 404 -> redirect candidates ----------------------------------------------------------------------------------

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const tokens = (segments: readonly string[]): Set<string> =>
  new Set(
    fold(segments.join('/'))
      .split(/[^a-z0-9]+/)
      .filter((x) => x.length > 1),
  );

/** Romanian has no URL prefix; `/hu` and `/en` do. */
export function splitPath(path: string): { lang: VoiceLocale; rest: string[] } {
  const seg = path.split('/').filter(Boolean);
  return seg[0] === 'hu' || seg[0] === 'en'
    ? { lang: seg[0], rest: seg.slice(1) }
    : { lang: 'ro', rest: seg };
}

/**
 * The most similar live path of the same language (token overlap of the address words), or null when nothing is
 * close enough: a redirect to a wrong page is worse than a 404.
 */
export function suggestRedirect(
  path: string,
  known: readonly string[],
  minPercent = THRESHOLDS.redirectMinSimilarityPercent,
): { to: string; similarity: number } | null {
  const from = splitPath(path);
  const a = tokens(from.rest);
  if (a.size === 0) return null;
  let best: { to: string; similarity: number } | null = null;
  for (const k of known) {
    const cand = splitPath(k);
    if (cand.lang !== from.lang || k === path) continue;
    const b = tokens(cand.rest);
    let common = 0;
    for (const x of a) if (b.has(x)) common += 1;
    const similarity = Math.round((common * 100) / (a.size + b.size - common));
    if (
      similarity >= minPercent &&
      (!best || similarity > best.similarity || (similarity === best.similarity && k < best.to))
    )
      best = { to: k, similarity };
  }
  return best;
}

export type NotFoundFact = { path: string; hits: number };

export function redirect404(
  logs: readonly NotFoundFact[],
  known: readonly string[],
  t: Thresholds = THRESHOLDS,
): Opportunity[] {
  const out: Opportunity[] = [];
  for (const l of logs) {
    if (l.hits < t.redirectMinHits) continue;
    const c = suggestRedirect(l.path, known, t.redirectMinSimilarityPercent);
    if (!c) continue;
    out.push({
      key: `redirect_404:${l.path}`,
      rule: 'redirect_404',
      types: ['redirect_404'],
      locale: splitPath(l.path).lang,
      url: l.path,
      score: l.hits,
      evidence: { path: l.path, hits: l.hits, candidate: c.to, similarity: c.similarity },
    });
  }
  return out;
}

// ---- ranking ----------------------------------------------------------------------------------------------------------

/** Highest estimated gain first, then by key so the order never flickers; the same key is listed once. */
export function rankOpportunities(list: readonly Opportunity[], limit = 100): Opportunity[] {
  const seen = new Set<string>();
  return [...list]
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))
    .filter((o) => (seen.has(o.key) ? false : (seen.add(o.key), true)))
    .slice(0, limit);
}

/** The opportunities whose key has not been proposed (or decided recently): nothing is suggested twice. */
export const withoutKeys = (
  list: readonly Opportunity[],
  taken: ReadonlySet<string>,
): Opportunity[] => list.filter((o) => !taken.has(o.key));

// ---- texts of the recommendations made straight from a rule -------------------------------------------------------

/** Hungarian (the admin's base language): these texts are stored on the recommendation when it is created. */
export function ruleRecommendationTexts(o: Opportunity): {
  title: string;
  rationale: string;
  expectedImpact: string;
} {
  const e = o.evidence;
  if (o.rule === 'redirect_404')
    return {
      title: `404 → átirányítás: ${e.path}`,
      rationale: `A(z) ${e.path} cím ${e.hits}-szor 404-et adott. A legközelebbi élő oldal a(z) ${e.candidate} (${e.similarity}% egyezés a cím szavai között).`,
      expectedImpact: `A látogatók és a külső linkek nem vesznek el (${e.hits} találat 28 nap alatt).`,
    };
  return {
    title: `Hiányzó képleírás (${o.locale?.toUpperCase() ?? ''}): ${e.productName}`,
    rationale: `A termék képének nincs alt szövege ebben a nyelvben. A javaslat a terméknév; szerkesztheted jóváhagyás előtt.`,
    expectedImpact: 'Jobb képkeresési láthatóság és akadálymentesség.',
  };
}
