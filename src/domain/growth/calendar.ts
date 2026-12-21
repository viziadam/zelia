/**
 * The marketing calendar (S9.1): Romanian (and, switchable, Hungarian) holidays and shopping occasions worked
 * out per year, plus the shop's own events. Dates are `YYYY-MM-DD` strings; no time zones are involved. Pure.
 */

export type EventKind = 'holiday' | 'shopping' | 'season' | 'own';
export type Names = { ro: string; hu: string; en: string };
export type CalendarItem = {
  /** Stable key: `<rule>:<year>` for computed events, the row id for own ones. */
  id: string;
  key: string;
  kind: EventKind;
  date: string;
  /** Last day of a multi-day event (seasons); equals `date` for one-day events. */
  endDate: string;
  names: Names;
  audience: 'ro' | 'hu';
  notes?: string;
};

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number): string => `${y}-${pad(m)}-${pad(d)}`;
const toMs = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
export const addDays = (iso: string, n: number): string =>
  new Date(toMs(iso) + n * DAY).toISOString().slice(0, 10);
const dayOfWeek = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday

/** Western (Gregorian) Easter Sunday: the anonymous Gregorian algorithm (Meeus/Jones/Butcher). */
export function westernEaster(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

/**
 * Orthodox Easter Sunday in the Gregorian calendar: Meeus' Julian algorithm, then the Julian→Gregorian offset of
 * the year's century (13 days from 1900 to 2099).
 */
export function orthodoxEaster(year: number): string {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  const offset = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  return addDays(ymd(year, month, day), offset);
}

/** The n-th (1-based) given weekday (0 = Sunday) of a month. */
export function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = ymd(year, month, 1);
  const shift = (weekday - dayOfWeek(first) + 7) % 7;
  return addDays(first, shift + (n - 1) * 7);
}

type Rule = {
  key: string;
  kind: Exclude<EventKind, 'own'>;
  audience: 'ro' | 'hu';
  names: Names;
  /** The date (and last date) in a year. */
  on: (year: number) => string | [string, string];
};

const fixed = (m: number, d: number) => (y: number) => ymd(y, m, d);

