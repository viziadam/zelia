'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Checkbox, Input, Select } from '@/components/ui';
import type { CouponFormInput } from '@/domain/coupon-form';
import type { CategoryOption } from '@/server/admin/promotions';
import { saveCouponAction } from '@/server/admin/coupons-actions';

export function CouponEditor({
  couponId,
  initial,
  categories,
}: {
  couponId: string | null;
  initial: CouponFormInput;
  categories: CategoryOption[];
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveCouponAction);
  const [type, setType] = useState(initial.type);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('coupons.edit')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{couponId ? t('coupons.edit') : t('coupons.new')}</h1>
        <Link href="/admin/coupons" className="text-body-sm underline underline-offset-2">
          {t('coupons.back')}
        </Link>
      </div>
      <FormStatus message={message} />
      {couponId ? <input type="hidden" name="id" value={couponId} /> : null}

      <SettingsCard title={t('coupons.codeTitle')} hint={t('coupons.codeHint')}>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={t('coupons.code')}
            name="code"
            defaultValue={initial.code}
            error={err('code')}
            required
            maxLength={32}
            autoCapitalize="characters"
          />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={`${t('coupons.description')} (RO)`}
            name="descriptionRo"
            defaultValue={initial.descriptionRo}
            error={err('descriptionRo')}
            required
            maxLength={160}
          />
          <Input
            label={`${t('coupons.description')} (HU)`}
            name="descriptionHu"
            defaultValue={initial.descriptionHu}
            error={err('descriptionHu')}
            maxLength={160}
          />
          <Input
            label={`${t('coupons.description')} (EN)`}
            name="descriptionEn"
            defaultValue={initial.descriptionEn}
            error={err('descriptionEn')}
            maxLength={160}
          />
        </div>
      </SettingsCard>

      <SettingsCard title={t('coupons.discount')} hint={t('coupons.discountHint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label={t('coupons.type')}
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
          >
            <option value="PERCENT">{t('coupons.typePercent')}</option>
            <option value="FIXED">{t('coupons.typeFixed')}</option>
            <option value="FREE_SHIPPING">{t('coupons.typeFreeShipping')}</option>
          </Select>
          {type === 'FREE_SHIPPING' ? null : (
            <Input
              label={type === 'PERCENT' ? t('coupons.valuePercent') : t('coupons.valueLei')}
              name="value"
              inputMode="decimal"
              defaultValue={initial.value}
              error={err('value')}
              required
            />
          )}
          <Input
            label={t('coupons.minCart')}
            name="minCart"
            inputMode="decimal"
            defaultValue={initial.minCart}
            error={err('minCart')}
            hint={t('coupons.minCartHint')}
          />
        </div>
        <Checkbox
          label={t('coupons.combinable')}
          name="combinable"
          defaultChecked={initial.combinable}
        />
        <p className="-mt-2 text-caption text-text-muted">{t('coupons.combinableHint')}</p>
        <Checkbox label={t('coupons.enabled')} name="enabled" defaultChecked={initial.enabled} />
      </SettingsCard>

      <SettingsCard title={t('coupons.limitsTitle')} hint={t('coupons.limitsHint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={`${t('coupons.startsAt')}`}
            name="startsAt"
            type="datetime-local"
            defaultValue={initial.startsAt}
            error={err('startsAt')}
          />
          <Input
            label={`${t('coupons.endsAt')}`}
            name="endsAt"
            type="datetime-local"
            defaultValue={initial.endsAt}
            error={err('endsAt')}
          />
          <Input
            label={t('coupons.maxRedemptions')}
            name="maxRedemptions"
            inputMode="numeric"
            defaultValue={initial.maxRedemptions}
            error={err('maxRedemptions')}
            hint={t('coupons.unlimitedHint')}
          />
          <Input
            label={t('coupons.maxPerCustomer')}
            name="maxPerCustomer"
            inputMode="numeric"
            defaultValue={initial.maxPerCustomer}
            error={err('maxPerCustomer')}
            hint={t('coupons.perCustomerHint')}
          />
        </div>
      </SettingsCard>

      <SettingsCard title={t('coupons.targetsTitle')} hint={t('coupons.targetsHint')}>
        <label className="flex flex-col gap-1.5 text-body-sm">
          <span className="font-medium">{t('coupons.skus')}</span>
          <textarea
            name="skus"
            defaultValue={initial.skus}
            rows={3}
            className={textarea}
            aria-invalid={err('skus') ? true : undefined}
          />
          <span className="text-caption text-text-muted">{t('coupons.skusHint')}</span>
          {err('skus') ? <span className="text-caption text-error">{err('skus')}</span> : null}
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-body-sm font-medium">{t('coupons.categories')}</legend>
          <div className="mt-1 grid max-h-64 gap-x-6 gap-y-0.5 overflow-y-auto rounded-md border border-border-subtle p-3 md:grid-cols-2">
            {categories.map((c) => (
              <div key={c.key} style={{ paddingLeft: `${c.depth * 1.25}rem` }}>
                <Checkbox
                  label={c.name}
                  name="categories"
                  value={c.key}
                  defaultChecked={initial.categories.includes(c.key)}
                />
              </div>
            ))}
          </div>
          {err('categories') ? (
            <span className="text-caption text-error">{err('categories')}</span>
          ) : null}
        </fieldset>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
