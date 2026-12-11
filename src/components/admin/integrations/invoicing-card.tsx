'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input, Select } from '@/components/ui';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import type { InvoicingView } from '@/server/admin/invoicing';
import { saveInvoicingAction, testInvoicingAction } from '@/server/admin/invoicing-actions';

const TEST_DETAILS = ['auth_failed', 'not_configured', 'no_block', 'timeout', 'network'];

export function InvoicingCard({ view }: { view: InvoicingView }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const router = useRouter();
  const { onSubmit, pending, message, err } = useSettingsForm(saveInvoicingAction);
  const [mode, setMode] = useState<string>(view.config.adapterId);
  const [testing, startTest] = useTransition();
  const [result, setResult] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const test = () => {
    setResult(null);
    startTest(async () => {
      const r = await testInvoicingAction();
      setResult({
        tone: r.ok ? 'ok' : 'error',
        text: r.ok
          ? t('integrations.test.ok')
          : `${t('integrations.test.failed')} (${
              TEST_DETAILS.includes(r.detail)
                ? t(`integrations.invoicing.testDetail.${r.detail}`)
                : r.detail
            })`,
      });
      router.refresh();
    });
  };

  return (
    <form
      onSubmit={onSubmit}
      aria-label={t('integrations.invoicing.title')}
      className="flex flex-col gap-4"
    >
      <FormStatus message={message} />
      <SettingsCard
        title={t('integrations.invoicing.title')}
        hint={t('integrations.invoicing.hint')}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label={t('integrations.invoicing.provider')}
            name="adapterId"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            error={err('adapterId')}
            hint={t(`integrations.invoicing.providerHelp.${mode}`)}
          >
            <option value="noop">{t('integrations.invoicing.providers.noop')}</option>
            <option value="szamlazz">{t('integrations.invoicing.providers.szamlazz')}</option>
            <option value="billingo">{t('integrations.invoicing.providers.billingo')}</option>
          </Select>
          {mode !== 'noop' ? (
            <Input
              label={t('integrations.invoicing.apiKey')}
              name="apiKey"
              type="password"
              autoComplete="off"
              placeholder={view.hasKey ? t('integrations.invoicing.keyStored') : ''}
              error={err('apiKey')}
              hint={t('integrations.invoicing.apiKeyHint')}
              maxLength={200}
            />
          ) : null}
          {mode === 'billingo' ? (
            <Input
              label={t('integrations.invoicing.blockId')}
              name="blockId"
              defaultValue={view.config.blockId}
              error={err('blockId')}
              hint={t('integrations.invoicing.blockIdHint')}
              inputMode="numeric"
              maxLength={12}
            />
          ) : null}
          {mode === 'szamlazz' ? (
            <Input
              label={t('integrations.invoicing.prefix')}
              name="prefix"
              defaultValue={view.config.prefix}
              error={err('prefix')}
              hint={t('integrations.invoicing.prefixHint')}
              maxLength={12}
            />
          ) : null}
        </div>
        {mode !== 'noop' && view.hasKey ? (
          <Checkbox label={t('integrations.invoicing.clearKey')} name="clearKey" />
        ) : null}
        <p className="text-caption text-text-muted">{t('integrations.invoicing.note')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <SaveButton pending={pending} />
          <Button type="button" variant="secondary" loading={testing} onClick={test}>
            {t('integrations.test.button')}
          </Button>
          {view.lastTestAt ? (
            <span className="text-caption text-text-muted" data-testid="invoicing-last-test">
              {t('integrations.test.last', {
                result: view.lastTestOk
                  ? t('integrations.test.passed')
                  : t('integrations.test.notPassed'),
                at: new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Europe/Bucharest',
                }).format(new Date(view.lastTestAt)),
              })}
            </span>
          ) : null}
        </div>
        {result ? (
          <p
            role="status"
            className={
              result.tone === 'ok'
                ? 'text-body-sm text-accent-pine'
                : 'text-body-sm text-accent-clay-text'
            }
            data-testid="invoicing-test-result"
          >
            {result.text}
          </p>
        ) : null}
      </SettingsCard>
    </form>
  );
}
