/**
 * Ad proposals (S9.7): the structure of a Google Search (RSA), Performance Max or Meta campaign, its character
 * limits, keywords, negatives, UTM links and the Google Ads Editor import. Pure. Nothing here talks to an ad
 * platform: the owner imports the CSV (everything Paused, so nothing spends) or copies the blocks.
 */
import type { VoiceLocale } from './brand-voice';
import { charLength, fold } from './quality-checks';

export const AD_PLATFORMS = ['google_search', 'google_pmax', 'meta'] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];
export const isAdPlatform = (v: unknown): v is AdPlatform => AD_PLATFORMS.includes(v as AdPlatform);

export const AD_STATUSES = ['draft', 'approved', 'rejected'] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

/** The platforms' own limits (characters as a reader counts them) and counts. */
export const AD_LIMITS = {
  headline: 30,
  description: 90,
  headlinesMin: 3,
  headlinesMax: 15,
  descriptionsMin: 2,
  descriptionsMax: 4,
  pmaxDescriptionsMax: 5,
  /** Performance Max: at least one description must be this short. */
  pmaxShortDescription: 60,
  longHeadline: 90,
  longHeadlinesMax: 5,
  businessName: 25,
  keywordChars: 80,
  keywordWords: 10,
  metaPrimary: 125,
  metaHeadline: 40,
  metaDescription: 30,
  metaAdsMax: 5,
  /** A daily budget between 5 and 1000 RON; the owner sets the real one on the platform. */
  budgetMinBani: 500,
  budgetMaxBani: 100_000,
} as const;

export type MatchType = 'phrase' | 'exact' | 'broad';
export type AdKeyword = { text: string; match: MatchType; source: 'gsc' | 'catalog' };

export type SearchGroup = {
  name: string;
  keywords: AdKeyword[];
  headlines: string[];
  descriptions: string[];
  finalUrl: string;
};
export type SearchStructure = {
  kind: 'google_search';
  campaignName: string;
  dailyBudgetBani: number;
  groups: SearchGroup[];
  negatives: string[];
};
export type PmaxStructure = {
  kind: 'google_pmax';
  campaignName: string;
  dailyBudgetBani: number;
  businessName: string;
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  finalUrl: string;
  /** Search themes: hints for the audience signal, not keywords. */
  searchThemes: string[];
};
export type MetaCta = 'SHOP_NOW' | 'LEARN_MORE';
export type MetaAd = {
  name: string;
  primaryText: string;
  headline: string;
  description: string;
  cta: MetaCta;
  finalUrl: string;
};
export type MetaStructure = {
  kind: 'meta';
  campaignName: string;
  objective: 'sales' | 'traffic';
  dailyBudgetBani: number;
  audience: { country: 'RO'; ageMin: number; ageMax: number; language: VoiceLocale };
  ads: MetaAd[];
};
export type AdStructure = SearchStructure | PmaxStructure | MetaStructure;

// ---- links ----------------------------------------------------------------------------------------------------

/** The UTM tags of an ad link: Google = google / cpc, Meta = facebook / paid_social, campaign = the campaign's name. */
export function adUrl(platform: AdPlatform, url: string, utmCampaign: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set('utm_source', platform === 'meta' ? 'facebook' : 'google');
    u.searchParams.set('utm_medium', platform === 'meta' ? 'paid_social' : 'cpc');
    u.searchParams.set('utm_campaign', utmCampaign);
    return u.toString();
  } catch {
    return url;
  }
}

// ---- keywords -------------------------------------------------------------------------------------------------

