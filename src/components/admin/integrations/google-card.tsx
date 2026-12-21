'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Input, Select } from '@/components/ui';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import type { GoogleView } from '@/server/admin/google';
import {
  collectGa4NowAction,
  collectMerchantNowAction,
  collectSpeedNowAction,
  saveGoogleApiKeyAction,
  collectSearchNowAction,
  connectGoogleAction,
  disconnectGoogleAction,
  saveGoogleClientAction,
  saveGoogleSelectionAction,
  testGoogleAction,
} from '@/server/admin/google-actions';

const FLASH_OK = 'connected';

export function GoogleCard({ view, flash }: { view: GoogleView; flash?: string }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const router = useRouter();
  const clientForm = useSettingsForm(saveGoogleClientAction);
  const selectionForm = useSettingsForm(saveGoogleSelectionAction);
  const keyForm = useSettingsForm(saveGoogleApiKeyAction, { reset: true });
  const [busy, start] = useTransition();
  const [result, setResult] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    flash
      ? {
          tone: flash === FLASH_OK ? 'ok' : 'error',
          text: t(`integrations.google.flash.${flash}`),
        }
      : null,
  );
  const connected = view.status !== 'no_client' && view.status !== 'disconnected';
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(new Date(iso));

  const connect = () =>
    start(async () => {
      const r = await connectGoogleAction();
      if (r.url) window.location.assign(r.url);
      else setResult({ tone: 'error', text: t('integrations.google.flash.no_client') });
    });
  const test = () =>
    start(async () => {
      const r = await testGoogleAction();
      setResult({
        tone: r.ok ? 'ok' : 'error',
        text: r.ok
          ? t('integrations.google.testOk')
          : `${t('integrations.test.failed')} (${t(`integrations.google.testDetail.${r.detail}`)})`,
      });
      router.refresh();
    });
  const [collectMsg, setCollectMsg] = useState<string | null>(null);
  const collect = () =>
    start(async () => {
      setCollectMsg(null);
      const r = await collectSearchNowAction();
      setCollectMsg(
        r.ok
          ? t('integrations.google.search.done', { days: r.days, rows: r.rows }) +
              (r.stopped ? ` (${t(`integrations.google.search.stopped.${r.stopped}`)})` : '')
          : t(`integrations.google.search.code.${r.code}`),
      );
      router.refresh();
    });
  const [ga4Msg, setGa4Msg] = useState<string | null>(null);
  const collectGa4 = () =>
    start(async () => {
      setGa4Msg(null);
      const r = await collectGa4NowAction();
      setGa4Msg(
        r.ok
          ? t('integrations.google.ga4.done', { rows: r.rows }) +
              (r.stopped ? ` (${t(`integrations.google.search.stopped.${r.stopped}`)})` : '')
          : t(`integrations.google.ga4.code.${r.code}`),
      );
      router.refresh();
    });
  const [speedMsg, setSpeedMsg] = useState<Record<'crux' | 'psi', string | null>>({
    crux: null,
    psi: null,
  });
  const collectSpeed = (kind: 'crux' | 'psi') =>
    start(async () => {
      setSpeedMsg((m) => ({ ...m, [kind]: null }));
      const r = await collectSpeedNowAction(kind);
      setSpeedMsg((m) => ({
        ...m,
        [kind]: r.ok
          ? t('integrations.google.speed.done', { stored: r.stored, noData: r.noData }) +
            (r.stopped ? ` (${t(`integrations.google.search.stopped.${r.stopped}`)})` : '')
          : t(`integrations.google.speed.code.${r.code}`),
      }));
      router.refresh();
    });
  const [merchantMsg, setMerchantMsg] = useState<string | null>(null);
  const collectMerchant = () =>
    start(async () => {
      setMerchantMsg(null);
      const r = await collectMerchantNowAction();
      setMerchantMsg(
        r.ok
          ? t('integrations.google.merchant.done', { products: r.products, errors: r.errors }) +
              (r.stopped ? ` (${t(`integrations.google.search.stopped.${r.stopped}`)})` : '')
          : t(`integrations.google.merchant.code.${r.code}`),
      );
      router.refresh();
    });
  const disconnect = () =>
    start(async () => {
      await disconnectGoogleAction();
      setResult(null);
      router.refresh();
    });

  const choices = view.choices;
  return (
    <div className="flex flex-col gap-4" data-testid="google-card">
      <SettingsCard title={t('integrations.google.title')} hint={t('integrations.google.hint')}>
        <p
          className="text-body-sm"
          data-testid="google-status"
          data-status={view.status}
          role="status"
        >
          {t(`integrations.google.status.${view.status}`)}
          {view.email ? ` · ${view.email}` : ''}
          {view.connectedAt ? ` · ${fmt(view.connectedAt)}` : ''}
        </p>
        {view.mock ? (
          <p className="text-caption text-text-muted">{t('integrations.google.mock')}</p>
        ) : null}
        {result ? (
          <p
            role="status"
            className={
              result.tone === 'ok'
                ? 'text-body-sm text-accent-pine'
                : 'text-body-sm text-accent-clay-text'
            }
            data-testid="google-result"
          >
            {result.text}
          </p>
        ) : null}

        <form
          onSubmit={clientForm.onSubmit}
          aria-label={t('integrations.google.clientTitle')}
          className="flex flex-col gap-3"
        >
          <FormStatus message={clientForm.message} />
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label={t('integrations.google.clientId')}
              name="clientId"
              defaultValue={view.clientSource === 'admin' ? view.clientId : ''}
              placeholder={view.clientSource === 'env' ? t('integrations.google.fromEnv') : ''}
              autoComplete="off"
              error={clientForm.err('clientId')}
              maxLength={200}
            />
            <Input
              label={t('integrations.google.clientSecret')}
              name="clientSecret"
              type="password"
              autoComplete="off"
              placeholder={view.clientSource ? t('integrations.google.secretStored') : ''}
              error={clientForm.err('clientSecret')}
              hint={t('integrations.google.clientSecretHint')}
              maxLength={200}
            />
          </div>
          <p className="text-caption text-text-muted">
            {t('integrations.google.redirectHint')}{' '}
            <code className="break-all" data-testid="google-redirect">
              {view.redirectUri}
            </code>
          </p>
          <SaveButton pending={clientForm.pending} />
        </form>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant={connected ? 'secondary' : 'primary'}
            loading={busy}
            disabled={view.status === 'no_client'}
            onClick={connect}
            data-testid="google-connect"
          >
            {t(connected ? 'integrations.google.reconnect' : 'integrations.google.connect')}
          </Button>
          {connected ? (
            <>
              <Button
                type="button"
                variant="secondary"
                loading={busy}
                onClick={test}
                data-testid="google-test"
              >
                {t('integrations.test.button')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                loading={busy}
                onClick={disconnect}
                data-testid="google-disconnect"
              >
                {t('integrations.google.disconnect')}
              </Button>
            </>
          ) : null}
          {view.lastTestAt ? (
            <span className="text-caption text-text-muted" data-testid="google-last-test">
              {t('integrations.test.last', {
                result: view.lastTestOk
                  ? t('integrations.test.passed')
                  : t('integrations.test.notPassed'),
                at: fmt(view.lastTestAt),
              })}
            </span>
          ) : null}
        </div>
      </SettingsCard>

      {view.status === 'ready' && view.selection.gscSite ? (
        <SettingsCard
          title={t('integrations.google.search.title')}
          hint={t('integrations.google.search.hint')}
        >
          <p className="text-body-sm" data-testid="gsc-status">
            {view.search.rows > 0
              ? t('integrations.google.search.status', {
                  rows: view.search.rows,
                  from: view.search.firstDay ?? '–',
                  to: view.search.lastDay ?? '–',
                })
              : t('integrations.google.search.empty')}
            {view.search.lastRunAt
              ? ` · ${t('integrations.google.search.lastRun', { at: fmt(view.search.lastRunAt) })}`
              : ''}
            {view.search.lastRunStopped
              ? ` (${t(`integrations.google.search.stopped.${view.search.lastRunStopped}`)})`
              : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              loading={busy}
              onClick={collect}
              data-testid="gsc-collect"
            >
              {t('integrations.google.search.collect')}
            </Button>
            {collectMsg ? (
              <span role="status" className="text-body-sm" data-testid="gsc-collect-result">
                {collectMsg}
              </span>
            ) : null}
          </div>
        </SettingsCard>
      ) : null}

      {view.status === 'ready' && view.selection.ga4Property ? (
        <SettingsCard
          title={t('integrations.google.ga4.title')}
          hint={t('integrations.google.ga4.hint')}
        >
          <p className="text-body-sm" data-testid="ga4-status">
            {view.ga4.rows > 0
              ? t('integrations.google.search.status', {
                  rows: view.ga4.rows,
                  from: view.ga4.firstDay ?? '–',
                  to: view.ga4.lastDay ?? '–',
                })
              : t('integrations.google.search.empty')}
            {view.ga4.lastRunAt
              ? ` · ${t('integrations.google.search.lastRun', { at: fmt(view.ga4.lastRunAt) })}`
              : ''}
            {view.ga4.lastRunStopped
              ? ` (${t(`integrations.google.search.stopped.${view.ga4.lastRunStopped}`)})`
              : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              loading={busy}
              onClick={collectGa4}
              data-testid="ga4-collect"
            >
              {t('integrations.google.search.collect')}
            </Button>
            {ga4Msg ? (
              <span role="status" className="text-body-sm" data-testid="ga4-collect-result">
                {ga4Msg}
              </span>
            ) : null}
          </div>
        </SettingsCard>
      ) : null}

      {view.status === 'ready' && view.selection.merchantId ? (
        <SettingsCard
          title={t('integrations.google.merchant.title')}
          hint={t('integrations.google.merchant.hint')}
        >
          <p className="text-body-sm" data-testid="merchant-status">
            {view.merchant.products !== null
              ? t('integrations.google.merchant.status', {
                  products: view.merchant.products,
                  errors: view.merchant.errors ?? 0,
                  day: view.merchant.day ?? '–',
                })
              : t('integrations.google.merchant.empty')}
            {view.merchant.lastRunAt
              ? ` · ${t('integrations.google.search.lastRun', { at: fmt(view.merchant.lastRunAt) })}`
              : ''}
            {view.merchant.lastRunStopped
              ? ` (${t(`integrations.google.search.stopped.${view.merchant.lastRunStopped}`)})`
              : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              loading={busy}
              onClick={collectMerchant}
              data-testid="merchant-collect"
            >
              {t('integrations.google.search.collect')}
            </Button>
            {merchantMsg ? (
              <span role="status" className="text-body-sm" data-testid="merchant-collect-result">
                {merchantMsg}
              </span>
            ) : null}
          </div>
        </SettingsCard>
      ) : null}

      <form
        onSubmit={keyForm.onSubmit}
        aria-label={t('integrations.google.speed.title')}
        className="flex flex-col gap-4"
        data-testid="speed-key-form"
      >
        <FormStatus message={keyForm.message} />
        <SettingsCard
          title={t('integrations.google.speed.title')}
          hint={t('integrations.google.speed.hint')}
        >
          <p
            className="text-body-sm"
            data-testid="speed-key-status"
            data-source={view.speed.keySource ?? 'none'}
          >
            {t(`integrations.google.speed.key.${view.speed.keySource ?? 'none'}`)}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label={t('integrations.google.speed.apiKey')}
              name="apiKey"
              type="password"
              autoComplete="off"
              placeholder={view.speed.keySource === 'admin' ? '••••••••' : ''}
              hint={t('integrations.google.speed.apiKeyHint')}
              error={keyForm.err('apiKey')}
            />
            {view.speed.keySource === 'admin' ? (
              <label className="flex items-center gap-2 self-end text-body-sm">
                <input type="checkbox" name="clear" />
                {t('integrations.google.speed.clear')}
              </label>
            ) : null}
          </div>
          <SaveButton pending={keyForm.pending} />
          {view.speed.keySource ? (
            <div className="flex flex-col gap-3">
              {(['crux', 'psi'] as const).map((kind) => (
                <div key={kind} className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    loading={busy}
                    onClick={() => collectSpeed(kind)}
                    data-testid={`${kind}-collect`}
                  >
                    {t(`integrations.google.speed.collect.${kind}`)}
                  </Button>
                  <span className="text-caption text-text-muted" data-testid={`${kind}-status`}>
                    {view.speed[kind].lastRunAt
                      ? t('integrations.google.speed.lastRun', {
                          at: fmt(view.speed[kind].lastRunAt),
                          stored: view.speed[kind].stored ?? 0,
                        })
                      : t('integrations.google.speed.never')}
                  </span>
                  {speedMsg[kind] ? (
                    <span role="status" className="text-body-sm" data-testid={`${kind}-result`}>
                      {speedMsg[kind]}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </SettingsCard>
      </form>

      {connected && choices ? (
        <form
          onSubmit={selectionForm.onSubmit}
          aria-label={t('integrations.google.selectTitle')}
          className="flex flex-col gap-4"
        >
          <FormStatus message={selectionForm.message} />
          <SettingsCard
            title={t('integrations.google.selectTitle')}
            hint={t('integrations.google.selectHint')}
          >
            <div className="grid gap-4 md:grid-cols-3">
              <Select
                label={t('integrations.google.gscSite')}
                name="gscSite"
                defaultValue={view.selection.gscSite}
                error={selectionForm.err('gscSite')}
                hint={
                  choices.failed.includes('sites') ? t('integrations.google.listFailed') : undefined
                }
              >
                <option value="">{t('integrations.google.none')}</option>
                {choices.sites.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <Select
                label={t('integrations.google.ga4Property')}
                name="ga4Property"
                defaultValue={view.selection.ga4Property}
                error={selectionForm.err('ga4Property')}
                hint={
                  choices.failed.includes('ga4') ? t('integrations.google.listFailed') : undefined
                }
              >
                <option value="">{t('integrations.google.none')}</option>
                {choices.ga4.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </Select>
              <Select
                label={t('integrations.google.merchantId')}
                name="merchantId"
                defaultValue={view.selection.merchantId}
                error={selectionForm.err('merchantId')}
                hint={
                  choices.failed.includes('merchant')
                    ? t('integrations.google.listFailed')
                    : undefined
                }
              >
                <option value="">{t('integrations.google.none')}</option>
                {choices.merchant.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id})
                  </option>
                ))}
              </Select>
            </div>
            <SaveButton pending={selectionForm.pending} />
          </SettingsCard>
        </form>
      ) : null}
    </div>
  );
}
