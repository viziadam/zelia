'use client';

import { useState, useTransition } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import type { BrevoView } from '@/server/admin/brevo';
import { saveBrevoAction, testBrevoAction } from '@/server/admin/brevo-actions';

export function BrevoCard({ view }: { view: BrevoView }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const form = useSettingsForm(saveBrevoAction, { reset: false });
  const [busy, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(new Date(iso));
  return (
    <form
      onSubmit={form.onSubmit}
      aria-label={t('integrations.brevo.title')}
      className="flex flex-col gap-4"
      data-testid="brevo-form"
    >
      <FormStatus message={form.message} />
      <SettingsCard title={t('integrations.brevo.title')} hint={t('integrations.brevo.hint')}>
        <p className="text-body-sm" data-testid="brevo-status" data-mode={view.mode}>
          {t(`integrations.brevo.mode.${view.mode}`)}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('integrations.brevo.apiKey')}
            name="apiKey"
            type="password"
            autoComplete="off"
            placeholder={view.keySet ? '••••••••' : ''}
            hint={t('integrations.brevo.apiKeyHint')}
            error={form.err('apiKey')}
          />
          <Input
            label={t('integrations.brevo.dailyLimit')}
            name="dailyLimit"
            inputMode="numeric"
            defaultValue={String(view.dailyLimit)}
            hint={t('integrations.brevo.dailyLimitHint')}
            error={form.err('dailyLimit')}
          />
          {view.keySet ? (
            <label className="flex items-center gap-2 self-end text-body-sm">
              <input type="checkbox" name="clear" />
              {t('integrations.brevo.clear')}
            </label>
          ) : null}
        </div>
        <SaveButton pending={form.pending} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            data-testid="brevo-test"
            onClick={() =>
              start(async () => {
                setResult(null);
                const r = await testBrevoAction();
                setResult({
                  ok: r.ok,
                  text: r.ok
                    ? t('integrations.brevo.testOk')
                    : t(`integrations.brevo.testError.${r.code}`),
                });
                form.router.refresh();
              })
            }
          >
            {t('integrations.brevo.test')}
          </Button>
          <span className="text-caption text-text-muted">{t('integrations.brevo.testHint')}</span>
          {result ? (
            <span
              role="status"
              className={`text-body-sm ${result.ok ? 'text-accent-pine' : 'text-accent-clay-text'}`}
              data-testid="brevo-test-result"
            >
              {result.text}
            </span>
          ) : null}
        </div>
        {view.lastTestAt ? (
          <p className="text-caption text-text-muted">
            {t('integrations.brevo.lastTest', { at: fmt(view.lastTestAt) })}
          </p>
        ) : null}
      </SettingsCard>
    </form>
  );
}
