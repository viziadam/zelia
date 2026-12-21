/**
 * Deterministic checks of AI-written copy (SPEC-GROWTH ch. 5 point 4, S7.3). Pure: every checker takes text and
 * facts and returns issues; the server module adds the AI editor and the one fix round on top. An `error` makes
 * the text unusable as it stands, a `warning` is shown to the reviewer.
 */
import { lowestPriorPrice, type PricePoint } from '@/domain/omnibus';
import type { BrandVoice, VoiceLocale } from './brand-voice';

export type IssueSeverity = 'error' | 'warning';
export type Issue = { code: IssueCode; severity: IssueSeverity; detail?: string };
export type IssueCode =
  | 'too_short'
  | 'too_long'
  | 'cedilla_diacritics'
  | 'banned_phrase'
  | 'ai_cliche'
  | 'unverified_percent'
  | 'unverified_price'
  | 'external_link'
  | 'missing_utm'
  | 'dead_link'
  | 'personal_data'
  | 'invented_attribute'
  | 'editor_low_score';

/** What a piece of text is: the limits of SPEC-GROWTH ch. 5 apply per field, not per channel. */
export const FIELD_LIMITS = {
  meta_title: { max: 60 },
  meta_description: { min: 120, max: 160 },
  google_title: { max: 60 },
  rsa_headline: { max: 30 },
  rsa_description: { max: 90 },
  email_subject: { max: 60 },
  email_preheader: { max: 100 },
  ig_caption: { max: 2200 },
  /** Free-running text (product copy, posts, mails): no length rule. */
  body: {},
} as const satisfies Record<string, { min?: number; max?: number }>;
export type FieldKind = keyof typeof FIELD_LIMITS;
export const FIELD_KINDS = Object.keys(FIELD_LIMITS) as FieldKind[];

const issue = (code: IssueCode, severity: IssueSeverity, detail?: string): Issue => ({
  code,
  severity,
  ...(detail === undefined ? {} : { detail }),
});

/** Lower case and without accents, so "ş" and "ș" and "s" compare equal in phrase lists. */
export const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Length in characters as a reader counts them (a surrogate pair is one). */
export const charLength = (s: string): number => Array.from(s).length;

export function checkLength(field: FieldKind, text: string): Issue[] {
  const limit: { min?: number; max?: number } = FIELD_LIMITS[field];
  const n = charLength(text.trim());
  if (limit.max !== undefined && n > limit.max)
    return [issue('too_long', 'error', `${n}/${limit.max}`)];
  if (limit.min !== undefined && n < limit.min)
    return [issue('too_short', 'error', `${n}/${limit.min}`)];
  return [];
}

/** Romanian is written with comma-below ș/ț; the cedilla forms ş/ţ come from old keyboards and models. */
export function checkDiacritics(locale: VoiceLocale, text: string): Issue[] {
  if (locale !== 'ro') return [];
  const found = [...new Set(text.match(/[\u015e\u015f\u0162\u0163]/g) ?? [])];
  return found.length ? [issue('cedilla_diacritics', 'error', found.join(' '))] : [];
}

function phraseRegex(phrase: string): RegExp | null {
  const f = fold(phrase);
  if (!f) return null;
  const body = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, 'u');
}

/** The owner's banned phrases and the language's AI clichés, compared without case and accents. */
export function checkPhrases(
  text: string,
  voice: Pick<BrandVoice, 'bannedPhrases' | 'aiCliches'>,
): Issue[] {
  const folded = fold(text);
  const out: Issue[] = [];
  for (const [list, code] of [
    [voice.bannedPhrases, 'banned_phrase'],
    [voice.aiCliches, 'ai_cliche'],
  ] as const) {
    for (const p of list) {
      const re = phraseRegex(p);
      if (re?.test(folded)) out.push(issue(code, 'error', p));
    }
  }
  return out;
}

// ---- price and percent claims -------------------------------------------------------------------------------