export const RULES: readonly Rule[] = [
  {
    key: 'new_year',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Anul Nou', hu: 'Újév', en: "New Year's Day" },
    on: fixed(1, 1),
  },
  {
    key: 'dragobete',
    kind: 'shopping',
    audience: 'ro',
    names: {
      ro: 'Dragobete',
      hu: 'Dragobete (román szerelmesek napja)',
      en: 'Dragobete (Romanian love day)',
    },
    on: fixed(2, 24),
  },
  {
    key: 'martisor',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Mărțișor', hu: 'Mărțișor (tavaszköszöntő)', en: 'Mărțișor (spring welcome)' },
    on: fixed(3, 1),
  },
  {
    key: 'womens_day',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Ziua Femeii', hu: 'Nőnap', en: "Women's Day" },
    on: fixed(3, 8),
  },
  {
    key: 'palm_sunday',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Floriile', hu: 'Virágvasárnap (ortodox)', en: 'Palm Sunday (Orthodox)' },
    on: (y) => addDays(orthodoxEaster(y), -7),
  },
  {
    key: 'good_friday',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Vinerea Mare', hu: 'Nagypéntek (ortodox)', en: 'Good Friday (Orthodox)' },
    on: (y) => addDays(orthodoxEaster(y), -2),
  },
  {
    key: 'easter',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Paștele ortodox', hu: 'Ortodox húsvét', en: 'Orthodox Easter' },
    on: (y) => orthodoxEaster(y),
  },
  {
    key: 'easter_monday',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'A doua zi de Paște', hu: 'Ortodox húsvéthétfő', en: 'Orthodox Easter Monday' },
    on: (y) => addDays(orthodoxEaster(y), 1),
  },
  {
    key: 'labour_day',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: '1 Mai', hu: 'Május 1.', en: 'Labour Day' },
    on: fixed(5, 1),
  },
  {
    key: 'childrens_day',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Ziua Copilului', hu: 'Gyereknap', en: "Children's Day" },
    on: fixed(6, 1),
  },
  {
    key: 'pentecost',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Rusaliile', hu: 'Ortodox pünkösd', en: 'Orthodox Pentecost' },
    on: (y) => addDays(orthodoxEaster(y), 49),
  },
  {
    key: 'summer_season',
    kind: 'season',
    audience: 'ro',
    names: { ro: 'Sezonul concediilor', hu: 'Nyári szabadság-szezon', en: 'Summer holiday season' },
    on: (y) => [ymd(y, 6, 15), ymd(y, 8, 31)],
  },
  {
    key: 'assumption',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Adormirea Maicii Domnului', hu: 'Nagyboldogasszony', en: 'Assumption' },
    on: fixed(8, 15),
  },
  {
    key: 'back_to_school',
    kind: 'season',
    audience: 'ro',
    names: { ro: 'Începutul școlii', hu: 'Iskolakezdés', en: 'Back to school' },
    on: (y) => [ymd(y, 8, 25), ymd(y, 9, 15)],
  },
  {
    key: 'black_friday',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Black Friday', hu: 'Black Friday', en: 'Black Friday' },
    on: (y) => nthWeekday(y, 11, 5, 4),
  },
  {
    key: 'cyber_monday',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Cyber Monday', hu: 'Cyber Monday', en: 'Cyber Monday' },
    on: (y) => addDays(nthWeekday(y, 11, 5, 4), 3),
  },
  {
    key: 'st_andrew',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Sfântul Andrei', hu: 'Szent András', en: "St Andrew's Day" },
    on: fixed(11, 30),
  },
  {
    key: 'national_day',
    kind: 'holiday',
    audience: 'ro',
    names: { ro: 'Ziua Națională', hu: 'Román nemzeti ünnep', en: 'Romanian National Day' },
    on: fixed(12, 1),
  },
  {
    key: 'christmas',
    kind: 'shopping',
    audience: 'ro',
    names: { ro: 'Crăciun', hu: 'Karácsony', en: 'Christmas' },
    on: (y) => [ymd(y, 12, 24), ymd(y, 12, 26)],
  },
  // Hungarian audience (switchable): Hungary keeps the Western date of Easter.
  {
    key: 'hu_march15',
    kind: 'holiday',
    audience: 'hu',
    names: {
      ro: 'Ziua națională maghiară (15 martie)',
      hu: 'Március 15.',
      en: 'Hungarian national day (15 March)',
    },
    on: fixed(3, 15),
  },
  {
    key: 'hu_easter',
    kind: 'shopping',
    audience: 'hu',
    names: { ro: 'Paștele catolic', hu: 'Húsvét', en: 'Western Easter' },
    on: (y) => westernEaster(y),
  },
  {
    key: 'hu_mothers_day',
    kind: 'shopping',
    audience: 'hu',
    names: { ro: 'Ziua Mamei (Ungaria)', hu: 'Anyák napja', en: "Mother's Day (Hungary)" },
    on: (y) => nthWeekday(y, 5, 0, 1),
  },
  {
    key: 'hu_aug20',
    kind: 'holiday',
    audience: 'hu',
    names: {
      ro: 'Sfântul Ștefan (20 august)',
      hu: 'Augusztus 20.',
      en: "St Stephen's Day (20 August)",
    },
    on: fixed(8, 20),
  },
  {
    key: 'hu_oct23',
    kind: 'holiday',
    audience: 'hu',
    names: { ro: '23 octombrie (Ungaria)', hu: 'Október 23.', en: '23 October (Hungary)' },
    on: fixed(10, 23),
  },
  {
    key: 'hu_mikulas',
    kind: 'shopping',
    audience: 'hu',
    names: { ro: 'Moș Nicolae (Mikulás)', hu: 'Mikulás', en: 'St Nicholas Day' },
    on: fixed(12, 6),
  },
];

