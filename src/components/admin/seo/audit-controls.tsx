'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Checkbox, Input } from '@/components/ui';
import { runAuditAction, saveAuditSettingsAction } from '@/server/admin/seo-actions';

/** Starts an audit; the crawl takes a while, so the button shows progress and the page refreshes after. */
export function AuditRunButton() {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        loading={pending}
        data-testid="audit-run"
        onClick={() =>
          start(async () => {
            const r = await runAuditAction();
            setError(r.ok ? null : t(`seo.audit.error.${r.code}`));
            router.refresh();
          })
        }
      >
        {pending ? t('seo.audit.running') : t('seo.audit.run')}
      </Button>
      <p role="status" className="min-h-5 text-caption text-error">
        {error ?? ''}
      </p>
    </div>
  );
}

export function AuditSettingsForm({ enabled, maxPages }: { enabled: boolean; maxPages: number }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveAuditSettingsAction);
  return (
    <form onSubmit={onSubmit} noValidate aria-label={t('seo.audit.settings.title')}>
      <SettingsCard title={t('seo.audit.settings.title')} hint={t('seo.audit.settings.hint')}>
        <FormStatus message={message} />
        <Checkbox name="enabled" defaultChecked={enabled} label={t('seo.audit.settings.enabled')} />
        <Input
          name="maxPages"
          type="number"
          inputMode="numeric"
          min={10}
          max={500}
          label={t('seo.audit.settings.maxPages')}
          hint={t('seo.audit.settings.maxPagesHint')}
          defaultValue={String(maxPages)}
          error={err('maxPages')}
          className="max-w-40"
        />
        <SaveButton pending={pending} />
      </SettingsCard>
    </form>
  );
}
