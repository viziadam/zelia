'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, textarea, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import {
  addOwnEventAction,
  deleteOwnEventAction,
  saveCalendarSettingsAction,
} from '@/server/admin/calendar-actions';

export function AddEventForm({ defaultDate }: { defaultDate: string }) {
  const t = useAdminT();
  const form = useSettingsForm(addOwnEventAction, { reset: true });
  return (
    <details className="rounded-lg border border-border-subtle bg-surface p-4">
      <summary className="cursor-pointer text-body-sm font-semibold" data-testid="cal-add-open">
        {t('calendar.addTitle')}
      </summary>
      <form
        onSubmit={form.onSubmit}
        className="mt-3 flex max-w-xl flex-col gap-3"
        data-testid="cal-add-form"
      >
        <FormStatus message={form.message} />
        <Input label={t('calendar.name')} name="name" required error={form.err('name')} />
        <div className="flex flex-wrap gap-3">
          <Input
            label={t('calendar.date')}
            name="date"
            type="date"
            defaultValue={defaultDate}
            required
            error={form.err('date')}
          />
          <Input
            label={t('calendar.endDate')}
            name="endDate"
            type="date"
            error={form.err('endDate')}
          />
        </div>
        <label className="flex flex-col gap-1 text-body-sm">
          {t('calendar.notes')}
          <textarea name="notes" rows={2} className={textarea} />
        </label>
        <div>
          <Button type="submit" size="sm" disabled={form.pending} data-testid="cal-add">
            {t('calendar.add')}
          </Button>
        </div>
      </form>
    </details>
  );
}

export function DeleteEvent({ id }: { id: string }) {
  const t = useAdminT();
  const form = useSettingsForm(deleteOwnEventAction);
  return (
    <form onSubmit={form.onSubmit} className="inline">
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="text-caption underline" data-testid="cal-delete">
        {t('calendar.delete')}
      </button>
    </form>
  );
}

export function HungarianSwitch({ on }: { on: boolean }) {
  const t = useAdminT();
  const form = useSettingsForm(saveCalendarSettingsAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-body-sm">
        <input type="checkbox" name="hungarian" defaultChecked={on} data-testid="cal-hu" />
        {t('calendar.hungarian')}
      </label>
      <Button type="submit" size="sm" variant="secondary" disabled={form.pending}>
        {t('settings.save')}
      </Button>
      <FormStatus message={form.message} />
    </form>
  );
}
