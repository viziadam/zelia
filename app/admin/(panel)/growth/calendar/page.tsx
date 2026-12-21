import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  MONTH_RE,
  coversDay,
  monthGrid,
  shiftMonth,
  weekDays,
  addDays,
  type CalendarItem,
} from '@/domain/growth/calendar';
import {
  AddEventForm,
  DeleteEvent,
  HungarianSwitch,
} from '@/components/admin/growth/calendar-forms';
import { requireAdmin } from '@/server/admin-guard';
import { bucharestDay } from '@/server/growth/gsc-run';
import { getHungarianHolidays, loadCalendar } from '@/server/growth/calendar';

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const kindClass: Record<CalendarItem['kind'], string> = {
  holiday: 'bg-surface-sand',
  shopping: 'bg-accent-clay-soft',
  season: 'border border-border-subtle',
  own: 'bg-primary text-surface',
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const today = bucharestDay(new Date());
  const view = one(sp.view) === 'week' ? 'week' : 'month';
  const monthParam = one(sp.month);
  const month = monthParam && MONTH_RE.test(monthParam) ? monthParam : today.slice(0, 7);
  const dayParam = one(sp.day);
  const day = dayParam && DAY_RE.test(dayParam) ? dayParam : today;

  const days = view === 'week' ? weekDays(day) : null;
  const grid = view === 'month' ? monthGrid(month) : null;
  const from = days ? days[0]! : grid![0]![0]!.day;
  const to = days ? days[6]! : grid!.at(-1)!.at(-1)!.day;
  const items = await loadCalendar(from, to);
  const hungarian = await getHungarianHolidays();
  const isOwner = me.role === 'OWNER';

  const monthLabel = new Intl.DateTimeFormat(me.locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  const weekdayNames = weekDays('2026-12-21').map((d) =>
    new Intl.DateTimeFormat(me.locale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(`${d}T00:00:00Z`),
    ),
  );
  const nameOf = (e: CalendarItem) => e.names[me.locale as 'hu' | 'en'];
  const link = (q: Record<string, string>) => `/admin/growth/calendar?${new URLSearchParams(q)}`;
  const tab = (v: 'month' | 'week') =>
    `inline-flex h-9 items-center rounded-md px-3.5 text-body-sm ${view === v ? 'bg-primary text-surface' : 'border border-border-subtle'}`;

  const chips = (d: string) =>
    items
      .filter((e) => coversDay(e, d))
      .map((e) => (
        <li
          key={`${e.id}-${d}`}
          className={`flex items-start justify-between gap-1 rounded px-1.5 py-0.5 text-caption ${kindClass[e.kind]}`}
          data-testid="cal-event"
          data-kind={e.kind}
          data-key={e.key}
          title={e.notes || undefined}
        >
          <span>{nameOf(e)}</span>
          {e.kind === 'own' ? <DeleteEvent id={e.id} /> : null}
        </li>
      ));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('calendar.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('calendar.intro')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Link className={tab('month')} href={link({ view: 'month', month })}>
          {t('calendar.viewMonth')}
        </Link>
        <Link className={tab('week')} href={link({ view: 'week', day })}>
          {t('calendar.viewWeek')}
        </Link>
        <span className="mx-2 flex items-center gap-2 text-body-sm">
          <Link
            aria-label={t('calendar.prev')}
            className="rounded-md border border-border-subtle px-2.5 py-1"
            href={
              view === 'month'
                ? link({ view, month: shiftMonth(month, -1) })
                : link({ view, day: addDays(day, -7) })
            }
          >
            ‹
          </Link>
          <strong data-testid="cal-title">
            {view === 'month'
              ? monthLabel
              : t('calendar.weekOf', { from: days![0]!, to: days![6]! })}
          </strong>
          <Link
            aria-label={t('calendar.next')}
            className="rounded-md border border-border-subtle px-2.5 py-1"
            href={
              view === 'month'
                ? link({ view, month: shiftMonth(month, 1) })
                : link({ view, day: addDays(day, 7) })
            }
          >
            ›
          </Link>
          <Link
            className="underline"
            href={link(
              view === 'month' ? { view, month: today.slice(0, 7) } : { view, day: today },
            )}
          >
            {t('calendar.today')}
          </Link>
        </span>
      </div>

      {view === 'month' ? (
        <div className="overflow-x-auto">
          <table
            className="w-full min-w-[40rem] table-fixed border-collapse"
            data-testid="cal-grid"
          >
            <thead>
              <tr>
                {weekdayNames.map((n) => (
                  <th key={n} className="p-1 text-left text-caption text-text-muted">
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid!.map((week) => (
                <tr key={week[0]!.day}>
                  {week.map((c) => (
                    <td
                      key={c.day}
                      className={`h-24 border border-border-subtle p-1 align-top ${c.inMonth ? '' : 'opacity-50'}`}
                      data-day={c.day}
                    >
                      <div
                        className={`text-caption ${c.day === today ? 'font-bold underline' : ''}`}
                      >
                        {Number(c.day.slice(8))}
                      </div>
                      <ul className="mt-1 flex flex-col gap-1">{chips(c.day)}</ul>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="cal-week">
          {days!.map((d) => (
            <li key={d} className="rounded-lg border border-border-subtle p-3" data-day={d}>
              <div className={`text-body-sm ${d === today ? 'font-bold' : 'font-semibold'}`}>
                {new Intl.DateTimeFormat(me.locale, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  timeZone: 'UTC',
                }).format(new Date(`${d}T00:00:00Z`))}
              </div>
              <ul className="mt-1 flex flex-col gap-1">{chips(d)}</ul>
            </li>
          ))}
        </ul>
      )}

      <p className="flex flex-wrap gap-3 text-caption text-text-muted">
        {(['holiday', 'shopping', 'season', 'own'] as const).map((k) => (
          <span key={k} className={`rounded px-1.5 py-0.5 ${kindClass[k]}`}>
            {t(`calendar.kind.${k}`)}
          </span>
        ))}
      </p>

      <AddEventForm defaultDate={view === 'week' ? day : today} />
      {isOwner ? <HungarianSwitch on={hungarian} /> : null}
    </div>
  );
}
