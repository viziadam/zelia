import { describe, expect, it } from 'vitest';
import {
  coversDay,
  eventsInRange,
  eventsOfYear,
  monthGrid,
  nthWeekday,
  orthodoxEaster,
  shiftMonth,
  validateOwnEvent,
  weekDays,
  westernEaster,
} from './calendar';

describe('Easter', () => {
  it('computes the Orthodox Easter for many years (Gregorian dates)', () => {
    const known: Record<number, string> = {
      2018: '2018-04-08',
      2019: '2019-04-28',
      2020: '2020-04-19',
      2021: '2021-05-02',
      2022: '2022-04-24',
      2023: '2023-04-16',
      2024: '2024-05-05',
      2025: '2025-04-20',
      2026: '2026-04-12',
      2027: '2027-05-02',
      2028: '2028-04-16',
      2029: '2029-04-08',
      2030: '2030-04-28',
      2031: '2031-04-13',
      2032: '2032-05-02',
    };
    for (const [y, d] of Object.entries(known)) expect(orthodoxEaster(Number(y))).toBe(d);
  });
  it('computes the Western Easter (Hungary)', () => {
    const known: Record<number, string> = {
      2024: '2024-03-31',
      2025: '2025-04-20',
      2026: '2026-04-05',
      2027: '2027-03-28',
      2028: '2028-04-16',
      2029: '2029-04-01',
      2030: '2030-04-21',
    };
    for (const [y, d] of Object.entries(known)) expect(westernEaster(Number(y))).toBe(d);
  });
  it('never puts the Orthodox Easter before the Western one', () => {
    for (let y = 2000; y <= 2060; y++) expect(orthodoxEaster(y) >= westernEaster(y)).toBe(true);
  });
});

describe('dates of a year', () => {
  it('finds the n-th weekday', () => {
    expect(nthWeekday(2025, 11, 5, 4)).toBe('2025-11-28'); // fourth Friday
    expect(nthWeekday(2026, 11, 5, 4)).toBe('2026-11-27');
    expect(nthWeekday(2026, 5, 0, 1)).toBe('2026-05-03'); // first Sunday
  });

  it('lists the Romanian occasions of the spec, with the Easter-bound ones moving', () => {
    const e2026 = Object.fromEntries(
      eventsOfYear(2026, { hungarian: false }).map((e) => [e.key, e]),
    );
    expect(e2026.dragobete!.date).toBe('2026-02-24');
    expect(e2026.martisor!.date).toBe('2026-03-01');
    expect(e2026.womens_day!.date).toBe('2026-03-08');
    expect(e2026.easter!.date).toBe('2026-04-12');
    expect(e2026.palm_sunday!.date).toBe('2026-04-05');
    expect(e2026.good_friday!.date).toBe('2026-04-10');
    expect(e2026.easter_monday!.date).toBe('2026-04-13');
    expect(e2026.pentecost!.date).toBe('2026-05-31');
    expect(e2026.childrens_day!.date).toBe('2026-06-01');
    expect(e2026.black_friday!.date).toBe('2026-11-27');
    expect(e2026.cyber_monday!.date).toBe('2026-11-30');
    expect(e2026.st_andrew!.date).toBe('2026-11-30');
    expect(e2026.national_day!.date).toBe('2026-12-01');
    expect(e2026.christmas).toMatchObject({ date: '2026-12-24', endDate: '2026-12-26' });
    expect(e2026.summer_season).toMatchObject({
      kind: 'season',
      date: '2026-06-15',
      endDate: '2026-08-31',
    });
    expect(e2026.back_to_school!.kind).toBe('season');
    expect(Object.keys(e2026).some((k) => k.startsWith('hu_'))).toBe(false);
  });

  it('adds the Hungarian occasions only when switched on', () => {
    const hu = eventsOfYear(2026, { hungarian: true }).filter((e) => e.audience === 'hu');
    expect(hu.map((e) => e.key)).toEqual([
      'hu_march15',
      'hu_easter',
      'hu_mothers_day',
      'hu_aug20',
      'hu_oct23',
      'hu_mikulas',
    ]);
    expect(hu.find((e) => e.key === 'hu_easter')!.date).toBe('2026-04-05');
    expect(hu.find((e) => e.key === 'hu_mothers_day')!.date).toBe('2026-05-03');
  });

  it('names every occasion in all three languages', () => {
    for (const e of eventsOfYear(2026, { hungarian: true }))
      for (const l of ['ro', 'hu', 'en'] as const) expect(e.names[l].length).toBeGreaterThan(2);
  });
});

