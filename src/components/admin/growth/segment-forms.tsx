'use client';

import type { ReactNode } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import { CAMPAIGN_CHANNELS, CAMPAIGN_GOALS, type CampaignStatus } from '@/domain/growth/campaign';
import { RFM_GROUPS, SEGMENT_SOURCES } from '@/domain/growth/segments';
import type { SettingsState } from '@/server/admin/settings-actions';
import {
  createCampaignAction,
  createSegmentAction,
  deleteCampaignAction,
  deleteSegmentAction,
  moveCampaignAction,
  previewSegmentAction,
  saveSoftOptInAction,
  snapshotSegmentAction,
} from '@/server/admin/segment-actions';

const select = 'h-10 rounded-md border border-border-control bg-surface px-2 text-body-sm';
const box = 'rounded-lg border border-border-subtle bg-surface p-4';

/** A one-button form that posts hidden fields to an action. */
export function Act({
  action,
  fields,
  label,
  testid,
  variant = 'secondary',
}: {
  action: (fd: FormData) => Promise<SettingsState>;
  fields: Record<string, string>;
  label: ReactNode;
  testid?: string;
  variant?: 'primary' | 'secondary';
}) {
  const form = useSettingsForm(action);
  return (
    <form onSubmit={form.onSubmit} className="inline-flex flex-col gap-1">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Button
        type="submit"
        size="sm"
        variant={variant}
        disabled={form.pending}
        data-testid={testid}
      >
        {label}
      </Button>
      <FormStatus message={form.message} />
    </form>
  );
}

