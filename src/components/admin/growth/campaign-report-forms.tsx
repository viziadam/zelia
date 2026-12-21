'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button } from '@/components/ui';
import { reviewMonthAction } from '@/server/admin/campaign-report-actions';

export function ReviewButton({ month }: { month: string }) {
  const t = useAdminT();
  const form = useSettingsForm(reviewMonthAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="month" value={month} />
      <div>
        <Button type="submit" size="sm" disabled={form.pending} data-testid="report-review">
          {t('report.review')}
        </Button>
      </div>
      <FormStatus message={form.message} />
    </form>
  );
}