export type Currency = 'RON' | 'HUF';
/** The facts a text may state: whole-number prices and the discount percents the Omnibus rule allows. */
export type PriceFacts = {
  /** Allowed amounts: RON in bani, HUF in forint. */
  amounts: Record<Currency, number[]>;
  /** Allowed "-X%" claims (whole percent). */
  percents: number[];
};
export const emptyPriceFacts = (): PriceFacts => ({ amounts: { RON: [], HUF: [] }, percents: [] });

/**
 * Builds the claimable facts of one product: its current price, and a discount percent only when the current
 * price is lower than the lowest price of the 30 days before it (`omnibus.ts`), rounded down so the text never
 * overstates the saving.
 */
export function priceFactsFor(
  currency: Currency,
  history: readonly PricePoint[],
  now: Date,
  into: PriceFacts = emptyPriceFacts(),
): PriceFacts {
  const sorted = [...history]
    .filter((p) => p.effectiveFrom.getTime() <= now.getTime())
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
  const current = sorted.at(-1);
  if (!current) return into;
  into.amounts[currency].push(current.priceBani);
  const reference = lowestPriorPrice(history, now);
  if (reference !== null && reference > current.priceBani) {
    into.amounts[currency].push(reference);
    into.percents.push(Math.floor(((reference - current.priceBani) / reference) * 100));
  }
  return into;
}

const MONEY_RE =
  /(\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s?(lei|ron|ft|huf|forint\w*)(?![\p{L}])/giu;

/** "199,99 lei" -> 19999 bani; "12 990 Ft" -> 12990 forint. */
export function extractAmounts(text: string): { currency: Currency; value: number; raw: string }[] {
  const out: { currency: Currency; value: number; raw: string }[] = [];
  for (const m of text.matchAll(MONEY_RE)) {
    const whole = Number(m[1]!.replace(/[ .\u00a0\u202f]/g, ''));
    const unit = m[3]!.toLowerCase();
    if (unit === 'lei' || unit === 'ron') {
      const frac = m[2] ? Number(m[2].padEnd(2, '0')) : 0;
      out.push({ currency: 'RON', value: whole * 100 + frac, raw: m[0] });
    } else {
      out.push({ currency: 'HUF', value: whole, raw: m[0] });
    }
  }
  return out;
}

export function extractPercents(text: string): number[] {
  return [...text.matchAll(/(\d{1,3})(?:[.,]\d+)?\s?%/g)].map((m) => Number(m[1]));
}

/**
 * Every price and "-X%" in the text must be a fact from the database. A discount percent that the Omnibus
 * reference does not support is an error: it is the claim the consumer-protection rules are about.
 */
export function checkPriceClaims(text: string, facts: PriceFacts): Issue[] {
  const out: Issue[] = [];
  for (const p of new Set(extractPercents(text)))
    if (!facts.percents.includes(p)) out.push(issue('unverified_percent', 'error', `${p}%`));
  for (const a of extractAmounts(text))
    if (!facts.amounts[a.currency].includes(a.value))
      out.push(issue('unverified_price', 'error', a.raw.trim()));
  return out;
}

// ---- links --------------------------------------------------------------------------------------------------

export type LinkRules = {
  /** Host names of the shop, e.g. `zellia.ro`; `www.` is accepted for each. */
  ownHosts: string[];
  /** Mail and ads must carry UTM tags; page text does not need them. */
  requireUtm: boolean;
};

export function extractUrls(text: string): string[] {
  return [...text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) =>
    m[0].replace(/[.,;:!?]+$/, ''),
  );
}

export function checkLinks(text: string, rules: LinkRules): Issue[] {
  const own = new Set(rules.ownHosts.flatMap((h) => [h.toLowerCase(), `www.${h.toLowerCase()}`]));
  const out: Issue[] = [];
  for (const raw of extractUrls(text)) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      out.push(issue('external_link', 'error', raw));
      continue;
    }
    if (!own.has(url.hostname.toLowerCase())) {
      out.push(issue('external_link', 'error', raw));
      continue;
    }
    if (
      rules.requireUtm &&
      !(['utm_source', 'utm_medium', 'utm_campaign'] as const).every((k) => url.searchParams.get(k))
    )
      out.push(issue('missing_utm', 'error', raw));
  }
  return out;
}

