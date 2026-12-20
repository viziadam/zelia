import { describe, expect, it } from 'vitest';
import {
  GSC_BACKFILL_DAYS,
  addDays,
  localeFromPath,
  normalizeRows,
  pathFromUrl,
  plannedDays,
} from './gsc';

describe('localeFromPath / pathFromUrl', () => {
  it('derives the language from the path prefix', () => {
    expect(localeFromPath('/')).toBe('ro');
    expect(localeFromPath('/genti/genti-de-umar')).toBe('ro');
    expect(localeFromPath('/hu')).toBe('hu');
    expect(localeFromPath('/hu/taskak')).toBe('hu');
    expect(localeFromPath('/en/cart')).toBe('en');
    expect(localeFromPath('/enigma')).toBe('ro');
  });
  it('keeps only the path of a URL', () => {
    expect(pathFromUrl('https://zellia.ro/hu/taskak?x=1#y')).toBe('/hu/taskak');
    expect(pathFromUrl('https://zellia.ro')).toBe('/');
    expect(pathFromUrl('not a url')).toBeNull();
    expect(pathFromUrl('https://zellia.ro/' + 'a'.repeat(600))).toBeNull();
  });
});

describe('normalizeRows', () => {
  const row = (keys: unknown, extra = {}) => ({
    keys,
    clicks: 3,
    impressions: 120,
    ctr: 0.025,
    position: 7.456,
    ...extra,
  });
  it('stores CTR ×10000 and position ×100 as integers and derives the locale', () => {
    const [r] = normalizeRows([row(['https://zellia.ro/hu/taskak', 'női táska', 'hun', 'MOBILE'])]);
    expect(r).toEqual({
      page: '/hu/taskak',
      query: 'női táska',
      country: 'HUN',
      device: 'mobile',
      locale: 'hu',
      clicks: 3,
      impressions: 120,
      ctr: 250,
      position: 746,
    });
  });
  it('skips malformed rows instead of guessing', () => {
    const good = row(['https://zellia.ro/', 'q', 'rou', 'DESKTOP']);
    const out = normalizeRows([
      good,
      row(['https://zellia.ro/', 'q', 'rou']),
      row(['bad url', 'q', 'rou', 'DESKTOP']),
      row(['https://zellia.ro/', '', 'rou', 'DESKTOP']),
      row(['https://zellia.ro/', 'q', 'rou', 'TV']),
      row(['https://zellia.ro/', 'q', 'rou', 'DESKTOP'], { clicks: -1 }),
      row(['https://zellia.ro/', 'q', 'rou', 'DESKTOP'], { position: 'x' }),
      { keys: 'nope' },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.page).toBe('/');
  });
});

describe('plannedDays', () => {
  const now = new Date('2026-12-20T03:00:00Z');
  it('starts with the whole 16-month window, oldest first, capped per run', () => {
    const days = plannedDays({ now, cursor: null, maxDays: 40 });
    expect(days).toHaveLength(40);
    expect(days[0]).toBe(addDays('2026-12-19', -(GSC_BACKFILL_DAYS - 1)));
    expect(days[1]).toBe(addDays(days[0]!, 1));
  });
  it('the last window day is yesterday when nothing is capped', () => {
    const days = plannedDays({ now, cursor: null, maxDays: 10_000 });
    expect(days).toHaveLength(GSC_BACKFILL_DAYS);
    expect(days.at(-1)).toBe('2026-12-19');
  });
  it('continues from the cursor and fetches the last 3 completed days again', () => {
    expect(plannedDays({ now, cursor: '2026-12-10', maxDays: 5 })).toEqual([
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);
  });
  it('when caught up it re-fetches the last three days', () => {
    expect(plannedDays({ now, cursor: '2026-12-19' })).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ]);
  });
  it('never goes before the backfill window', () => {
    const days = plannedDays({ now, cursor: '2020-01-01', maxDays: 2 });
    expect(days[0]).toBe(addDays('2026-12-19', -(GSC_BACKFILL_DAYS - 1)));
  });
  it('plans nothing when the cursor is already at the newest day and the overlap is 1', () => {
    expect(plannedDays({ now, cursor: '2026-12-19', overlapDays: 1 })).toEqual(['2026-12-19']);
    expect(plannedDays({ now, cursor: '2026-12-20', overlapDays: 1 })).toEqual([]);
  });
});
