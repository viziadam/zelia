'use client';

import { useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui';
import { regenerateFeedTokenAction } from '@/server/admin/feeds-actions';

/** Regenerating breaks every address already given to Google, Meta and compari.ro, so it asks first. */
export function RegenerateTokenButton() {
  const t = useAdminT();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      data-testid="feeds-regenerate"
      onClick={() => {
        if (window.confirm(t('feeds.token.confirm'))) start(() => regenerateFeedTokenAction());
      }}
    >
      {t('feeds.token.regenerate')}
    </Button>
  );
}
