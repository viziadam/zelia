'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, SettingsCard, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import { adjustPointsAction } from '@/server/admin/loyalty-actions';

/** A manual correction of a customer's points: a signed number and a reason that is kept in the ledger. */
export function AdjustForm({ customerId }: { customerId: string }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(
    (fd) => adjustPointsAction(customerId, fd),
    { reset: true },
  );
  return (
    <form
      onSubmit={onSubmit}
      aria-label={t('loyalty.adjust.title')}
      className="flex flex-col gap-4"
    >
      <FormStatus message={message} />
      <SettingsCard title={t('loyalty.adjust.title')} hint={t('loyalty.adjust.hint')}>
        <div className="grid gap-4 md:grid-cols-[10rem_1fr]">
          <Input
            label={t('loyalty.adjust.points')}
            name="points"
            inputMode="numeric"
            placeholder="+100 / -50"
            error={err('points')}
            required
          />
          <Input
            label={t('loyalty.adjust.reason')}
            name="reason"
            maxLength={200}
            error={err('reason')}
            required
          />
        </div>
        <div>
          <Button type="submit" loading={pending}>
            {t('loyalty.adjust.submit')}
          </Button>
        </div>
      </SettingsCard>
    </form>
  );
}
