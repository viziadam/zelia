'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Input } from '@/components/ui';
import type { TaxLimits } from '@/domain/dashboard';
import { saveTaxLimitsAction } from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, useSettingsForm } from './form-kit';

const FIELDS = ['euDistanceEur', 'roSmeRon', 'euSmeEur', 'hufFlat'] as const;

export function TaxLimitsForm({ values }: { values: TaxLimits }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveTaxLimitsAction);
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('settings.taxLimits.title')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('settings.taxLimits.title')} hint={t('settings.taxLimits.hint')}>
        <div className="grid gap-4 md:grid-cols-2">
          {FIELDS.map((f) => (
            <Input
              key={f}
              label={t(`settings.taxLimits.${f}`)}
              name={f}
              inputMode="numeric"
              defaultValue={String(values[f])}
              error={err(f)}
              maxLength={16}
            />
          ))}
        </div>
        <div>
          <SaveButton pending={pending} />
        </div>
      </SettingsCard>
    </form>
  );
}
