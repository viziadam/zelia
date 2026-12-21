'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button } from '@/components/ui';
import { generateSeoSuggestionsAction } from '@/server/admin/seo-suggestion-actions';

export function GenerateSuggestions() {
  const t = useAdminT();
  const form = useSettingsForm(generateSeoSuggestionsAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2" data-testid="seo-generate-form">
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" disabled={form.pending} data-testid="seo-generate">
          {t('opp.generate')}
        </Button>
      </div>
    </form>
  );
}
