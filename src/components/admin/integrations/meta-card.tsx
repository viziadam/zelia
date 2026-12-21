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
import type { MetaView } from '@/server/admin/meta';
import { saveMetaAction, testMetaAction } from '@/server/admin/social-actions';

export function MetaCard({ view }: { view: MetaView }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const form = useSettingsForm(saveMetaAction, { reset: false });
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
      aria-label={t('integrations.meta.title')}
      className="flex flex-col gap-4"
      data-testid="meta-form"
    >
      <FormStatus message={form.message} />
      <SettingsCard title={t('integrations.meta.title')} hint={t('integrations.meta.hint')}>
        <p className="text-body-sm" data-testid="meta-status" data-mode={view.mode}>
          {t(`integrations.meta.mode.${view.mode}`)}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('integrations.meta.token')}
            name="accessToken"
            type="password"
            autoComplete="off"
            placeholder={view.tokenSet ? '••••••••' : ''}
            hint={t('integrations.meta.tokenHint')}
            error={form.err('accessToken')}
          />
          <Input
            label={t('integrations.meta.pageId')}
            name="pageId"
            inputMode="numeric"
            defaultValue={view.pageId}
            error={form.err('pageId')}
          />
          <Input
            label={t('integrations.meta.igUserId')}
            name="igUserId"
            inputMode="numeric"
            defaultValue={view.igUserId}
            hint={t('integrations.meta.igUserIdHint')}
            error={form.err('igUserId')}
          />
          {view.tokenSet ? (
            <label className="flex items-center gap-2 self-end text-body-sm">
              <input type="checkbox" name="clear" />
              {t('integrations.meta.clear')}
            </label>
          ) : null}
        </div>
        <SaveButton pending={form.pending} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            data-testid="meta-test"
            onClick={() =>
              start(async () => {
                setResult(null);
                const r = await testMetaAction();
                setResult({
                  ok: r.ok,
                  text: r.ok
                    ? t('integrations.meta.testOk')
                    : t(`integrations.meta.testError.${r.code}`),
                });
                form.router.refresh();
              })
            }
          >
            {t('integrations.meta.test')}
          </Button>
          <span className="text-caption text-text-muted">{t('integrations.meta.testHint')}</span>
          {result ? (
            <span
              role="status"
              className={`text-body-sm ${result.ok ? 'text-accent-pine' : 'text-accent-clay-text'}`}
              data-testid="meta-test-result"
            >
              {result.text}
            </span>
          ) : null}
        </div>
        {view.lastTestAt ? (
          <p className="text-caption text-text-muted">
            {t('integrations.meta.lastTest', { at: fmt(view.lastTestAt) })}
          </p>
        ) : null}
      </SettingsCard>
    </form>
  );
}
