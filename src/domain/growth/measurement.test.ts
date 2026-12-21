import { describe, expect, it } from 'vitest';
import {
  MEASURE,
  ctrOf,
  judge,
  learningFacts,
  measurementWindows,
  notesToRetire,
  pageGroupOf,
  sumTotals,
  worthALesson,
  type Totals,
} from './measurement';

const t = (clicks: number, impressions: number, position = 800): Totals => ({
  clicks,
  impressions,
  position,
});
const D = (s: string) => new Date(`${s}T10:00:00Z`);

describe('measurementWindows', () => {
  it('measures 28 days after the change, with an equal window before it', () => {
    const w = measurementWindows(D('2026-11-01'), D('2026-12-01'))!;
    expect(w.days).toBe(28);
    expect(w.after).toEqual({ from: '2026-11-02', to: '2026-11-29' });
    expect(w.before).toEqual({ from: '2026-10-04', to: '2026-10-31' });
  });
  it('uses what has passed (up to yesterday) when asked early, and waits for a week', () => {
    const w = measurementWindows(D('2026-11-01'), D('2026-11-15'))!;
    expect(w.days).toBe(13);
    expect(w.after.to).toBe('2026-11-14');
    expect(w.before.from).toBe('2026-10-19');
    expect(measurementWindows(D('2026-11-01'), D('2026-11-07'))).toBeNull();
  });
});

describe('sums and rates', () => {
  it('weights the position by impressions', () => {
    expect(
      sumTotals([
        { clicks: 1, impressions: 100, position: 400 },
        { clicks: 2, impressions: 300, position: 800 },
      ]),
    ).toEqual({ clicks: 3, impressions: 400, position: 700 });
    expect(sumTotals([])).toEqual({ clicks: 0, impressions: 0, position: 0 });
  });
  it('gives the click-through rate x 10000', () => {
    expect(ctrOf(t(5, 200))).toBe(250);
    expect(ctrOf(t(0, 0))).toBe(0);
  });
  it('groups products and everything else per language', () => {
    expect(pageGroupOf('/p/a')).toBe('ro:product');
    expect(pageGroupOf('/hu/p/a')).toBe('hu:product');
    expect(pageGroupOf('/rucsacuri')).toBe('ro:other');
    expect(pageGroupOf('/en/backpacks')).toBe('en:other');
  });
});

describe('judge', () => {
  it('calls a clear rise improved', () => {
    const j = judge({ days: 28, before: t(20, 1000), after: t(30, 1100, 700) });
    expect(j.result).toBe('improved');
    expect(j.clicksChangePercent).toBe(50);
    expect(j.positionChange).toBe(100);
    expect(j.revertSuggested).toBe(false);
  });

  it('corrects for the season: a rise that the whole group shared is neutral', () => {
    // The page grew 50%, but comparable pages grew 50% too.
    const j = judge({
      days: 28,
      before: t(20, 1000),
      after: t(30, 1000),
      groupBefore: t(400, 9000),
      groupAfter: t(600, 9000),
    });
    expect(j.rawClicksChangePercent).toBe(50);
    expect(j.clicksChangePercent).toBe(0);
    expect(j.result).toBe('neutral');
    expect(j.group).not.toBeNull();
  });

  it('calls a fall that is worse than the group worsened and suggests the undo', () => {
    // The group is flat; the page lost 40%.
    const j = judge({
      days: 28,
      before: t(50, 2000),
      after: t(30, 2000),
      groupBefore: t(500, 9000),
      groupAfter: t(500, 9000),
    });
    expect(j.result).toBe('worsened');
    expect(j.clicksChangePercent).toBe(-40);
    expect(j.revertSuggested).toBe(true);
  });

  it('is not fooled by a seasonal fall: the group fell as much', () => {
    const j = judge({
      days: 28,
      before: t(50, 2000),
      after: t(30, 2000),
      groupBefore: t(1000, 20000),
      groupAfter: t(600, 20000),
    });
    expect(j.result).toBe('neutral');
  });

  it('ignores the group when it is too small to be an average', () => {
    const j = judge({
      days: 28,
      before: t(20, 1000),
      after: t(30, 1000),
      groupBefore: t(5, MEASURE.minGroupImpressions - 1),
      groupAfter: t(50, 5000),
    });
    expect(j.group).toBeNull();
    expect(j.result).toBe('improved');
  });

  it('treats too little data as neutral and says why', () => {
    const j = judge({ days: 28, before: t(1, 40), after: t(9, 100) });
    expect(j).toMatchObject({ result: 'neutral', reason: 'low_data', revertSuggested: false });
    expect(judge({ days: 28, before: t(10, 500), after: t(0, 0) }).reason).toBe('low_data');
  });

  it('does not react to a change of a couple of clicks', () => {
    expect(judge({ days: 28, before: t(2, 500), after: t(4, 500) }).result).toBe('neutral');
    expect(judge({ days: 28, before: t(4, 500), after: t(2, 500) }).result).toBe('neutral');
  });

  it('counts gaining clicks from none as an improvement', () => {
    const j = judge({ days: 28, before: t(0, 800, 900), after: t(6, 800, 900) });
    expect(j.result).toBe('improved');
    expect(j.clicksChangePercent).toBeNull();
  });

  it('counts a whole place gained as an improvement when clicks held', () => {
    const j = judge({ days: 28, before: t(30, 1000, 1000), after: t(31, 1000, 850) });
    expect(j.result).toBe('improved');
  });

  it('counts three places lost without any gain in clicks as worsened', () => {
    const j = judge({ days: 28, before: t(30, 1000, 700), after: t(30, 1000, 1100) });
    expect(j.result).toBe('worsened');
  });
});

describe('learnings', () => {
  const j = judge({ days: 28, before: t(20, 1000), after: t(30, 1100, 700) });
  it('keeps only aggregated facts', () => {
    const f = learningFacts(j, { type: 'meta_rewrite', locale: 'ro', pageKind: 'product' });
    expect(Object.keys(f).sort()).toEqual(
      [
        'clicksChangePercent',
        'ctrAfter',
        'ctrBefore',
        'days',
        'locale',
        'pageKind',
        'positionChange',
        'result',
        'type',
      ].sort(),
    );
  });
  it('teaches from clear results only', () => {
    expect(worthALesson(j)).toBe(true);
    expect(worthALesson(judge({ days: 28, before: t(20, 1000), after: t(21, 1000) }))).toBe(false);
    expect(worthALesson(judge({ days: 28, before: t(1, 40), after: t(9, 100) }))).toBe(false);
  });
  it('retires the oldest notes beyond the limit', () => {
    const at = (n: number) => new Date(2026, 0, n);
    const notes = [
      { id: 'a', createdAt: at(1) },
      { id: 'c', createdAt: at(3) },
      { id: 'b', createdAt: at(2) },
    ];
    expect(notesToRetire(notes, 2)).toEqual(['a']);
    expect(notesToRetire(notes, 3)).toEqual([]);
  });
});
