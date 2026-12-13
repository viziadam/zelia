'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Input, Select } from '@/components/ui';
import type { SettingsView } from '@/server/admin/settings';
import { saveVatAction } from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, textarea, useSettingsForm } from './form-kit';

const MODES = ['HU_SUBJECT_EXEMPT', 'EU_SME_CROSS_BORDER', 'OSS_RO_21'] as const;

export function VatForm({ values }: { values: SettingsView['vat'] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveVatAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('settings.tabs.vat')}>
      <FormStatus message={message} />
      <SettingsCard title={t('settings.vat.title')} hint={t('settings.vat.onlyNewOrders')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label={t('settings.vat.mode')}
            name="mode"
            defaultValue={values.mode}
            error={err('mode')}
          >
            {MODES.map((m) => (
              <option key={m} value={m}>
                {t(`settings.vat.modes.${m}`)}
              </option>
            ))}
          </Select>
          <Input
            label={t('settings.vat.rate')}
            name="ratePercent"
            inputMode="decimal"
            defaultValue={values.ratePercent}
            error={err('ratePercent')}
            hint={t('settings.vat.rateHint')}
            required
          />
        </div>
        <ul className="list-disc pl-5 text-body-sm text-text-muted">
          {MODES.map((m) => (
            <li key={m}>
              <strong>{t(`settings.vat.modes.${m}`)}:</strong> {t(`settings.vat.modeHelp.${m}`)}
            </li>
          ))}
        </ul>
      </SettingsCard>
      <SettingsCard title={t('settings.vat.notes')} hint={t('settings.vat.notesHint')}>
        {(['Ro', 'Hu', 'En'] as const).map((l) => (
          <label key={l} className="flex flex-col gap-1.5 text-body-sm font-medium">
            {t(`settings.vat.note${l}`)}
            <textarea
              name={`note${l}`}
              defaultValue={values[`note${l}` as 'noteRo']}
              maxLength={500}
              className={textarea}
            />
            {err(`note${l}`) ? <span className="text-error">{err(`note${l}`)}</span> : null}
          </label>
        ))}
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
