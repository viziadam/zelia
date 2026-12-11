'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Input } from '@/components/ui';
import type { ReviewConfig } from '@/domain/review';
import { saveReviewSettingsAction } from '@/server/admin/reviews-actions';

export function ReviewSettingsForm({ values }: { values: ReviewConfig }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveReviewSettingsAction);
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('reviews.settings.title')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('reviews.settings.title')} hint={t('reviews.settings.intro')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('reviews.settings.requestDelayDays')}
            hint={t('reviews.settings.requestDelayDaysHint')}
            name="requestDelayDays"
            inputMode="numeric"
            defaultValue={String(values.requestDelayDays)}
            error={err('requestDelayDays')}
            required
          />
          <Input
            label={t('reviews.settings.bonusPoints')}
            hint={t('reviews.settings.bonusPointsHint')}
            name="bonusPoints"
            inputMode="numeric"
            defaultValue={String(values.bonusPoints)}
            error={err('bonusPoints')}
            required
          />
        </div>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
