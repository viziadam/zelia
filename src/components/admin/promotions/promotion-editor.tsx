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
import type { PromotionFormInput } from '@/domain/promotion-form';
import type { CategoryOption } from '@/server/admin/promotions';
import { savePromotionAction } from '@/server/admin/promotions-actions';

export function PromotionEditor({
  promotionId,
  initial,
  categories,
}: {
  promotionId: string | null;
  initial: PromotionFormInput;
  categories: CategoryOption[];
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(savePromotionAction);
  const [type, setType] = useState(initial.type);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('promotions.edit')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{promotionId ? t('promotions.edit') : t('promotions.new')}</h1>
        <Link href="/admin/promotions" className="text-body-sm underline underline-offset-2">
          {t('promotions.back')}
        </Link>
      </div>
      <FormStatus message={message} />
      {promotionId ? <input type="hidden" name="id" value={promotionId} /> : null}

      <SettingsCard title={t('promotions.texts')} hint={t('promotions.textsHint')}>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={`${t('promotions.name')} (RO)`}
            name="nameRo"
            defaultValue={initial.nameRo}
            error={err('nameRo')}
            required
            maxLength={120}
          />
          <Input
            label={`${t('promotions.name')} (HU)`}
            name="nameHu"
            defaultValue={initial.nameHu}
            error={err('nameHu')}
            maxLength={120}
          />
          <Input
            label={`${t('promotions.name')} (EN)`}
            name="nameEn"
            defaultValue={initial.nameEn}
            error={err('nameEn')}
            maxLength={120}
          />
          <Input
            label={`${t('promotions.badge')} (RO)`}
            name="badgeRo"
            defaultValue={initial.badgeRo}
            error={err('badgeRo')}
            maxLength={30}
          />
          <Input
            label={`${t('promotions.badge')} (HU)`}
            name="badgeHu"
            defaultValue={initial.badgeHu}
            error={err('badgeHu')}
            maxLength={30}
          />
          <Input
            label={`${t('promotions.badge')} (EN)`}
            name="badgeEn"
            defaultValue={initial.badgeEn}
            error={err('badgeEn')}
            maxLength={30}
          />
        </div>
      </SettingsCard>

      <SettingsCard title={t('promotions.discount')} hint={t('promotions.discountHint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label={t('promotions.type')}
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
          >
            <option value="PERCENT">{t('promotions.typePercent')}</option>
            <option value="FIXED_PRICE">{t('promotions.typeFixed')}</option>
          </Select>
          <Input
            label={type === 'PERCENT' ? t('promotions.valuePercent') : t('promotions.valueLei')}
            name="value"
            inputMode="decimal"
            defaultValue={initial.value}
            error={err('value')}
            required
          />
          <Input
            label={t('promotions.startsAt')}
            name="startsAt"
            type="datetime-local"
            defaultValue={initial.startsAt}
            error={err('startsAt')}
            required
          />
          <Input
            label={t('promotions.endsAt')}
            name="endsAt"
            type="datetime-local"
            defaultValue={initial.endsAt}
            error={err('endsAt')}
            hint={t('promotions.endsAtHint')}
          />
        </div>
        <Checkbox
          label={t('promotions.showCountdown')}
          name="showCountdown"
          defaultChecked={initial.showCountdown}
        />
        <Checkbox label={t('promotions.enabled')} name="enabled" defaultChecked={initial.enabled} />
      </SettingsCard>

      <SettingsCard title={t('promotions.targetsTitle')} hint={t('promotions.targetsHint')}>
        <label className="flex flex-col gap-1.5 text-body-sm">
          <span className="font-medium">{t('promotions.skus')}</span>
          <textarea
            name="skus"
            defaultValue={initial.skus}
            rows={3}
            className={textarea}
            aria-invalid={err('skus') ? true : undefined}
          />
          <span className="text-caption text-text-muted">{t('promotions.skusHint')}</span>
          {err('skus') ? <span className="text-caption text-error">{err('skus')}</span> : null}
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-body-sm font-medium">{t('promotions.categories')}</legend>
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
        <label className="flex flex-col gap-1.5 text-body-sm">
          <span className="font-medium">{t('promotions.groups')}</span>
          <textarea
            name="groups"
            defaultValue={initial.groups}
            rows={2}
            className={textarea}
            aria-invalid={err('groups') ? true : undefined}
          />
          <span className="text-caption text-text-muted">{t('promotions.groupsHint')}</span>
          {err('groups') ? <span className="text-caption text-error">{err('groups')}</span> : null}
        </label>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
