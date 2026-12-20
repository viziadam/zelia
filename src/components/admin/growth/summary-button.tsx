'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button } from '@/components/ui';
import { generateSummaryAction } from '@/server/admin/summary-actions';

export function SummaryButton() {
  const t = useAdminT();
  const form = useSettingsForm(async () => generateSummaryAction());
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <FormStatus message={form.message} />
      <div>
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={form.pending}
          data-testid="summary-generate"
        >
          {t('growth.summary.generate')}
        </Button>
      </div>
    </form>
  );
}
