'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input, Select } from '@/components/ui';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import type { IntegrationsView } from '@/server/admin/integrations';
import {
  saveSupplierAction,
  testSupplierAction,
  uploadStockAction,
  type StockUploadState,
} from '@/server/admin/integrations-actions';

type Message = { tone: 'ok' | 'error'; text: string } | null;

export function SupplierCard({ view }: { view: IntegrationsView }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const router = useRouter();
  const s = view.supplier;
  const { onSubmit, pending, message, err } = useSettingsForm(saveSupplierAction);
  const [mode, setMode] = useState<string>(s.adapterId);
  const [testing, startTest] = useTransition();
  const [testMessage, setTestMessage] = useState<Message>(null);
  const [uploading, startUpload] = useTransition();
  const [upload, setUpload] = useState<StockUploadState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(new Date(iso));

  const test = () => {
    setTestMessage(null);
    startTest(async () => {
      const r = await testSupplierAction();
      setTestMessage({
        tone: r.ok ? 'ok' : 'error',
        text: r.ok
          ? t('integrations.test.ok')
          : r.detail === 'no_supplier_email' || r.detail === 'no_transport'
            ? t(`integrations.test.${r.detail}`)
            : t('integrations.test.failed'),
      });
      router.refresh();
    });
  };

  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setUpload(null);
    startUpload(async () => {
      setUpload(await uploadStockAction(data));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {view.failedForwards > 0 ? (
        <p
          role="alert"
          className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text"
          data-testid="failed-forwards"
        >
          {t('integrations.failedForwards', { count: view.failedForwards })}
        </p>
      ) : null}

      <form
        onSubmit={onSubmit}
        aria-label={t('integrations.supplier.title')}
        className="flex flex-col gap-4"
      >
        <FormStatus message={message} />
        <SettingsCard
          title={t('integrations.supplier.title')}
          hint={t('integrations.supplier.hint')}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Select
              label={t('integrations.supplier.mode')}
              name="adapterId"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              error={err('adapterId')}
              hint={t(`integrations.supplier.modeHelp.${mode === 'email' ? 'email' : 'manual'}`)}
            >
              <option value="manual">{t('integrations.supplier.modes.manual')}</option>
              <option value="email">{t('integrations.supplier.modes.email')}</option>
            </Select>
            <Input
              label={t('integrations.supplier.email')}
              name="email"
              type="email"
              defaultValue={s.email}
              error={err('email')}
              hint={t('integrations.supplier.emailHint')}
              maxLength={160}
            />
          </div>
          <Checkbox
            label={t('integrations.supplier.autoForward')}
            name="autoForward"
            defaultChecked={s.autoForward}
          />
          <p className="text-caption text-text-muted">
            {t('integrations.supplier.autoForwardHint')}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <SaveButton pending={pending} />
            <Button type="button" variant="secondary" loading={testing} onClick={test}>
              {t('integrations.test.button')}
            </Button>
            {s.lastTestAt ? (
              <span className="text-caption text-text-muted" data-testid="last-test">
                {t('integrations.test.last', {
                  result: s.lastTestOk
                    ? t('integrations.test.passed')
                    : t('integrations.test.notPassed'),
                  at: when(s.lastTestAt),
                })}
              </span>
            ) : null}
          </div>
          {testMessage ? (
            <p
              role="status"
              className={
                testMessage.tone === 'ok'
                  ? 'text-body-sm text-accent-pine'
                  : 'text-body-sm text-accent-clay-text'
              }
              data-testid="test-result"
            >
              {testMessage.text}
            </p>
          ) : null}
        </SettingsCard>
      </form>

      <form onSubmit={send} aria-label={t('integrations.stock.title')}>
        <SettingsCard title={t('integrations.stock.title')} hint={t('integrations.stock.hint')}>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              name="file"
              accept=".csv,text/csv,text/plain"
              aria-label={t('integrations.stock.file')}
              className="text-body-sm"
            />
            <Button type="submit" variant="secondary" loading={uploading}>
              {t('integrations.stock.upload')}
            </Button>
          </div>
          {upload ? (
            upload.ok ? (
              <div
                className="flex flex-col gap-1 text-body-sm"
                role="status"
                data-testid="stock-result"
              >
                <p>
                  {t('integrations.stock.done', {
                    updated: upload.updated,
                    unchanged: upload.unchanged,
                  })}
                </p>
                {upload.unknown.length ? (
                  <p className="text-text-muted">
                    {t('integrations.stock.unknown', {
                      count: upload.unknown.length,
                      sample: upload.unknown.slice(0, 5).join(', '),
                    })}
                  </p>
                ) : null}
                {upload.errors.length ? (
                  <p className="text-text-muted">
                    {t('integrations.stock.errors', {
                      lines: upload.errors
                        .slice(0, 5)
                        .map((x) => `${x.line} (${t(`integrations.stock.code.${x.code}`)})`)
                        .join(', '),
                    })}
                  </p>
                ) : null}
              </div>
            ) : (
              <p role="alert" className="text-body-sm text-accent-clay-text">
                {t(`integrations.stock.error.${upload.code}`)}
              </p>
            )
          ) : null}
        </SettingsCard>
      </form>

      <SettingsCard title={t('integrations.runs.title')} hint={t('integrations.runs.hint')}>
        {view.runs.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('integrations.runs.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-body-sm" data-testid="runs">
              <thead className="text-caption text-text-muted uppercase">
                <tr>
                  <th scope="col" className="py-2">
                    {t('integrations.runs.job')}
                  </th>
                  <th scope="col" className="py-2">
                    {t('integrations.runs.status')}
                  </th>
                  <th scope="col" className="py-2">
                    {t('integrations.runs.at')}
                  </th>
                  <th scope="col" className="py-2">
                    {t('integrations.runs.details')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.runs.map((r) => (
                  <tr key={r.id} className="border-t border-border-subtle align-top">
                    <td className="py-2">{t(`integrations.runs.jobs.${r.job}`)}</td>
                    <td className="py-2">{t(`integrations.runs.statuses.${r.status}`)}</td>
                    <td className="py-2 whitespace-nowrap">{when(r.at)}</td>
                    <td className="py-2 text-text-muted">
                      {r.stats}
                      {r.error ? <div className="text-accent-clay-text">{r.error}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsCard>
    </div>
  );
}
