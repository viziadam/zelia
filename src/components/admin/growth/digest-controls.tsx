'use client';

import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Checkbox } from '@/components/ui';
import { saveDigestSettingsAction, sendDigestTestAction } from '@/server/admin/digest-actions';

export function DigestControls({ enabled }: { enabled: boolean }) {
  const t = useAdminT();
  const form = useSettingsForm(saveDigestSettingsAction);
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <SettingsCard title={t('digest.settingsTitle')} hint={t('digest.settingsHint')}>
      <form onSubmit={form.onSubmit} className="flex flex-col gap-3" data-testid="digest-form">
        <FormStatus message={form.message} />
        <Checkbox name="enabled" defaultChecked={enabled} label={t('digest.enabled')} />
        <div>
          <SaveButton pending={form.pending} />
        </div>
      </form>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          loading={pending}
          data-testid="digest-test"
          onClick={() =>
            start(async () => {
              setSent(null);
              const r = await sendDigestTestAction();
              setSent({
                ok: r.ok,
                text: r.ok ? t('digest.testSent') : t(`digest.reason.${r.reason ?? 'error'}`),
              });
            })
          }
        >
          {t('digest.test')}
        </Button>
        {sent ? (
          <span
            role="status"
            className={`text-body-sm ${sent.ok ? 'text-accent-pine' : 'text-accent-clay-text'}`}
            data-testid="digest-test-result"
          >
            {sent.text}
          </span>
        ) : null}
      </div>
    </SettingsCard>
  );
}
