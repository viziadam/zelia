'use client';

import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Checkbox, Input, Select } from '@/components/ui';
import type { SettingsView } from '@/server/admin/settings';
import { saveReturnsAction } from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, textarea, useSettingsForm } from './form-kit';

/** Return address and instructions, who pays the return, and the ANPC SAL pictogram (S4.3). */
export function ReturnsForm({ values }: { values: SettingsView['returns'] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveReturnsAction);
  const [removeImage, setRemoveImage] = useState(false);
  const instructions = [
    ['instructionsRo', values.instructionsRo, 'RO'],
    ['instructionsHu', values.instructionsHu, 'HU'],
    ['instructionsEn', values.instructionsEn, 'EN'],
  ] as const;
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('settings.tabs.returns')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('settings.returns.title')} hint={t('settings.returns.hint')}>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('settings.returns.address')}
          <textarea
            name="address"
            defaultValue={values.address}
            rows={3}
            maxLength={500}
            className={textarea}
            aria-invalid={err('address') ? true : undefined}
          />
          <span className="text-caption font-normal text-text-muted">
            {t('settings.returns.addressHint')}
          </span>
          {err('address') ? (
            <span className="text-caption text-error">{err('address')}</span>
          ) : null}
        </label>
        <div className="grid gap-4 md:grid-cols-3">
          {instructions.map(([name, value, label]) => (
            <label key={name} className="flex flex-col gap-1.5 text-body-sm font-medium">
              {t('settings.returns.instructions')} ({label})
              <textarea
                name={name}
                defaultValue={value}
                rows={6}
                maxLength={2000}
                className={textarea}
                aria-invalid={err(name) ? true : undefined}
              />
              {err(name) ? <span className="text-caption text-error">{err(name)}</span> : null}
            </label>
          ))}
        </div>
        <p className="text-caption text-text-muted">{t('settings.returns.instructionsHint')}</p>
        <Select
          label={t('settings.returns.costBearer')}
          name="costBearer"
          defaultValue={values.costBearer}
          error={err('costBearer')}
          hint={t('settings.returns.costBearerHint')}
        >
          <option value="CUSTOMER">{t('settings.returns.costCustomer')}</option>
          <option value="SELLER">{t('settings.returns.costSeller')}</option>
        </Select>
      </SettingsCard>

      <SettingsCard title={t('settings.anpc.title')} hint={t('settings.anpc.hint')}>
        <Input
          label={t('settings.anpc.link')}
          name="anpcLink"
          type="url"
          defaultValue={values.anpcLink}
          error={err('anpcLink')}
          hint={t('settings.anpc.linkHint')}
          maxLength={500}
        />
        {values.anpcImageUrl && !removeImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={values.anpcImageUrl}
            alt=""
            width={250}
            height={50}
            className="h-[50px] w-[250px] max-w-full rounded object-contain"
          />
        ) : null}
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('settings.anpc.image')}
          <input type="file" name="anpcImage" accept="image/jpeg,image/png,image/webp" />
          <span className="text-caption font-normal text-text-muted">
            {t('settings.anpc.imageHint')}
          </span>
          {err('anpcImage') ? (
            <span className="text-caption text-error">{err('anpcImage')}</span>
          ) : null}
        </label>
        {values.anpcImageUrl ? (
          <Checkbox
            name="removeAnpcImage"
            label={t('settings.anpc.removeImage')}
            checked={removeImage}
            onChange={(e) => setRemoveImage(e.target.checked)}
          />
        ) : null}
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