/** What Google Ads rejects in a keyword. */
const KEYWORD_FORBIDDEN = /[!@%^()={};~`<>?\\|,"]/g;

/** A keyword as the platform takes it: lower case, single spaces, no forbidden symbols; null when unusable. */
export function normalizeKeyword(raw: string): string | null {
  const t = raw.replace(KEYWORD_FORBIDDEN, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!t) return null;
  if (charLength(t) > AD_LIMITS.keywordChars) return null;
  if (t.split(' ').length > AD_LIMITS.keywordWords) return null;
  return t;
}

/** Words that never belong in a paid search keyword of a shop (people looking for free, used or repair). */
const BASE_NEGATIVES: Record<VoiceLocale, string[]> = {
  ro: [
    'gratis',
    'gratuit',
    'second hand',
    'folosit',
    'diy',
    'tutorial',
    'reparatie',
    'service',
    'cum sa',
    'imagini',
    'poze',
    'desen',
    'pdf',
    'locuri de munca',
    'angajare',
  ],
  hu: [
    'ingyen',
    'ingyenes',
    'használt',
    'bontott',
    'javítás',
    'szerviz',
    'hogyan',
    'kép',
    'rajz',
    'pdf',
    'állás',
    'diy',
  ],
  en: [
    'free',
    'used',
    'second hand',
    'diy',
    'tutorial',
    'repair',
    'how to',
    'images',
    'drawing',
    'pdf',
    'jobs',
    'careers',
  ],
};

export const baselineNegatives = (locale: VoiceLocale): string[] => [...BASE_NEGATIVES[locale]];

/** The negatives of a campaign: the baseline of every language, plus the extra ones, normalised and without duplicates. */
export function mergeNegatives(
  locale: VoiceLocale,
  extra: readonly string[] = [],
  all = false,
): string[] {
  const lists = all ? Object.values(BASE_NEGATIVES).flat() : BASE_NEGATIVES[locale];
  return uniqueKeywords([...lists, ...extra]);
}

export type QueryRow = { query: string; clicks: number; impressions: number; position: number };

const words = (s: string): string[] => fold(s).split(' ').filter(Boolean);

/**
 * The keywords of one category's ad group: the category name itself (from the catalog) and the Search Console
 * queries that share a significant word with it (the people already finding the shop for it), the most seen first.
 * Queries with a baseline negative in them, and duplicates, are left out.
 */
export function keywordsForCategory(a: {
  categoryName: string;
  queries: readonly QueryRow[];
  locale: VoiceLocale;
  minImpressions?: number;
  limit?: number;
}): AdKeyword[] {
  const limit = a.limit ?? 12;
  const minImpressions = a.minImpressions ?? 20;
  const out: AdKeyword[] = [];
  const seen = new Set<string>();
  const add = (text: string, source: AdKeyword['source']) => {
    const k = normalizeKeyword(text);
    if (!k || seen.has(fold(k)) || out.length >= limit) return;
    seen.add(fold(k));
    out.push({ text: k, match: source === 'catalog' ? 'exact' : 'phrase', source });
  };
  add(a.categoryName, 'catalog');
  const key = words(a.categoryName).filter((w) => w.length >= 4);
  const negatives = mergeNegatives(a.locale, [], true).map(fold);
  const bad = (q: string) => negatives.some((n) => ` ${fold(q)} `.includes(` ${n} `));
  const rows = [...a.queries]
    .filter((q) => q.impressions >= minImpressions && !bad(q.query))
    .filter((q) => {
      const w = words(q.query);
      return key.some((k) => w.includes(k));
    })
    .sort((x, y) => y.impressions - x.impressions || x.query.localeCompare(y.query));
  for (const q of rows) add(q.query, 'gsc');
  return out;
}

// ---- texts ----------------------------------------------------------------------------------------------------

export type Rejected = { text: string; reason: 'too_long' | 'duplicate' | 'exclamation' | 'empty' };

/**
 * Keeps the usable texts: trimmed, single spaced, within the limit, no duplicates (compared without case and
 * accents), no "!" where the platform forbids it, at most `maxCount`. The rest is returned with the reason.
 */
export function fitTexts(
  raw: readonly string[],
  a: { max: number; maxCount: number; noExclamation?: boolean },
): { kept: string[]; rejected: Rejected[] } {
  const kept: string[] = [];
  const rejected: Rejected[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const text = r.replace(/\s+/g, ' ').trim();
    const reject = (reason: Rejected['reason']) => rejected.push({ text, reason });
    if (!text) reject('empty');
    else if (charLength(text) > a.max) reject('too_long');
    else if (a.noExclamation && text.includes('!')) reject('exclamation');
    else if (seen.has(fold(text))) reject('duplicate');
    else if (kept.length >= a.maxCount) reject('too_long');
    else {
      seen.add(fold(text));
      kept.push(text);
    }
  }
  return { kept, rejected };
}

/** Counts the rejected texts per reason, as issue codes (`dropped_too_long:3`). */
export function rejectedIssues(rejected: readonly Rejected[]): string[] {
  const n = new Map<string, number>();
  for (const r of rejected) if (r.reason !== 'empty') n.set(r.reason, (n.get(r.reason) ?? 0) + 1);
  return [...n].map(([reason, count]) => `dropped_${reason}:${count}`);
}

// ---- validation -----------------------------------------------------------------------------------------------

/** Issues are codes, optionally with a detail (`headlines_min:2/3`); the admin translates them. */
export type AdIssue = string;

function textIssues(
  list: readonly string[],
  a: { name: string; max: number; min: number; maxCount: number; noExclamation: boolean },
): AdIssue[] {
  const out: AdIssue[] = [];
  if (list.length < a.min) out.push(`${a.name}_min:${list.length}/${a.min}`);
  if (list.length > a.maxCount) out.push(`${a.name}_max:${list.length}/${a.maxCount}`);
  const seen = new Set<string>();
  list.forEach((t, i) => {
    if (charLength(t.trim()) > a.max) out.push(`${a.name}_long:${i + 1}`);
    if (!t.trim()) out.push(`${a.name}_empty:${i + 1}`);
    if (a.noExclamation && t.includes('!')) out.push(`${a.name}_exclamation:${i + 1}`);
    const f = fold(t);
    if (f && seen.has(f)) out.push(`${a.name}_duplicate:${i + 1}`);
    seen.add(f);
  });
  return out;
}

const budgetIssues = (bani: number): AdIssue[] =>
  Number.isInteger(bani) && bani >= AD_LIMITS.budgetMinBani && bani <= AD_LIMITS.budgetMaxBani
    ? []
    : ['budget_invalid'];

const urlIssue = (url: string, platform: AdPlatform): AdIssue[] => {
  try {
    const u = new URL(url);
    const want = platform === 'meta' ? 'paid_social' : 'cpc';
    return u.searchParams.get('utm_medium') === want && u.searchParams.get('utm_campaign')
      ? []
      : ['url_missing_utm'];
  } catch {
    return ['url_invalid'];
  }
};

export function validateStructure(s: AdStructure): AdIssue[] {
  const out: AdIssue[] = [...budgetIssues(s.dailyBudgetBani)];
  if (!s.campaignName.trim()) out.push('name_empty');
  if (s.kind === 'google_search') {
    if (!s.groups.length) out.push('groups_none');
    s.groups.forEach((g, gi) => {
      const p = `g${gi + 1}.`;
      if (!g.keywords.length) out.push(`${p}keywords_none`);
      for (const k of g.keywords)
        if (normalizeKeyword(k.text) !== k.text) out.push(`${p}keyword_invalid`);
      out.push(
        ...textIssues(g.headlines, {
          name: 'headlines',
          max: AD_LIMITS.headline,
          min: AD_LIMITS.headlinesMin,
          maxCount: AD_LIMITS.headlinesMax,
          noExclamation: true,
        }).map((i) => p + i),
        ...textIssues(g.descriptions, {
          name: 'descriptions',
          max: AD_LIMITS.description,
          min: AD_LIMITS.descriptionsMin,
          maxCount: AD_LIMITS.descriptionsMax,
          noExclamation: false,
        }).map((i) => p + i),
        ...urlIssue(g.finalUrl, 'google_search').map((i) => p + i),
      );
    });
  } else if (s.kind === 'google_pmax') {
    if (!s.businessName.trim() || charLength(s.businessName) > AD_LIMITS.businessName)
      out.push('business_name_invalid');
    out.push(
      ...textIssues(s.headlines, {
        name: 'headlines',
        max: AD_LIMITS.headline,
        min: AD_LIMITS.headlinesMin,
        maxCount: AD_LIMITS.headlinesMax,
        noExclamation: true,
      }),
      ...textIssues(s.longHeadlines, {
        name: 'long_headlines',
        max: AD_LIMITS.longHeadline,
        min: 1,
        maxCount: AD_LIMITS.longHeadlinesMax,
        noExclamation: true,
      }),
      ...textIssues(s.descriptions, {
        name: 'descriptions',
        max: AD_LIMITS.description,
        min: AD_LIMITS.descriptionsMin,
        maxCount: AD_LIMITS.pmaxDescriptionsMax,
        noExclamation: false,
      }),
      ...urlIssue(s.finalUrl, 'google_pmax'),
    );
    if (!s.descriptions.some((d) => charLength(d.trim()) <= AD_LIMITS.pmaxShortDescription))
      out.push('descriptions_short_missing');
  } else {
    if (!s.ads.length) out.push('ads_none');
    if (s.ads.length > AD_LIMITS.metaAdsMax)
      out.push(`ads_max:${s.ads.length}/${AD_LIMITS.metaAdsMax}`);
    if (s.audience.ageMin < 18 || s.audience.ageMax < s.audience.ageMin || s.audience.ageMax > 65)
      out.push('audience_age_invalid');
    s.ads.forEach((ad, i) => {
      const p = `a${i + 1}.`;
      if (!ad.primaryText.trim() || charLength(ad.primaryText) > AD_LIMITS.metaPrimary)
        out.push(`${p}primary_text_invalid`);
      if (!ad.headline.trim() || charLength(ad.headline) > AD_LIMITS.metaHeadline)
        out.push(`${p}headline_invalid`);
      if (charLength(ad.description) > AD_LIMITS.metaDescription) out.push(`${p}description_long`);
      out.push(...urlIssue(ad.finalUrl, 'meta').map((x) => p + x));
    });
  }
  return out;
}

// ---- export ---------------------------------------------------------------------------------------------------

/** Whole bani as a decimal amount ("12.50"), without floating point. */
export const moneyDecimal = (bani: number): string =>
  `${Math.floor(bani / 100)}.${String(bani % 100).padStart(2, '0')}`;

const LANGUAGE_NAME: Record<VoiceLocale, string> = {
  ro: 'Romanian',
  hu: 'Hungarian',
  en: 'English',
};

const CRITERION: Record<MatchType, string> = { phrase: 'Phrase', exact: 'Exact', broad: 'Broad' };

const EDITOR_COLUMNS = [
  'Campaign',
  'Campaign Type',
  'Budget',
  'Budget type',
  'Languages',
  'Bid Strategy Type',
  'Campaign Status',
  'Ad Group',
  'Ad Group Status',
  'Keyword',
  'Criterion Type',
  'Ad type',
  ...Array.from({ length: 15 }, (_, i) => `Headline ${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `Long headline ${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `Description ${i + 1}`),
  'Business name',
  'Asset Group',
  'Asset Group Status',
  'Final URL',
  'Status',
] as const;
/**
 * Comma separated, quoted where needed. Not the shared `toCsv`: that one prefixes a quote to cells starting with
 * "-", "+" or "=" (spreadsheet formula protection), which would change an ad text such as "-20% la troler".
 */
function csvText(rows: readonly (readonly string[])[]): string {
  const esc = (c: string) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

type EditorRow = Partial<Record<(typeof EDITOR_COLUMNS)[number], string>>;

function numbered(prefix: string, list: readonly string[]): EditorRow {
  const row: Record<string, string> = {};
  list.forEach((t, i) => (row[`${prefix} ${i + 1}`] = t));
  return row as EditorRow;
}

/**
 * The Google Ads Editor import of a proposal as CSV text (UTF-8 with BOM, comma separated). Every campaign, ad
 * group, asset group, keyword and ad is Paused: importing it spends nothing until the owner enables it.
 * Null for a Meta proposal (Meta has no import file: the copy blocks are used there).
 */
export function googleAdsEditorCsv(s: AdStructure, locale: VoiceLocale): string | null {
  if (s.kind === 'meta') return null;
  const rows: EditorRow[] = [];
  const campaign: EditorRow = {
    Campaign: s.campaignName,
    'Campaign Type': s.kind === 'google_search' ? 'Search' : 'Performance Max',
    Budget: moneyDecimal(s.dailyBudgetBani),
    'Budget type': 'Daily',
    Languages: LANGUAGE_NAME[locale],
    // TODO(owner-decision): bid strategy defaults (Maximize clicks / Maximize conversion value) and the Editor
    // column names are best effort until the owner has imported a first file; see PROGRESS.md "Döntésre vár".
    'Bid Strategy Type':
      s.kind === 'google_search' ? 'Maximize clicks' : 'Maximize conversion value',
    'Campaign Status': 'Paused',
  };
  rows.push(campaign);
  if (s.kind === 'google_search') {
    for (const g of s.groups) {
      rows.push({ Campaign: s.campaignName, 'Ad Group': g.name, 'Ad Group Status': 'Paused' });
      for (const k of g.keywords)
        rows.push({
          Campaign: s.campaignName,
          'Ad Group': g.name,
          Keyword: k.text,
          'Criterion Type': CRITERION[k.match],
          Status: 'Paused',
        });
      rows.push({
        Campaign: s.campaignName,
        'Ad Group': g.name,
        'Ad type': 'Responsive search ad',
        ...numbered('Headline', g.headlines),
        ...numbered('Description', g.descriptions),
        'Final URL': g.finalUrl,
        Status: 'Paused',
      });
    }
    for (const n of s.negatives)
      rows.push({
        Campaign: s.campaignName,
        Keyword: n,
        'Criterion Type': 'Campaign Negative Phrase',
      });
  } else {
    rows.push({
      Campaign: s.campaignName,
      'Asset Group': `${s.campaignName} – assets`,
      'Asset Group Status': 'Paused',
      ...numbered('Headline', s.headlines),
      ...numbered('Long headline', s.longHeadlines),
      ...numbered('Description', s.descriptions),
      'Business name': s.businessName,
      'Final URL': s.finalUrl,
    });
  }
  const table = [
    [...EDITOR_COLUMNS] as string[],
    ...rows.map((r) => EDITOR_COLUMNS.map((c) => r[c] ?? '')),
  ];
  return `\uFEFF${csvText(table)}`;
}

export type CopyBlock = { key: string; lines: string[] };

/** The proposal as plain text blocks, one per thing the owner pastes into the platform. */
export function copyBlocks(s: AdStructure): CopyBlock[] {
  if (s.kind === 'google_search') {
    return [
      ...s.groups.flatMap((g, i) => [
        { key: `g${i + 1}.keywords`, lines: g.keywords.map((k) => formatKeyword(k)) },
        { key: `g${i + 1}.headlines`, lines: g.headlines },
        { key: `g${i + 1}.descriptions`, lines: g.descriptions },
      ]),
      { key: 'negatives', lines: s.negatives },
    ];
  }
  if (s.kind === 'google_pmax') {
    return [
      { key: 'headlines', lines: s.headlines },
      { key: 'long_headlines', lines: s.longHeadlines },
      { key: 'descriptions', lines: s.descriptions },
      { key: 'search_themes', lines: s.searchThemes },
    ];
  }
  return s.ads.flatMap((a, i) => [
    { key: `a${i + 1}.primary`, lines: [a.primaryText] },
    { key: `a${i + 1}.headline`, lines: [a.headline] },
    { key: `a${i + 1}.description`, lines: [a.description] },
  ]);
}

/** A keyword as written in the platform: "phrase", [exact] or plain broad. */
export function formatKeyword(k: AdKeyword): string {
  return k.match === 'phrase' ? `"${k.text}"` : k.match === 'exact' ? `[${k.text}]` : k.text;
}

/** One text per line, as the edit form shows a list; blank lines dropped. */
export const toLines = (list: readonly string[]): string => list.join('\n');
export const fromLines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** Every text of a proposal that is shown to people: what the quality checks look at. */
export function adTexts(
  s: AdStructure,
): { field: 'rsa_headline' | 'rsa_description' | 'body'; text: string }[] {
  if (s.kind === 'google_search')
    return s.groups.flatMap((g) => [
      ...g.headlines.map((text) => ({ field: 'rsa_headline' as const, text })),
      ...g.descriptions.map((text) => ({ field: 'rsa_description' as const, text })),
    ]);
  if (s.kind === 'google_pmax')
    return [
      ...s.headlines.map((text) => ({ field: 'rsa_headline' as const, text })),
      ...s.longHeadlines.map((text) => ({ field: 'body' as const, text })),
      ...s.descriptions.map((text) => ({ field: 'rsa_description' as const, text })),
    ];
  return s.ads.flatMap((a) => [
    { field: 'body' as const, text: a.primaryText },
    { field: 'body' as const, text: a.headline },
    { field: 'body' as const, text: a.description },
  ]);
}

/** Status of a proposal: only a draft changes; export and the later controls need an approval. */
export const canEditAd = (status: AdStatus): boolean => status === 'draft';
export const canApproveAd = (status: AdStatus, issues: readonly AdIssue[]): boolean =>
  status === 'draft' && issues.length === 0;
export const canExportAd = (status: AdStatus): boolean => status === 'approved';

// ---- editing --------------------------------------------------------------------------------------------------

/** A keyword line as the owner types or pastes it: "phrase", [exact] or plain broad. Null when unusable. */
export function parseKeywordLine(
  line: string,
  source: AdKeyword['source'] = 'catalog',
): AdKeyword | null {
  const t = line.trim();
  const match: MatchType = /^".*"$/.test(t) ? 'phrase' : /^\[.*\]$/.test(t) ? 'exact' : 'broad';
  const text = normalizeKeyword(match === 'broad' ? t : t.slice(1, -1));
  return text ? { text, match, source } : null;
}

/** Keyword-like texts normalised and without duplicates (accents and case ignored), in the given order. */
export function uniqueKeywords(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const k = normalizeKeyword(raw);
    if (!k || seen.has(fold(k))) continue;
    seen.add(fold(k));
    out.push(k);
  }
  return out;
}

/** What the edit form can change; every part is optional and lists are given as lines. */
export type AdEdits = {
  campaignName?: string;
  dailyBudgetBani?: number;
  negatives?: string[];
  groups?: { name?: string; keywords?: string[]; headlines?: string[]; descriptions?: string[] }[];
  headlines?: string[];
  longHeadlines?: string[];
  descriptions?: string[];
  businessName?: string;
  searchThemes?: string[];
  objective?: MetaStructure['objective'];
  ageMin?: number;
  ageMax?: number;
  ads?: Partial<Pick<MetaAd, 'primaryText' | 'headline' | 'description' | 'cta'>>[];
};

/** Applies the edit form to a structure (links, platform and group count stay); the result is checked by `validateStructure`. */
export function applyEdits(s: AdStructure, e: AdEdits): AdStructure {
  const base = {
    campaignName: e.campaignName?.trim() ?? s.campaignName,
    dailyBudgetBani: e.dailyBudgetBani ?? s.dailyBudgetBani,
  };
  if (s.kind === 'google_search') {
    const known = new Map(
      s.groups.flatMap((g) => g.keywords.map((k) => [k.text, k.source] as const)),
    );
    return {
      ...s,
      ...base,
      negatives: e.negatives ? uniqueKeywords(e.negatives) : s.negatives,
      groups: s.groups.map((g, i) => {
        const ed = e.groups?.[i];
        if (!ed) return g;
        return {
          ...g,
          name: ed.name?.trim() || g.name,
          keywords: ed.keywords
            ? ed.keywords.flatMap((l) => {
                const k = parseKeywordLine(l);
                return k ? [{ ...k, source: known.get(k.text) ?? ('catalog' as const) }] : [];
              })
            : g.keywords,
          headlines: ed.headlines ?? g.headlines,
          descriptions: ed.descriptions ?? g.descriptions,
        };
      }),
    };
  }
  if (s.kind === 'google_pmax')
    return {
      ...s,
      ...base,
      businessName: e.businessName?.trim() ?? s.businessName,
      headlines: e.headlines ?? s.headlines,
      longHeadlines: e.longHeadlines ?? s.longHeadlines,
      descriptions: e.descriptions ?? s.descriptions,
      searchThemes: e.searchThemes ?? s.searchThemes,
    };
  return {
    ...s,
    ...base,
    objective: e.objective ?? s.objective,
    audience: {
      ...s.audience,
      ageMin: e.ageMin ?? s.audience.ageMin,
      ageMax: e.ageMax ?? s.audience.ageMax,
    },
    ads: s.ads.map((a, i) => ({ ...a, ...stripUndefined(e.ads?.[i] ?? {}) })),
  };
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** An issue code taken apart: where (`g2.` = ad group 2, `a1.` = ad 1), what, and the detail after the colon. */
export function parseIssue(issue: AdIssue): {
  scope: { kind: 'group' | 'ad'; n: number } | null;
  code: string;
  detail: string;
} {
  const m = /^([ga])(\d+)\.(.*)$/.exec(issue);
  const rest = m ? m[3]! : issue;
  const i = rest.indexOf(':');
  return {
    scope: m ? { kind: m[1] === 'g' ? 'group' : 'ad', n: Number(m[2]) } : null,
    code: i < 0 ? rest : rest.slice(0, i),
    detail: i < 0 ? '' : rest.slice(i + 1),
  };
}