export function SegmentForm({ categories }: { categories: { id: string; name: string }[] }) {
  const t = useAdminT();
  const form = useSettingsForm(createSegmentAction, { reset: true });
  const preview = () => {
    const el = document.querySelector<HTMLFormElement>('[data-testid="seg-form"]');
    if (!el) return;
    const data = new FormData(el);
    form.setMessage(null);
    form.start(async () => {
      const r = await previewSegmentAction(data);
      form.setMessage(
        r.ok
          ? { tone: 'ok', text: r.message ?? '' }
          : { tone: 'error', text: t('settings.hasErrors') },
      );
    });
  };
  return (
    <details className={box} open>
      <summary className="cursor-pointer text-body-sm font-semibold">{t('seg.newTitle')}</summary>
      <form
        onSubmit={form.onSubmit}
        className="mt-3 flex max-w-2xl flex-col gap-3"
        data-testid="seg-form"
      >
        <Input label={t('seg.name')} name="name" required error={form.err('name')} />
        <label className="flex flex-col gap-1 text-body-sm">
          {t('seg.source')}
          <select name="source" className={select} defaultValue="all">
            {SEGMENT_SOURCES.map((s) => (
              <option key={s} value={s}>
                {t(`seg.sourceOption.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-wrap gap-4 text-body-sm">
          <legend className="mb-1 text-caption text-text-muted">{t('seg.locales')}</legend>
          {(['ro', 'hu', 'en'] as const).map((l) => (
            <label key={l} className="flex items-center gap-1.5">
              <input type="checkbox" name="locales" value={l} /> {l.toUpperCase()}
            </label>
          ))}
        </fieldset>
        {categories.length ? (
          <label className="flex flex-col gap-1 text-body-sm">
            {t('seg.categories')}
            <select
              name="categoryIds"
              multiple
              size={Math.min(5, categories.length)}
              className={select + ' h-auto'}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Input
            label={t('seg.within')}
            name="lastOrderWithinDays"
            inputMode="numeric"
            error={form.err('lastOrderWithinDays')}
          />
          <Input
            label={t('seg.older')}
            name="lastOrderOlderThanDays"
            inputMode="numeric"
            error={form.err('lastOrderOlderThanDays')}
          />
          <Input
            label={t('seg.minOrders')}
            name="minOrders"
            inputMode="numeric"
            error={form.err('minOrders')}
          />
          <Input
            label={t('seg.minTotal')}
            name="minTotal"
            inputMode="decimal"
            error={form.err('minTotal')}
          />
        </div>
        <label className="flex flex-col gap-1 text-body-sm">
          {t('seg.rfm')}
          <select name="rfm" className={select} defaultValue="">
            <option value="">{t('seg.rfmAny')}</option>
            {RFM_GROUPS.map((g) => (
              <option key={g} value={g}>
                {t(`seg.rfmOption.${g}`)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-caption text-text-muted">{t('seg.consentNote')}</p>
        <FormStatus message={form.message} />
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={preview}
            disabled={form.pending}
            data-testid="seg-preview"
          >
            {t('seg.previewButton')}
          </Button>
          <Button type="submit" size="sm" disabled={form.pending} data-testid="seg-save">
            {t('seg.save')}
          </Button>
        </div>
      </form>
    </details>
  );
}

export const SegmentRowActions = ({ id }: { id: string }) => {
  const t = useAdminT();
  return (
    <div className="flex flex-wrap gap-2">
      <Act
        action={snapshotSegmentAction}
        fields={{ id }}
        label={t('seg.snapshot')}
        testid="seg-snapshot"
      />
      <Act
        action={deleteSegmentAction}
        fields={{ id }}
        label={t('seg.delete')}
        testid="seg-delete"
      />
    </div>
  );
};

export function SoftOptInForm({ enabled, maxMonths }: { enabled: boolean; maxMonths: number }) {
  const t = useAdminT();
  const form = useSettingsForm(saveSoftOptInAction);
  return (
    <form onSubmit={form.onSubmit} className={`${box} flex max-w-2xl flex-col gap-2`}>
      <h2 className="text-h5">{t('seg.softTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('seg.softHint')}</p>
      <label className="flex items-center gap-2 text-body-sm">
        <input type="checkbox" name="enabled" defaultChecked={enabled} data-testid="seg-soft" />
        {t('seg.softEnable')}
      </label>
      <Input
        label={t('seg.softMonths')}
        name="maxMonths"
        defaultValue={String(maxMonths)}
        inputMode="numeric"
        error={form.err('maxMonths')}
      />
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" variant="secondary" disabled={form.pending}>
          {t('settings.save')}
        </Button>
      </div>
    </form>
  );
}

export function CampaignForm(props: {
  segments: { id: string; name: string }[];
  coupons: { id: string; code: string }[];
  promotions: { id: string; name: string }[];
  defaultDate: string;
}) {
  const t = useAdminT();
  const form = useSettingsForm(createCampaignAction, { reset: true });
  return (
    <details className={box} open>
      <summary className="cursor-pointer text-body-sm font-semibold">{t('camp.newTitle')}</summary>
      <form
        onSubmit={form.onSubmit}
        className="mt-3 flex max-w-2xl flex-col gap-3"
        data-testid="camp-form"
      >
        <Input label={t('camp.name')} name="name" required error={form.err('name')} />
        <label className="flex flex-col gap-1 text-body-sm">
          {t('camp.goal')}
          <select name="goal" className={select} defaultValue="sales">
            {CAMPAIGN_GOALS.map((g) => (
              <option key={g} value={g}>
                {t(`camp.goalOption.${g}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-3">
          <Input
            label={t('camp.start')}
            name="startAt"
            type="date"
            defaultValue={props.defaultDate}
            required
            error={form.err('startAt')}
          />
          <Input
            label={t('camp.end')}
            name="endAt"
            type="date"
            defaultValue={props.defaultDate}
            required
            error={form.err('endAt')}
          />
          <Input
            label={t('camp.budget')}
            name="budget"
            inputMode="decimal"
            error={form.err('budget')}
          />
        </div>
        <fieldset className="flex flex-wrap gap-4 text-body-sm">
          <legend className="mb-1 text-caption text-text-muted">{t('camp.channels')}</legend>
          {CAMPAIGN_CHANNELS.map((c) => (
            <label key={c} className="flex items-center gap-1.5">
              <input type="checkbox" name="channels" value={c} defaultChecked={c === 'email'} />{' '}
              {t(`camp.channel.${c}`)}
            </label>
          ))}
          {form.err('channels') ? (
            <span className="text-caption text-danger">{form.err('channels')}</span>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-body-sm">
            {t('camp.segment')}
            <select name="segmentId" className={select} defaultValue="">
              <option value="">–</option>
              {props.segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-body-sm">
            {t('camp.coupon')}
            <select name="couponId" className={select} defaultValue="">
              <option value="">–</option>
              {props.coupons.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-body-sm">
            {t('camp.promotion')}
            <select name="promotionId" className={select} defaultValue="">
              <option value="">–</option>
              {props.promotions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <FormStatus message={form.message} />
        <div>
          <Button type="submit" size="sm" disabled={form.pending} data-testid="camp-save">
            {t('camp.save')}
          </Button>
        </div>
      </form>
    </details>
  );
}

export function CampaignActions({
  id,
  next,
  deletable,
}: {
  id: string;
  next: readonly CampaignStatus[];
  deletable: boolean;
}) {
  const t = useAdminT();
  return (
    <div className="flex flex-wrap gap-2">
      {next.map((s) => (
        <Act
          key={s}
          action={moveCampaignAction}
          fields={{ id, to: s }}
          label={t(`camp.move.${s}`)}
          testid={`camp-move-${s}`}
        />
      ))}
      {deletable ? (
        <Act
          action={deleteCampaignAction}
          fields={{ id }}
          label={t('camp.delete')}
          testid="camp-delete"
        />
      ) : null}
    </div>
  );
}
