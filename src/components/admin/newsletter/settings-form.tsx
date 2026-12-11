'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Input } from '@/components/ui';
import { saveNewsletterSettingsAction } from '@/server/admin/newsletter-actions';

export function NewsletterSettingsForm({ abandonedCartHours }: { abandonedCartHours: number }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveNewsletterSettingsAction);
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('newsletter.settings.title')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('newsletter.settings.title')} hint={t('newsletter.settings.intro')}>
        <Input
          label={t('newsletter.settings.abandonedCartHours')}
          hint={t('newsletter.settings.abandonedCartHoursHint')}
          name="abandonedCartHours"
          inputMode="numeric"
          defaultValue={String(abandonedCartHours)}
          error={err('abandonedCartHours')}
          required
        />
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
