'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import type { AiView } from '@/server/admin/ai';
import { saveAnthropicKeyAction, testAnthropicAction } from '@/server/admin/ai-actions';

export function AnthropicCard({
  view,
}: {
  view: Pick<AiView, 'mode' | 'mock' | 'keySource' | 'lastTestAt' | 'lastTestOk'>;
}) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const form = useSettingsForm(saveAnthropicKeyAction, { reset: true });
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
      aria-label={t('integrations.anthropic.title')}
      className="flex flex-col gap-4"
      data-testid="anthropic-form"
    >
      <FormStatus message={form.message} />
      <SettingsCard
        title={t('integrations.anthropic.title')}
        hint={t('integrations.anthropic.hint')}
      >
        <p
          className="text-body-sm"
          data-testid="anthropic-status"
          data-source={view.keySource ?? 'none'}
        >
          {view.mock
            ? t('integrations.anthropic.mock')
            : t(`integrations.anthropic.key.${view.keySource ?? 'none'}`)}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('integrations.anthropic.apiKey')}
            name="apiKey"
            type="password"
            autoComplete="off"
            placeholder={view.keySource === 'admin' ? '••••••••' : ''}
            hint={t('integrations.anthropic.apiKeyHint')}
            error={form.err('apiKey')}
          />
          {view.keySource === 'admin' ? (
            <label className="flex items-center gap-2 self-end text-body-sm">
              <input type="checkbox" name="clear" />
              {t('integrations.anthropic.clear')}
            </label>
          ) : null}
        </div>
        <SaveButton pending={form.pending} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            data-testid="anthropic-test"
            onClick={() =>
              start(async () => {
                setResult(null);
                const r = await testAnthropicAction();
                setResult({
                  ok: r.ok,
                  text: r.ok
                    ? t('integrations.anthropic.testOk')
                    : t(`integrations.anthropic.testError.${r.code}`),
                });
                form.router.refresh();
              })
            }
          >
            {t('integrations.anthropic.test')}
          </Button>
          <span className="text-caption text-text-muted">
            {t('integrations.anthropic.testHint')}
          </span>
          {result ? (
            <span
              role="status"
              className={`text-body-sm ${result.ok ? 'text-accent-pine' : 'text-accent-clay-text'}`}
              data-testid="anthropic-test-result"
            >
              {result.text}
            </span>
          ) : null}
        </div>
        {view.lastTestAt ? (
          <p className="text-caption text-text-muted" data-testid="anthropic-last-test">
            {t('integrations.anthropic.lastTest', { at: fmt(view.lastTestAt) })}
          </p>
        ) : null}
        <p className="text-body-sm">
          <Link href="/admin/growth/ai" className="underline">
            {t('integrations.anthropic.open')}
          </Link>
        </p>
      </SettingsCard>
    </form>
  );
}