// ---- personal data ------------------------------------------------------------------------------------------

/** E-mail addresses, phone numbers, personal ID numbers (CNP) and IBANs must never appear in generated copy. */
export function checkPersonalData(text: string): Issue[] {
  const t = text.replace(/https?:\/\/\S+/gi, ' ');
  const out: Issue[] = [];
  if (/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(t)) out.push(issue('personal_data', 'error', 'email'));
  let rest = t;
  if (/(?<!\d)[1-8]\d{12}(?!\d)/.test(t.replace(/[ -]/g, ''))) {
    out.push(issue('personal_data', 'error', 'id_number'));
    rest = rest.replace(/\d[\d -]{11,}\d/g, ' ');
  }
  if (/\b[A-Z]{2}\d{2}[A-Z]{4}[A-Z0-9]{10,24}\b/.test(t.replace(/ /g, ''))) {
    out.push(issue('personal_data', 'error', 'iban'));
    rest = rest.replace(/\b[A-Z]{2}\d{2}[A-Z0-9 ]{14,}\b/g, ' ');
  }
  for (const m of rest.matchAll(/\+?\d[\d\s().-]{7,}\d/g)) {
    const digits = m[0].replace(/\D/g, '');
    // A price like "1 299 999 Ft" is not a phone number: it is followed by a currency.
    const after = rest.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 6);
    if (digits.length >= 9 && digits.length <= 15 && !/^\s?(lei|ron|ft|huf)/i.test(after)) {
      out.push(issue('personal_data', 'error', 'phone'));
      break;
    }
  }
  return out;
}

// ---- invented product attributes ---------------------------------------------------------------------------

/**
 * Concepts a text may claim about a product: materials and colours, with their word forms in the three shop
 * languages. A claim is valid only if the product facts contain the same concept (in any language). Forms are
 * regex sources with an optional case ending; matching is Unicode-aware so "bőrönd" is not "bőr".
 */
export const ATTRIBUTE_CONCEPTS: Record<string, string[]> = {
  polyester: ['poliester', 'poliészter', 'polyester'],
  nylon: ['nylon', 'nailon', 'nejlon'],
  leather: ['piele(?: naturală| ecologică)?', 'bőr(?:ből|ös|re)?', 'leather'],
  cotton: ['bumbac', 'pamut(?:ból)?', 'cotton'],
  canvas: ['canvas', 'vászon(?:ból)?'],
  polycarbonate: ['policarbonat', 'polikarbonát', 'polycarbonate'],
  aluminium: ['aluminiu', 'alumínium', 'aluminium', 'aluminum'],
  black: ['negru', 'neagră', 'fekete', 'black'],
  white: ['alb', 'albă', 'fehér', 'white'],
  blue: ['albastru', 'albastră', 'kék', 'blue'],
  navy: ['bleumarin', 'sötétkék', 'navy'],
  red: ['roșu', 'roșie', 'piros', 'vörös', 'red'],
  green: ['verde', 'zöld', 'green'],
  grey: ['gri', 'szürke', 'grey', 'gray'],
  brown: ['maro', 'barna', 'brown'],
  beige: ['bej', 'bézs', 'beige'],
  pink: ['roz', 'rózsaszín', 'pink'],
  yellow: ['galben', 'galbenă', 'sárga', 'yellow'],
  orange: ['portocaliu', 'narancs(?:sárga)?', 'orange'],
  purple: ['mov', 'lila', 'violet', 'purple'],
};
const L = '\\p{L}';
const conceptRes = Object.entries(ATTRIBUTE_CONCEPTS).map(
  ([k, forms]) => [k, new RegExp(`(?<!${L})(?:${forms.join('|')})(?!${L})`, 'iu')] as const,
);

