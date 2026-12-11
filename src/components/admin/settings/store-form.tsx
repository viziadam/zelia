'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Input } from '@/components/ui';
import type { SettingsView } from '@/server/admin/settings';
import { saveStoreAction } from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, useSettingsForm } from './form-kit';

export function StoreForm({ values }: { values: SettingsView['store'] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveStoreAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('settings.tabs.store')}>
      <FormStatus message={message} />
      <SettingsCard title={t('settings.store.shop')} hint={t('settings.store.shopHint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('settings.store.brandName')}
            name="brandName"
            defaultValue={values.brandName}
            error={err('brandName')}
            required
            maxLength={60}
          />
          <Input
            label={t('settings.store.siteUrl')}
            name="siteUrl"
            defaultValue={values.siteUrl}
            error={err('siteUrl')}
            hint={t('settings.store.siteUrlHint')}
            required
            maxLength={200}
          />
          <Input
            label={t('settings.store.contactEmail')}
            name="contactEmail"
            type="email"
            defaultValue={values.contactEmail}
            error={err('contactEmail')}
            maxLength={120}
          />
          <Input
            label={t('settings.store.contactPhone')}
            name="contactPhone"
            defaultValue={values.contactPhone}
            error={err('contactPhone')}
            maxLength={30}
          />
        </div>
      </SettingsCard>
      <SettingsCard title={t('settings.store.seller')} hint={t('settings.store.sellerHint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('settings.store.sellerName')}
            name="sellerName"
            defaultValue={values.sellerName}
            error={err('sellerName')}
            required
            maxLength={200}
          />
          <Input
            label={t('settings.store.sellerAddress')}
            name="sellerAddress"
            defaultValue={values.sellerAddress}
            error={err('sellerAddress')}
            required
            maxLength={300}
          />
          <Input
            label={t('settings.store.sellerTaxId')}
            name="sellerTaxId"
            defaultValue={values.sellerTaxId}
            error={err('sellerTaxId')}
            required
            maxLength={40}
          />
          <Input
            label={t('settings.store.sellerVatId')}
            name="sellerVatId"
            defaultValue={values.sellerVatId}
            error={err('sellerVatId')}
            hint={t('settings.store.sellerVatIdHint')}
            maxLength={40}
          />
          <Input
            label={t('settings.store.sellerExId')}
            name="sellerExId"
            defaultValue={values.sellerExId}
            error={err('sellerExId')}
            hint={t('settings.store.sellerExIdHint')}
            maxLength={40}
          />
          <Input
            label={t('settings.store.sellerEprNumber')}
            name="sellerEprNumber"
            defaultValue={values.sellerEprNumber}
            error={err('sellerEprNumber')}
            maxLength={40}
          />
        </div>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