describe('eventsInRange', () => {
  const own = [
    {
      id: 'o1',
      date: '2026-04-12',
      endDate: null,
      kind: 'own',
      key: 'own',
      names: { ro: 'X', hu: 'X', en: 'X' },
      notes: 'n',
    },
    {
      id: 'o2',
      date: '2026-04-20',
      endDate: '2026-04-25',
      kind: 'own',
      key: 'own',
      names: { ro: 'Y', hu: 'Y', en: 'Y' },
      notes: '',
    },
  ];

  it('returns what overlaps the range, across a year end', () => {
    const r = eventsInRange('2026-12-20', '2027-01-05', { hungarian: false });
    expect(r.map((e) => e.key)).toEqual(['christmas', 'new_year']);
  });
  it('keeps a season that began before the range', () => {
    const r = eventsInRange('2026-07-10', '2026-07-12', { hungarian: false });
    expect(r.map((e) => e.key)).toEqual(['summer_season']);
  });
  it('merges own events, which sort after the computed ones of the same day', () => {
    const r = eventsInRange('2026-04-01', '2026-04-30', { hungarian: false, own });
    expect(r.filter((e) => e.date === '2026-04-12').map((e) => e.id)).toEqual([
      'easter:2026',
      'o1',
    ]);
    expect(r.find((e) => e.id === 'o2')).toMatchObject({ endDate: '2026-04-25', kind: 'own' });
  });
  it('knows which days an event covers', () => {
    expect(coversDay({ date: '2026-12-24', endDate: '2026-12-26' }, '2026-12-25')).toBe(true);
    expect(coversDay({ date: '2026-12-24', endDate: '2026-12-26' }, '2026-12-27')).toBe(false);
  });
});

describe('grids', () => {
  it('builds Monday-first weeks around a month', () => {
    const g = monthGrid('2026-12');
    expect(g[0]![0]!.day).toBe('2026-11-30');
    expect(g[0]![0]!.inMonth).toBe(false);
    expect(g[0]![1]!.day).toBe('2026-12-01');
    expect(g.at(-1)!.at(-1)!.day).toBe('2027-01-03');
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g.flat().filter((d) => d.inMonth)).toHaveLength(31);
  });
  it('does not add an empty last week', () => {
    // February 2027 starts on a Monday and has 28 days: exactly four weeks.
    expect(monthGrid('2027-02')).toHaveLength(4);
  });
  it('gives the week of a day and shifts months', () => {
    expect(weekDays('2026-12-23')).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});

describe('validateOwnEvent', () => {
  const ok = { date: '2026-05-10', endDate: '', name: ' Sale launch ', notes: '' };
  it('accepts a good event and trims it', () => {
    expect(validateOwnEvent(ok).data).toEqual({
      date: '2026-05-10',
      endDate: null,
      name: 'Sale launch',
      notes: '',
    });
    expect(validateOwnEvent({ ...ok, endDate: '2026-05-12' }).data!.endDate).toBe('2026-05-12');
  });
  it('refuses bad dates, an end before the start and a missing or long name', () => {
    expect(validateOwnEvent({ ...ok, date: '2026-02-30' }).errors.date).toBe('invalid');
    expect(validateOwnEvent({ ...ok, date: 'x' }).errors.date).toBe('invalid');
    expect(validateOwnEvent({ ...ok, endDate: '2026-05-09' }).errors.endDate).toBe('end_before_start');
    expect(validateOwnEvent({ ...ok, endDate: 'no' }).errors.endDate).toBe('invalid');
    expect(validateOwnEvent({ ...ok, name: ' ' }).errors.name).toBe('required');
    expect(validateOwnEvent({ ...ok, name: 'x'.repeat(121) }).errors.name).toBe('too_long');
  });
});
