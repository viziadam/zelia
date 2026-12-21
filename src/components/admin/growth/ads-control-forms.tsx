'use client';

import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Act } from '@/components/admin/growth/segment-forms';
import { FormStatus, SaveButton, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import {
  connectGoogleAdsAction,
  emergencyStopAction,
  liftStopAction,
  proposeOperationAction,
  refreshPerformanceAction,
  saveAdsConnectionAction,
  saveCapAction,
  testAdsAction,
} from '@/server/admin/ads-control-actions';

const select = 'h-10 rounded-md border border-border-control bg-surface px-2 text-body-sm';

/** One campaign's "propose a change" form: nothing runs until the owner approves it. */
export function ProposeForm({
  platform,
  campaignId,
  status,
  budget,
  canKeywords,
}: {
  platform: string;
  campaignId: string;
  status: 'enabled' | 'paused';
  budget: string;
  canKeywords: boolean;
}) {
  const t = useAdminT();
  const form = useSettingsForm(proposeOperationAction);
  const [kind, setKind] = useState(status === 'enabled' ? 'pause' : 'resume');
  return (
    <form
      onSubmit={form.onSubmit}
      className="flex flex-col gap-2"
      data-testid="ads-propose-form"
      data-campaign={campaignId}
    >
      <input type="hidden" name="platform" value={platform} />
      <input type="hidden" name="campaignId" value={campaignId} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-body-sm">
          {t('adsControl.change')}
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className={select}
          >
            <option value={status === 'enabled' ? 'pause' : 'resume'}>
              {t(`adsControl.kinds.${status === 'enabled' ? 'pause' : 'resume'}`)}
            </option>
            <option value="set_budget">{t('adsControl.kinds.set_budget')}</option>
            <option value="add_negative">{t('adsControl.kinds.add_negative')}</option>
            {canKeywords ? (
              <option value="add_keyword">{t('adsControl.kinds.add_keyword')}</option>
            ) : null}
          </select>
        </label>
        {kind === 'set_budget' ? (
          <Input
            name="budget"
            label={t('adsControl.newBudget')}
            defaultValue={budget}
            inputMode="decimal"
            error={form.err('budget')}
            className="w-32"
          />
        ) : null}
        {kind === 'add_negative' || kind === 'add_keyword' ? (
          <Input
            name="keyword"
            label={t('adsControl.keyword')}
            error={form.err('keyword')}
            className="w-56"
          />
        ) : null}
        {kind === 'add_keyword' ? (
          <Input name="adGroupId" label={t('adsControl.adGroupId')} className="w-36" />
        ) : null}
        <Input name="note" label={t('adsControl.note')} className="w-56" />
        <Button type="submit" size="sm" variant="secondary" disabled={form.pending}>
          {t('adsControl.propose')}
        </Button>
      </div>
      <FormStatus message={form.message} />
    </form>
  );
}

export function CapForm({ capRon }: { capRon: string }) {
  const t = useAdminT();
  const form = useSettingsForm(saveCapAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2" data-testid="ads-cap-form">
      <div className="flex flex-wrap items-end gap-2">
        <Input
          name="cap"
          label={t('adsControl.capLabel')}
          defaultValue={capRon}
          inputMode="decimal"
          error={form.err('cap')}
          className="w-40"
        />
        <SaveButton pending={form.pending} />
      </div>
      <p className="text-caption text-text-muted">{t('adsControl.capHint')}</p>
      <FormStatus message={form.message} />
    </form>
  );
}

export function StopControls({ stopped }: { stopped: boolean }) {
  const t = useAdminT();
  return stopped ? (
    <Act
      action={liftStopAction}
      fields={{}}
      label={t('adsControl.liftStop')}
      testid="ads-lift-stop"
    />
  ) : (
    <Act
      action={emergencyStopAction}
      fields={{}}
      label={t('adsControl.emergencyStop')}
      testid="ads-emergency-stop"
      variant="primary"
    />
  );
}

export function RefreshButton() {
  const t = useAdminT();
  return (
    <Act
      action={refreshPerformanceAction}
      fields={{}}
      label={t('adsControl.refresh')}
      testid="ads-refresh"
    />
  );
}

export function ConnectionForm({
  googleCustomerId,
  googleLoginCustomerId,
  metaAdAccountId,
  googleTokenSet,
  metaTokenSet,
  googleAdsScope,
  googleConnected,
  mock,
  lastTest,
}: {
  googleCustomerId: string;
  googleLoginCustomerId: string;
  metaAdAccountId: string;
  googleTokenSet: boolean;
  metaTokenSet: boolean;
  googleAdsScope: boolean;
  googleConnected: boolean;
  mock: boolean;
  lastTest: { at: string; ok: boolean } | null;
}) {
  const t = useAdminT();
  const form = useSettingsForm(saveAdsConnectionAction, { reset: true });
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const test = async () => {
    setBusy(true);
    const r = await testAdsAction();
    setBusy(false);
    const parts = Object.entries(r.platforms).map(
      ([p, v]) => `${t(`adsControl.platforms.${p}`)}: ${t(`adsControl.testResult.${v}`)}`,
    );
    setTestMsg(parts.length ? parts.join(' · ') : t('adsControl.testNone'));
  };
  const connectGoogle = async () => {
    const r = await connectGoogleAdsAction();
    if (r.url) window.location.href = r.url;
  };

  return (
    <form
      onSubmit={form.onSubmit}
      className="flex max-w-3xl flex-col gap-3"
      data-testid="ads-connection-form"
    >
      {mock ? <p className="text-caption text-text-muted">{t('adsControl.mockNote')}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Input
          name="googleCustomerId"
          label={t('adsControl.googleCustomerId')}
          defaultValue={googleCustomerId}
          error={form.err('googleCustomerId')}
        />
        <Input
          name="googleLoginCustomerId"
          label={t('adsControl.googleLoginCustomerId')}
          defaultValue={googleLoginCustomerId}
          error={form.err('googleLoginCustomerId')}
        />
        <div className="flex flex-col gap-1">
          <Input
            name="googleDeveloperToken"
            type="password"
            autoComplete="off"
            label={t('adsControl.googleDeveloperToken')}
            placeholder={googleTokenSet ? t('adsControl.secretSet') : ''}
            error={form.err('googleDeveloperToken')}
          />
          {googleTokenSet ? (
            <label className="flex items-center gap-2 text-caption">
              <input type="checkbox" name="clearGoogleToken" />
              {t('adsControl.clearSecret')}
            </label>
          ) : null}
        </div>
        <Input
          name="metaAdAccountId"
          label={t('adsControl.metaAdAccountId')}
          defaultValue={metaAdAccountId}
          error={form.err('metaAdAccountId')}
        />
        <div className="flex flex-col gap-1">
          <Input
            name="metaAccessToken"
            type="password"
            autoComplete="off"
            label={t('adsControl.metaAccessToken')}
            placeholder={metaTokenSet ? t('adsControl.secretSet') : ''}
            error={form.err('metaAccessToken')}
          />
          {metaTokenSet ? (
            <label className="flex items-center gap-2 text-caption">
              <input type="checkbox" name="clearMetaToken" />
              {t('adsControl.clearSecret')}
            </label>
          ) : null}
        </div>
      </div>
      <p className="text-body-sm" data-testid="ads-google-access">
        {googleAdsScope
          ? t('adsControl.googleAccessOk')
          : googleConnected
            ? t('adsControl.googleAccessMissing')
            : t('adsControl.googleNotConnected')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SaveButton pending={form.pending} />
        <Button type="button" variant="secondary" size="sm" onClick={test} disabled={busy}>
          {t('adsControl.test')}
        </Button>
        {!googleAdsScope && !mock ? (
          <Button type="button" variant="secondary" size="sm" onClick={connectGoogle}>
            {t('adsControl.connectGoogle')}
          </Button>
        ) : null}
      </div>
      {lastTest ? (
        <p className="text-caption text-text-muted">
          {t(lastTest.ok ? 'adsControl.lastTestOk' : 'adsControl.lastTestFailed', {
            at: lastTest.at,
          })}
        </p>
      ) : null}
      {testMsg ? (
        <p role="status" className="text-body-sm" data-testid="ads-test-result">
          {testMsg}
        </p>
      ) : null}
      <FormStatus message={form.message} />
    </form>
  );
}
