import { splitPath } from './opportunities';

/**
 * Before/after measurement of applied recommendations (S8.3, SPEC-GROWTH ch. 3). A change is judged on the
 * clicks of its page, corrected for the season: a page that grew 20% while all comparable pages grew 20% did not
 * improve. Pure functions; the numbers come from Search Console rows the caller sums.
 */

export type Totals = {
  clicks: number;
  impressions: number;
  /** Average position × 100, weighted by impressions; 0 when there were no impressions. */
  position: number;
};
export const EMPTY_TOTALS: Totals = { clicks: 0, impressions: 0, position: 0 };

export const MEASURE = {
  /** Fewer impressions before the change than this and the numbers say nothing. */
  minImpressions: 100,
  /** The group average is only trusted with at least this many impressions in the "before" window. */
  minGroupImpressions: 200,
  /** A window shorter than this (days) is not measured yet. */
  minDays: 7,
  maxDays: 28,
  improvedPercent: 10,
  worsenedPercent: 15,
  /** A click change smaller than this is noise whatever the percentage says. */
  minClickDelta: 3,
  /** Position ×100: one place better counts as an improvement, three places worse as a deterioration. */
  positionGain: 100,
  positionLoss: 300,
} as const;

export type Outcome = 'improved' | 'neutral' | 'worsened';
export type MeasureReason = 'low_data' | 'no_page';

const DAY = 86_400_000;
const isoDay = (d: Date): string => d.toISOString().slice(0, 10);
const dayMs = (iso: string): number => new Date(`${iso}T00:00:00Z`).getTime();
const addDays = (iso: string, n: number): string => isoDay(new Date(dayMs(iso) + n * DAY));

export type DayRange = { from: string; to: string };
export type Windows = { days: number; before: DayRange; after: DayRange };

/**
 * Equal-length windows around the day of the change (which belongs to neither): the days after it up to 28 (and
 * up to yesterday), and the same number of days before it. Null while fewer than seven whole days have passed.
 */
export function measurementWindows(appliedAt: Date, now: Date): Windows | null {
  const applied = isoDay(appliedAt);
  const yesterday = addDays(isoDay(now), -1);
  const cap = addDays(applied, MEASURE.maxDays);
  const last = yesterday < cap ? yesterday : cap;
  const days = Math.round((dayMs(last) - dayMs(applied)) / DAY);
  if (days < MEASURE.minDays) return null;
  return {
    days,
    before: { from: addDays(applied, -days), to: addDays(applied, -1) },
    after: { from: addDays(applied, 1), to: last },
  };
}

/** Click-through rate × 10000 (integer), 0 without impressions. */
export const ctrOf = (t: Totals): number =>
  t.impressions > 0 ? Math.round((t.clicks / t.impressions) * 10_000) : 0;

/** Sums rows; the position is averaged with the impressions as weights. */
export function sumTotals(
  rows: readonly { clicks: number; impressions: number; position: number }[],
): Totals {
  let clicks = 0;
  let impressions = 0;
  let weighted = 0;
  for (const r of rows) {
    clicks += r.clicks;
    impressions += r.impressions;
    weighted += r.position * r.impressions;
  }
  return {
    clicks,
    impressions,
    position: impressions > 0 ? Math.round(weighted / impressions) : 0,
  };
}

/**
 * The group a page is compared with: same language and same kind (products against products, everything else
 * against everything else).
 */
export function pageGroupOf(path: string): string {
  const { lang, rest } = splitPath(path);
  return `${lang}:${rest[0] === 'p' ? 'product' : 'other'}`;
}

/** Percent change of `after` against `before`, rounded; null when there is no base. */
const percentChange = (before: number, after: number): number | null =>
  before > 0 ? Math.round(((after - before) / before) * 100) : null;

