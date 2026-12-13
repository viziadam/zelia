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
  syncFeedAction,
  testSupplierAction,
  uploadStockAction,
  type StockUploadState,
} from '@/server/admin/integrations-actions';

import type { FeedSyncActionResult } from '@/server/admin/integrations';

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
  const [syncing, startSync] = useTransition();
  const [syncResult, setSyncResult] = useState<FeedSyncActionResult | null>(null);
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
            : r.detail
              ? `${t('integrations.test.failed')} (${feedError(t, r.detail)})`
              : t('integrations.test.failed'),
      });
      router.refresh();
    });
  };

  const syncNow = () => {
    setSyncResult(null);
    startSync(async () => {
      setSyncResult(await syncFeedAction());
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
              hint={t(`integrations.supplier.modeHelp.${mode}`)}
            >
              <option value="manual">{t('integrations.supplier.modes.manual')}</option>
              <option value="email">{t('integrations.supplier.modes.email')}</option>
              <option value="feed">{t('integrations.supplier.modes.feed')}</option>
              <option value="shoprenter">{t('integrations.supplier.modes.shoprenter')}</option>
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
          {mode === 'feed' ? <FeedFields view={view} err={err} /> : null}
          {mode === 'shoprenter' ? <ShoprenterFields view={view} err={err} /> : null}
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

      {s.adapterId === 'feed' || s.adapterId === 'shoprenter' ? (
        <FeedSyncCard
          report={s.adapterId === 'feed' ? view.feed.report : view.shoprenter.report}
          webhookUrl={s.adapterId === 'shoprenter' ? view.shoprenter.webhookUrl : null}
          when={when}
          syncing={syncing}
          result={syncResult}
          onSync={syncNow}
        />
      ) : null}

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

/** Run codes are stable identifiers; an HTTP failure carries its status ("http_503"). */
function feedError(
  t: (key: string, values?: Record<string, string | number>) => string,
  code: string,
) {
  return code.startsWith('http_')
    ? `${t('integrations.supplier.feed.error.http_error')} (${code.slice(5)})`
    : t(`integrations.supplier.feed.error.${code}`);
}

type FeedFieldsProps = { view: IntegrationsView; err: (field: string) => string | undefined };

function FeedFields({ view, err }: FeedFieldsProps) {
  const t = useAdminT();
  const f = view.feed.config;
  const [format, setFormat] = useState<string>(f.format);
  return (
    <fieldset className="flex flex-col gap-4 rounded-md border border-border-subtle p-4">
      <legend className="px-1 text-body-sm font-semibold">
        {t('integrations.supplier.feed.title')}
      </legend>
      <p className="text-caption text-text-muted">{t('integrations.supplier.feed.hint')}</p>
      <Input
        label={t('integrations.supplier.feed.url')}
        name="feedUrl"
        type="url"
        autoComplete="off"
        placeholder={t('integrations.supplier.feed.urlPlaceholder')}
        error={err('feedUrl')}
        hint={
          view.feed.host
            ? t('integrations.supplier.feed.urlStored', { host: view.feed.host })
            : undefined
        }
        maxLength={1000}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Input
          label={t('integrations.supplier.feed.headerName')}
          name="feedHeaderName"
          autoComplete="off"
          error={err('feedHeaderName')}
          hint={view.feed.hasHeader ? t('integrations.supplier.feed.headerStored') : undefined}
          maxLength={40}
        />
        <Input
          label={t('integrations.supplier.feed.headerValue')}
          name="feedHeaderValue"
          type="password"
          autoComplete="off"
          error={err('feedHeaderValue')}
          maxLength={500}
        />
      </div>
      {view.feed.hasHeader ? (
        <Checkbox label={t('integrations.supplier.feed.clearHeader')} name="feedClearHeader" />
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        <Select
          label={t('integrations.supplier.feed.format')}
          name="feedFormat"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          error={err('feedFormat')}
        >
          <option value="csv">{t('integrations.supplier.feed.formats.csv')}</option>
          <option value="xml">{t('integrations.supplier.feed.formats.xml')}</option>
        </Select>
        {format === 'csv' ? (
          <Select
            label={t('integrations.supplier.feed.delimiter')}
            name="feedDelimiter"
            defaultValue={f.delimiter}
            error={err('feedDelimiter')}
          >
            <option value="">{t('integrations.supplier.feed.delimiters.auto')}</option>
            <option value=",">{t('integrations.supplier.feed.delimiters.comma')}</option>
            <option value=";">{t('integrations.supplier.feed.delimiters.semicolon')}</option>
            <option value={'\t'}>{t('integrations.supplier.feed.delimiters.tab')}</option>
          </Select>
        ) : (
          <Input
            label={t('integrations.supplier.feed.itemPath')}
            name="feedItemPath"
            defaultValue={f.itemPath}
            error={err('feedItemPath')}
            hint={t('integrations.supplier.feed.itemPathHint')}
            maxLength={80}
          />
        )}
        <Input
          label={t('integrations.supplier.feed.interval')}
          name="feedIntervalMinutes"
          type="number"
          inputMode="numeric"
          min={15}
          defaultValue={f.intervalMinutes}
          error={err('feedIntervalMinutes')}
          hint={t('integrations.supplier.feed.intervalHint')}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Input
          label={t('integrations.supplier.feed.skuField')}
          name="feedSkuField"
          defaultValue={f.skuField}
          error={err('feedSkuField')}
          hint={t('integrations.supplier.feed.fieldHint')}
          maxLength={80}
        />
        <Input
          label={t('integrations.supplier.feed.quantityField')}
          name="feedQuantityField"
          defaultValue={f.quantityField}
          error={err('feedQuantityField')}
          maxLength={80}
        />
        <Input
          label={t('integrations.supplier.feed.priceField')}
          name="feedPriceField"
          defaultValue={f.priceField}
          error={err('feedPriceField')}
          maxLength={80}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Select
          label={t('integrations.supplier.feed.priceKind')}
          name="feedPriceKind"
          defaultValue={f.priceKind}
        >
          <option value="net">{t('integrations.supplier.feed.priceKinds.net')}</option>
          <option value="gross">{t('integrations.supplier.feed.priceKinds.gross')}</option>
        </Select>
        <div className="flex flex-col gap-1">
          <Checkbox
            label={t('integrations.supplier.feed.missingAsZero')}
            name="feedMissingAsZero"
            defaultChecked={f.missingAsZero}
          />
          <p className="text-caption text-text-muted">
            {t('integrations.supplier.feed.missingAsZeroHint')}
          </p>
        </div>
      </div>
    </fieldset>
  );
}

function SkuList({
  testId,
  title,
  hint,
  skus,
}: {
  testId: string;
  title: string;
  hint: string;
  skus: string[];
}) {
  return (
    <details className="rounded-md border border-border-subtle px-3 py-2" data-testid={testId}>
      <summary className="cursor-pointer text-body-sm font-semibold">{title}</summary>
      <p className="mt-2 text-caption text-text-muted">{hint}</p>
      <p className="mt-2 text-body-sm break-words">{skus.join(', ')}</p>
    </details>
  );
}

function FeedSyncCard({
  report,
  webhookUrl,
  when,
  syncing,
  result,
  onSync,
}: {
  report: IntegrationsView['feed']['report'];
  webhookUrl: string | null;
  when: (iso: string) => string;
  syncing: boolean;
  result: FeedSyncActionResult | null;
  onSync: () => void;
}) {
  const t = useAdminT();
  return (
    <SettingsCard title={t('integrations.supplier.feed.syncTitle')}>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" loading={syncing} onClick={onSync}>
          {t('integrations.supplier.feed.syncNow')}
        </Button>
        <span className="text-caption text-text-muted" data-testid="feed-last">
          {report
            ? t('integrations.supplier.feed.lastRun', { at: when(report.at.toISOString()) })
            : t('integrations.supplier.feed.noRun')}
        </span>
      </div>
      {webhookUrl ? (
        <div className="flex flex-col gap-1 text-body-sm" data-testid="shoprenter-webhook">
          <span className="font-semibold">{t('integrations.supplier.shoprenter.webhook')}</span>
          <code className="rounded-md bg-surface-sunken px-2 py-1 text-caption break-all">
            {webhookUrl}
          </code>
          <span className="text-caption text-text-muted">
            {t('integrations.supplier.shoprenter.webhookHint')}
          </span>
        </div>
      ) : null}
      {result ? (
        result.ok ? (
          <p role="status" className="text-body-sm text-accent-pine" data-testid="feed-result">
            {t('integrations.supplier.feed.syncDone', {
              updated: result.stats.stockUpdated ?? 0,
              unchanged: result.stats.stockUnchanged ?? 0,
              prices: result.stats.priceUpdated ?? 0,
            })}
          </p>
        ) : (
          <p role="alert" className="text-body-sm text-accent-clay-text" data-testid="feed-result">
            {feedError(t, result.code)}
          </p>
        )
      ) : report && !report.ok && report.error ? (
        <p role="alert" className="text-body-sm text-accent-clay-text" data-testid="feed-error">
          {feedError(t, report.error)}
        </p>
      ) : null}
      {report && report.unmatched.length ? (
        <SkuList
          testId="feed-unmatched"
          title={t('integrations.supplier.feed.unmatched', { count: report.unmatched.length })}
          hint={t('integrations.supplier.feed.unmatchedHint')}
          skus={report.unmatched}
        />
      ) : null}
      {report && report.missing.length ? (
        <SkuList
          testId="feed-missing"
          title={t('integrations.supplier.feed.missing', { count: report.missing.length })}
          hint={t('integrations.supplier.feed.missingHint')}
          skus={report.missing}
        />
      ) : null}
    </SettingsCard>
  );
}

function ShoprenterFields({ view, err }: FeedFieldsProps) {
  const t = useAdminT();
  const f = view.shoprenter.config;
  return (
    <fieldset className="flex flex-col gap-4 rounded-md border border-border-subtle p-4">
      <legend className="px-1 text-body-sm font-semibold">
        {t('integrations.supplier.shoprenter.title')}
      </legend>
      <p className="text-caption text-text-muted">{t('integrations.supplier.shoprenter.hint')}</p>
      <div className="grid gap-4 md:grid-cols-3">
        <Input
          label={t('integrations.supplier.shoprenter.shopName')}
          name="shoprenterShopName"
          defaultValue={f.shopName}
          error={err('shoprenterShopName')}
          hint={t('integrations.supplier.shoprenter.shopNameHint')}
          autoComplete="off"
          maxLength={59}
        />
        <Input
          label={t('integrations.supplier.shoprenter.clientId')}
          name="shoprenterClientId"
          autoComplete="off"
          error={err('shoprenterClientId')}
          hint={
            view.shoprenter.hasCredentials
              ? t('integrations.supplier.shoprenter.credentialsStored')
              : undefined
          }
          maxLength={200}
        />
        <Input
          label={t('integrations.supplier.shoprenter.clientSecret')}
          name="shoprenterClientSecret"
          type="password"
          autoComplete="off"
          error={err('shoprenterClientSecret')}
          maxLength={200}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Input
          label={t('integrations.supplier.feed.interval')}
          name="shoprenterIntervalMinutes"
          type="number"
          inputMode="numeric"
          min={15}
          defaultValue={f.intervalMinutes}
          error={err('shoprenterIntervalMinutes')}
          hint={t('integrations.supplier.feed.intervalHint')}
        />
        <Input
          label={t('integrations.supplier.shoprenter.stockField')}
          name="shoprenterStockField"
          defaultValue={f.stockField}
          error={err('shoprenterStockField')}
          hint={t('integrations.supplier.shoprenter.fieldHint')}
          maxLength={40}
        />
        <Input
          label={t('integrations.supplier.shoprenter.priceField')}
          name="shoprenterPriceField"
          defaultValue={f.priceField}
          error={err('shoprenterPriceField')}
          maxLength={40}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Select
          label={t('integrations.supplier.feed.priceKind')}
          name="shoprenterPriceKind"
          defaultValue={f.priceKind}
          error={err('shoprenterPriceKind')}
        >
          <option value="net">{t('integrations.supplier.feed.priceKinds.net')}</option>
          <option value="gross">{t('integrations.supplier.feed.priceKinds.gross')}</option>
        </Select>
        <Input
          label={t('integrations.supplier.shoprenter.shippedStatuses')}
          name="shoprenterShippedStatuses"
          defaultValue={f.shippedStatuses.join(', ')}
          error={err('shoprenterShippedStatuses')}
          hint={t('integrations.supplier.shoprenter.statusesHint')}
          maxLength={300}
        />
        <Input
          label={t('integrations.supplier.shoprenter.cancelledStatuses')}
          name="shoprenterCancelledStatuses"
          defaultValue={f.cancelledStatuses.join(', ')}
          error={err('shoprenterCancelledStatuses')}
          maxLength={300}
        />
      </div>
      {view.shoprenter.hasCredentials ? (
        <Checkbox
          label={t('integrations.supplier.shoprenter.regenerateKey')}
          name="shoprenterRegenerateKey"
        />
      ) : null}
    </fieldset>
  );
}
