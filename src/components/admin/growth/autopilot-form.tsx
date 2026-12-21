'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Select } from '@/components/ui';
import {
  AUTOPILOT_AREAS,
  maxAutopilotLevel,
  type AutopilotSettings,
} from '@/domain/growth/recommendations';
import { saveAutopilotAction } from '@/server/admin/recommendation-actions';

/** One level per area. Level 3 is disabled where the rules forbid it; the server refuses it as well. */
export function AutopilotForm({ levels }: { levels: AutopilotSettings }) {
  const t = useAdminT();
  const form = useSettingsForm(saveAutopilotAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-4" data-testid="autopilot-form">
      <FormStatus message={form.message} />
      <SettingsCard title={t('ai.autopilot.title')} hint={t('ai.autopilot.hint')}>
        <ul className="flex flex-col gap-1 text-caption text-text-muted">
          {([0, 1, 2, 3] as const).map((l) => (
            <li key={l}>
              {l} = {t(`ai.autopilot.level.${l}`)}
            </li>
          ))}
        </ul>
        <div className="grid gap-4 md:grid-cols-2">
          {AUTOPILOT_AREAS.map((a) => {
            const max = maxAutopilotLevel(a);
            const err = form.err(a);
            return (
              <Select
                key={a}
                label={t(`ai.autopilot.area.${a}`)}
                name={a}
                defaultValue={String(levels[a])}
                hint={max < 3 ? t('ai.autopilot.maxTwo') : undefined}
                error={err}
              >
                {([0, 1, 2, 3] as const).map((l) => (
                  <option key={l} value={l} disabled={l > max}>
                    {l} – {t(`ai.autopilot.levelShort.${l}`)}
                  </option>
                ))}
              </Select>
            );
          })}
        </div>
        <div>
          <SaveButton pending={form.pending} />
        </div>
      </SettingsCard>
    </form>
  );
}
