'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button } from '@/components/ui';
import { generateWeeklyReportAction } from '@/server/admin/weekly-report-actions';

export function GenerateWeeklyReport() {
  const t = useAdminT();
  const form = useSettingsForm(generateWeeklyReportAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2" data-testid="weekly-form">
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" disabled={form.pending} data-testid="weekly-generate">
          {t('weekly.generate')}
        </Button>
      </div>
    </form>
  );
}
