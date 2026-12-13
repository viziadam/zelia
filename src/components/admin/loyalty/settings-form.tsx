'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Checkbox, Input } from '@/components/ui';
import type { LoyaltyFormInput } from '@/domain/loyalty-form';
import { saveLoyaltySettingsAction } from '@/server/admin/loyalty-actions';

export function LoyaltySettingsForm({ values }: { values: LoyaltyFormInput }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveLoyaltySettingsAction);
  const field = (
    name: keyof Omit<LoyaltyFormInput, 'enabled'>,
    inputMode: 'decimal' | 'numeric' = 'numeric',
  ) => (
    <Input
      label={t(`loyalty.settings.${name}`)}
      hint={t(`loyalty.settings.${name}Hint`)}
      name={name}
      inputMode={inputMode}
      defaultValue={values[name]}
      error={err(name)}
      required
    />
  );
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('loyalty.settings.title')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('loyalty.settings.title')} hint={t('loyalty.settings.intro')}>
        <Checkbox
          name="enabled"
          label={t('loyalty.settings.enabled')}
          defaultChecked={values.enabled}
        />
        <div className="grid gap-4 md:grid-cols-2">
          {field('earnPercent', 'decimal')}
          {field('pointValue', 'decimal')}
          {field('minRedeemPoints')}
          {field('maxRedeemPercent', 'decimal')}
          {field('holdDays')}
          {field('expiryMonths')}
          {field('registrationBonus')}
        </div>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
