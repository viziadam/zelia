import { eventsInRange, type CalendarItem, type OwnEvent } from '@/domain/growth/calendar';
import { prisma } from '@/server/db';

const HU_KEY = 'calendar.hungarian';
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export async function getHungarianHolidays(): Promise<boolean> {
  const row = await prisma.setting.findUnique({ where: { key: HU_KEY } });
  return row?.value === true;
}

export async function saveHungarianHolidays(on: boolean): Promise<void> {
  await prisma.setting.upsert({
    where: { key: HU_KEY },
    create: { key: HU_KEY, value: on },
    update: { value: on },
  });
}

/** Everything in the calendar between two days: computed holidays and seasons plus the shop's own events. */
export async function loadCalendar(from: string, to: string): Promise<CalendarItem[]> {
  const rows = await prisma.calendarEvent.findMany({
    where: {
      date: { lte: new Date(`${to}T00:00:00Z`) },
      OR: [
        { endDate: { gte: new Date(`${from}T00:00:00Z`) } },
        { endDate: null, date: { gte: new Date(`${from}T00:00:00Z`) } },
      ],
    },
    orderBy: { date: 'asc' },
  });
  const own: OwnEvent[] = rows.map((r) => ({
    id: r.id,
    date: isoDay(r.date),
    endDate: r.endDate ? isoDay(r.endDate) : null,
    kind: r.kind,
    key: r.key,
    names: r.names as OwnEvent['names'],
    notes: r.notes,
  }));
  return eventsInRange(from, to, { hungarian: await getHungarianHolidays(), own });
}

export async function addOwnEvent(
  data: { date: string; endDate: string | null; name: string; notes: string },
  adminId: string,
): Promise<string> {
  const row = await prisma.calendarEvent.create({
    data: {
      date: new Date(`${data.date}T00:00:00Z`),
      endDate: data.endDate ? new Date(`${data.endDate}T00:00:00Z`) : null,
      names: { ro: data.name, hu: data.name, en: data.name },
      notes: data.notes,
      createdBy: adminId,
    },
  });
  return row.id;
}

export async function deleteOwnEvent(id: string): Promise<boolean> {
  const r = await prisma.calendarEvent.deleteMany({ where: { id } });
  return r.count > 0;
}
