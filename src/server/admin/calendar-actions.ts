'use server';

import { revalidatePath } from 'next/cache';
import { validateOwnEvent } from '@/domain/growth/calendar';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { addOwnEvent, deleteOwnEvent, saveHungarianHolidays } from '@/server/growth/calendar';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

export async function addOwnEventAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const v = validateOwnEvent({
    date: str(fd, 'date'),
    endDate: str(fd, 'endDate'),
    name: str(fd, 'name'),
    notes: str(fd, 'notes'),
  });
  if (!v.data) return { ok: false, errors: v.errors };
  const id = await addOwnEvent(v.data, admin.id);
  await writeAudit({
    adminUserId: admin.id,
    action: 'calendar.add',
    entityType: 'CalendarEvent',
    entityId: id,
    after: { date: v.data.date, endDate: v.data.endDate },
  });
  revalidatePath('/admin/growth/calendar');
  return { ok: true };
}

export async function deleteOwnEventAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  if (!(await deleteOwnEvent(id))) return { ok: false, errors: {}, code: 'calendar_not_found' };
  await writeAudit({
    adminUserId: admin.id,
    action: 'calendar.delete',
    entityType: 'CalendarEvent',
    entityId: id,
  });
  revalidatePath('/admin/growth/calendar');
  return { ok: true };
}

/** The Hungarian holidays for the Hungarian audience: a setting of the owner. */
export async function saveCalendarSettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const on = fd.get('hungarian') === 'on';
  await saveHungarianHolidays(on);
  await writeAudit({
    adminUserId: admin.id,
    action: 'calendar.settings',
    entityType: 'Setting',
    entityId: 'calendar.hungarian',
    after: { hungarian: on },
  });
  revalidatePath('/admin/growth/calendar');
  return { ok: true };
}