export type Judgement = {
  result: Outcome;
  reason?: MeasureReason;
  days: number;
  before: Totals;
  after: Totals;
  /** The comparable pages, summed (without the measured page), or null when they were not used. */
  group: { before: Totals; after: Totals } | null;
  /** The clicks the page would have had if it had moved like the group. */
  expectedClicks: number;
  rawClicksChangePercent: number | null;
  /** The season-corrected click change; equals the raw one when there is no group to correct with. */
  clicksChangePercent: number | null;
  /** Position × 100, positive = better (the page moved up). */
  positionChange: number;
  ctrBefore: number;
  ctrAfter: number;
  /** Worsened changes are offered for an undo. */
  revertSuggested: boolean;
};

/**
 * Improved, neutral or worsened. Clicks decide, after the correction for the season; a position that moved up
 * by a whole place also counts as an improvement as long as the clicks did not fall. Too little data is neutral
 * and says so.
 */
export function judge(input: {
  days: number;
  before: Totals;
  after: Totals;
  groupBefore?: Totals | null;
  groupAfter?: Totals | null;
}): Judgement {
  const { days, before, after } = input;
  const useGroup =
    !!input.groupBefore &&
    !!input.groupAfter &&
    input.groupBefore.impressions >= MEASURE.minGroupImpressions &&
    input.groupBefore.clicks > 0;
  // The group's click movement is the season: it scales what the page "should" have got.
  const factor = useGroup ? input.groupAfter!.clicks / input.groupBefore!.clicks : 1;
  const expectedClicks = Math.round(before.clicks * factor * 100) / 100;
  const delta = after.clicks - expectedClicks;
  const pct = expectedClicks > 0 ? Math.round((delta / expectedClicks) * 100) : null;
  const positionChange =
    before.position > 0 && after.position > 0 ? before.position - after.position : 0;

  const base = {
    days,
    before,
    after,
    group: useGroup ? { before: input.groupBefore!, after: input.groupAfter! } : null,
    expectedClicks,
    rawClicksChangePercent: percentChange(before.clicks, after.clicks),
    clicksChangePercent: pct,
    positionChange,
    ctrBefore: ctrOf(before),
    ctrAfter: ctrOf(after),
  };

  if (before.impressions < MEASURE.minImpressions || after.impressions === 0)
    return { ...base, result: 'neutral', reason: 'low_data', revertSuggested: false };

  const moved = Math.abs(delta) >= MEASURE.minClickDelta;
  // A page that had no clicks has no percentage: any real gain counts.
  const clicksUp = moved && delta > 0 && (pct === null || pct >= MEASURE.improvedPercent);
  const clicksDown = moved && delta < 0 && pct !== null && pct <= -MEASURE.worsenedPercent;
  const placeUp = positionChange >= MEASURE.positionGain && !clicksDown;
  const placeDown = positionChange <= -MEASURE.positionLoss && delta <= 0;

  const result: Outcome =
    clicksDown || placeDown ? 'worsened' : clicksUp || placeUp ? 'improved' : 'neutral';
  return { ...base, result, revertSuggested: result === 'worsened' };
}

// ---- learnings ----------------------------------------------------------------------------------------------

/** The facts a lesson is written from: aggregated numbers and the kind of change, never a name or an address. */
export type LearningFacts = {
  type: string;
  result: Outcome;
  days: number;
  clicksChangePercent: number | null;
  positionChange: number;
  ctrBefore: number;
  ctrAfter: number;
  locale: string;
  pageKind: 'product' | 'category' | 'other';
};

export function learningFacts(
  j: Judgement,
  extra: Pick<LearningFacts, 'type' | 'locale' | 'pageKind'>,
): LearningFacts {
  return {
    ...extra,
    result: j.result,
    days: j.days,
    clicksChangePercent: j.clicksChangePercent,
    positionChange: j.positionChange,
    ctrBefore: j.ctrBefore,
    ctrAfter: j.ctrAfter,
  };
}

/** Only clear results teach something: a neutral result or one with too little data is left out. */
export const worthALesson = (j: Judgement): boolean =>
  j.result !== 'neutral' && j.reason === undefined;

/** Keeps the newest `max` notes active; returns the ids to retire. Input in any order. */
export function notesToRetire(
  active: readonly { id: string; createdAt: Date }[],
  max: number,
): string[] {
  const sorted = [...active].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return sorted.slice(max).map((n) => n.id);
}