export const conceptsIn = (text: string): Set<string> =>
  new Set(conceptRes.filter(([, re]) => re.test(text)).map(([k]) => k));

/** The facts of a product that copy may state: everything the catalogue holds, as plain text. */
export type ProductFacts = { text: string };

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:cm|mm|kg|g|l|litri|litru|literes|liters|liter)`;
const toNum = (s: string) => Number(s.replace(',', '.'));

/** `[value, unit]` pairs and the numbers of "40 x 30 x 20 cm" dimension strings. */
export function extractMeasures(text: string): { value: number; unit: string; raw: string }[] {
  const out: { value: number; unit: string; raw: string }[] = [];
  const dim = new RegExp(`(${NUM}(?:\\s?[x×]\\s?${NUM})+)\\s?(cm|mm)(?!${L})`, 'giu');
  for (const m of text.matchAll(dim))
    for (const n of m[1]!.split(/[x×]/i))
      out.push({ value: toNum(n.trim()), unit: m[2]!.toLowerCase(), raw: m[0] });
  const single = new RegExp(`(?<![\\d.,])(${NUM})\\s?(${UNIT})(?!${L})`, 'giu');
  for (const m of text.replaceAll(dim, ' ').matchAll(single))
    out.push({ value: toNum(m[1]!), unit: normUnit(m[2]!), raw: m[0] });
  return out;
}
const normUnit = (u: string): string => {
  const x = u.toLowerCase();
  return /^l|^lit/.test(x) ? 'l' : x;
};

/**
 * Sizes, weights, volumes, materials and colours stated in the text must exist in the product facts. This is the
 * "the AI never invents a product attribute" rule: what the facts do not contain, the text must not claim.
 */
export function checkInventedAttributes(text: string, facts: ProductFacts): Issue[] {
  const out: Issue[] = [];
  const known = extractMeasures(facts.text).map((m) => `${m.value}${normUnit(m.unit)}`);
  for (const m of extractMeasures(text))
    if (!known.includes(`${m.value}${normUnit(m.unit)}`))
      out.push(issue('invented_attribute', 'error', m.raw.trim()));
  const have = conceptsIn(facts.text);
  for (const c of conceptsIn(text))
    if (!have.has(c)) out.push(issue('invented_attribute', 'error', c));
  return out;
}

// ---- all deterministic checks together ---------------------------------------------------------------------

export type CheckContext = {
  field: FieldKind;
  locale: VoiceLocale;
  voice: Pick<BrandVoice, 'bannedPhrases' | 'aiCliches'>;
  prices: PriceFacts;
  product: ProductFacts;
  links: LinkRules;
};

export function runDeterministicChecks(text: string, ctx: CheckContext): Issue[] {
  return [
    ...checkLength(ctx.field, text),
    ...checkDiacritics(ctx.locale, text),
    ...checkPhrases(text, ctx.voice),
    ...checkPriceClaims(text, ctx.prices),
    ...checkLinks(text, ctx.links),
    ...checkPersonalData(text),
    ...checkInventedAttributes(text, ctx.product),
  ];
}

// ---- the editor's scores ------------------------------------------------------------------------------------

export const SCORE_CRITERIA = ['naturalness', 'brandVoice', 'clarity', 'persuasiveness'] as const;
export type Scores = Record<(typeof SCORE_CRITERIA)[number], number>;
export const MIN_SCORE = 4;

export const lowScores = (s: Scores): (keyof Scores)[] =>
  SCORE_CRITERIA.filter((c) => s[c] < MIN_SCORE);

/** The reasons handed to the generating model for its one fix round. */
export function fixFeedback(
  issues: readonly Issue[],
  scores: Scores | null,
  editorNotes: readonly string[] = [],
): string[] {
  const out = issues
    .filter((i) => i.severity === 'error')
    .map((i) => (i.detail ? `${i.code}: ${i.detail}` : i.code));
  if (scores) for (const c of lowScores(scores)) out.push(`${c}: ${scores[c]}/5`);
  return [...out, ...editorNotes];
}