export function eventsOfYear(year: number, opts: { hungarian: boolean }): CalendarItem[] {
  return RULES.filter((r) => opts.hungarian || r.audience === 'ro').map((r) => {
    const on = r.on(year);
    const [date, endDate] = typeof on === 'string' ? [on, on] : on;
    return {
      id: `${r.key}:${year}`,
      key: r.key,
      kind: r.kind,
      date,
      endDate,
      names: r.names,
      audience: r.audience,
    };
  });
}

export type OwnEvent = {
  id: string;
  date: string;
  endDate: string | null;
  kind: string;
  key: string;
  names: Names;
  notes: string;
};

/** Every event overlapping `[from, to]`, computed ones first within a day. */
export function eventsInRange(
  from: string,
  to: string,
  opts: { hungarian: boolean; own?: readonly OwnEvent[] },
): CalendarItem[] {
  const years: number[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) years.push(y);
  const computed = years.flatMap((y) => eventsOfYear(y, opts));
  const own: CalendarItem[] = (opts.own ?? []).map((e) => ({
    id: e.id,
    key: e.key,
    kind: 'own',
    date: e.date,
    endDate: e.endDate && e.endDate >= e.date ? e.endDate : e.date,
    names: e.names,
    audience: 'ro',
    notes: e.notes,
  }));
  return [...computed, ...own]
    .filter((e) => e.date <= to && e.endDate >= from)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.kind === 'own' ? 1 : 0) - (b.kind === 'own' ? 1 : 0) ||
        a.key.localeCompare(b.key),
    );
}

/** Whether an event covers a day. */
export const coversDay = (e: Pick<CalendarItem, 'date' | 'endDate'>, day: string): boolean =>
  e.date <= day && day <= e.endDate;

// ---- grids ---------------------------------------------------------------------------------------------------

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The weeks (Monday first) that cover a month; days outside the month are marked. */
export function monthGrid(month: string): { day: string; inMonth: boolean }[][] {
  const first = `${month}-01`;
  const start = addDays(first, -((dayOfWeek(first) + 6) % 7));
  const weeks: { day: string; inMonth: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const week = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, w * 7 + i);
      return { day, inMonth: day.startsWith(month) };
    });
    if (w >= 4 && !week.some((d) => d.inMonth)) break;
    weeks.push(week);
  }
  return weeks;
}

/** The seven days (Monday first) of the week a day belongs to. */
export function weekDays(day: string): string[] {
  const start = addDays(day, -((dayOfWeek(day) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export const shiftMonth = (month: string, by: number): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + by;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
};

// ---- own events ----------------------------------------------------------------------------------------------

export type OwnEventForm = { date: string; endDate: string; name: string; notes: string };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) =>
  DATE_RE.test(s) && !Number.isNaN(toMs(s)) && new Date(toMs(s)).toISOString().startsWith(s);

export function validateOwnEvent(raw: OwnEventForm): {
  errors: Record<string, string>;
  data: { date: string; endDate: string | null; name: string; notes: string } | null;
} {
  const errors: Record<string, string> = {};
  const name = raw.name.trim();
  const notes = raw.notes.trim();
  if (!validDate(raw.date)) errors.date = 'invalid';
  if (raw.endDate.trim() && !validDate(raw.endDate.trim())) errors.endDate = 'invalid';
  else if (raw.endDate.trim() && validDate(raw.date) && raw.endDate.trim() < raw.date)
    errors.endDate = 'end_before_start';
  if (!name) errors.name = 'required';
  else if (name.length > 120) errors.name = 'too_long';
  if (notes.length > 1000) errors.notes = 'too_long';
  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors: {},
    data: { date: raw.date, endDate: raw.endDate.trim() || null, name, notes },
  };
}
