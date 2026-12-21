'use client';

import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Act } from '@/components/admin/growth/segment-forms';
import {
  FormStatus,
  SaveButton,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import {
  AD_PLATFORMS,
  formatKeyword,
  moneyDecimal,
  toLines,
  type AdStructure,
} from '@/domain/growth/ads';
import { VOICE_LOCALES } from '@/domain/growth/brand-voice';
import {
  approveProposalAction,
  generateProposalAction,
  rejectProposalAction,
  saveProposalAction,
} from '@/server/admin/ads-actions';

const select = 'h-10 rounded-md border border-border-control bg-surface px-2 text-body-sm';
const box = 'rounded-lg border border-border-subtle bg-surface p-4';

export function GenerateAdForm({
  campaigns,
  categories,
}: {
  campaigns: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}) {
  const t = useAdminT();
  const form = useSettingsForm(generateProposalAction, { reset: false });
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-3xl flex-col gap-3`}
      data-testid="ads-generate-form"
    >
      <h2 className="text-h5">{t('ads.newTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('ads.newHint')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-body-sm">
          {t('ads.platform')}
          <select name="platform" defaultValue="google_search" className={select}>
            {AD_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {t(`ads.platforms.${p}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-body-sm">
          {t('ads.locale')}
          <select name="locale" defaultValue="ro" className={select}>
            {VOICE_LOCALES.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-body-sm">
          {t('ads.campaign')}
          <select name="campaignId" defaultValue="" className={select}>
            <option value="">{t('ads.noCampaign')}</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <Input
          label={t('ads.budget')}
          name="budget"
          defaultValue="50"
          inputMode="decimal"
          error={form.err('budget')}
        />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-body-sm">{t('ads.categories')}</legend>
        <div className="flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
          {categories.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-body-sm">
              <input type="checkbox" name="categoryIds" value={c.id} />
              {c.name}
            </label>
          ))}
        </div>
        {form.err('categoryIds') ? (
          <span role="alert" className="text-caption text-accent-clay-text">
            {form.err('categoryIds')}
          </span>
        ) : null}
      </fieldset>
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" loading={form.pending} data-testid="ads-generate">
          {t('ads.generate')}
        </Button>
      </div>
    </form>
  );
}

function Lines({
  name,
  label,
  value,
  rows,
  hint,
}: {
  name: string;
  label: string;
  value: string[];
  rows: number;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-body-sm">
      {label}
      <textarea name={name} defaultValue={toLines(value)} rows={rows} className={textarea} />
      {hint ? <span className="text-caption text-text-muted">{hint}</span> : null}
    </label>
  );
}

/** The edit form of a draft: one block per kind of proposal, lists as one text per line. */
export function EditAdForm({ id, structure: s }: { id: string; structure: AdStructure }) {
  const t = useAdminT();
  const form = useSettingsForm(saveProposalAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-4" data-testid="ads-edit-form">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-4 md:grid-cols-2">
        <Input label={t('ads.name')} name="name" defaultValue={s.campaignName} />
        <Input
          label={t('ads.budget')}
          name="budget"
          defaultValue={moneyDecimal(s.dailyBudgetBani)}
          inputMode="decimal"
          error={form.err('budget')}
        />
      </div>
      {s.kind === 'google_search' ? (
        <>
          {s.groups.map((g, i) => (
            <fieldset key={i} className={`${box} flex flex-col gap-3`}>
              <legend className="px-1 text-body-sm font-medium">
                {t('ads.group', { n: i + 1 })}
              </legend>
              <Input label={t('ads.groupName')} name={`g${i}.name`} defaultValue={g.name} />
              <Lines
                name={`g${i}.keywords`}
                label={t('ads.keywords')}
                value={g.keywords.map(formatKeyword)}
                rows={5}
                hint={t('ads.keywordsHint')}
              />
              <Lines
                name={`g${i}.headlines`}
                label={t('ads.headlines')}
                value={g.headlines}
                rows={8}
                hint={t('ads.headlinesHint')}
              />
              <Lines
                name={`g${i}.descriptions`}
                label={t('ads.descriptions')}
                value={g.descriptions}
                rows={3}
                hint={t('ads.descriptionsHint')}
              />
            </fieldset>
          ))}
          <Lines
            name="negatives"
            label={t('ads.negatives')}
            value={s.negatives}
            rows={5}
            hint={t('ads.negativesHint')}
          />
        </>
      ) : null}
      {s.kind === 'google_pmax' ? (
        <>
          <Input label={t('ads.businessName')} name="businessName" defaultValue={s.businessName} />
          <Lines
            name="headlines"
            label={t('ads.headlines')}
            value={s.headlines}
            rows={8}
            hint={t('ads.headlinesHint')}
          />
          <Lines
            name="longHeadlines"
            label={t('ads.longHeadlines')}
            value={s.longHeadlines}
            rows={3}
            hint={t('ads.longHeadlinesHint')}
          />
          <Lines
            name="descriptions"
            label={t('ads.descriptions')}
            value={s.descriptions}
            rows={4}
            hint={t('ads.pmaxDescriptionsHint')}
          />
          <Lines
            name="themes"
            label={t('ads.themes')}
            value={s.searchThemes}
            rows={4}
            hint={t('ads.themesHint')}
          />
        </>
      ) : null}
      {s.kind === 'meta' ? (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="flex flex-col gap-1 text-body-sm">
              {t('ads.objective')}
              <select name="objective" defaultValue={s.objective} className={select}>
                <option value="sales">{t('ads.objectives.sales')}</option>
                <option value="traffic">{t('ads.objectives.traffic')}</option>
              </select>
            </label>
            <Input
              label={t('ads.ageMin')}
              name="ageMin"
              type="number"
              defaultValue={String(s.audience.ageMin)}
            />
            <Input
              label={t('ads.ageMax')}
              name="ageMax"
              type="number"
              defaultValue={String(s.audience.ageMax)}
            />
          </div>
          {s.ads.map((a, i) => (
            <fieldset key={i} className={`${box} flex flex-col gap-3`}>
              <legend className="px-1 text-body-sm font-medium">{t('ads.ad', { n: i + 1 })}</legend>
              <label className="flex flex-col gap-1 text-body-sm">
                {t('ads.primaryText')}
                <textarea
                  name={`a${i}.primaryText`}
                  defaultValue={a.primaryText}
                  rows={3}
                  className={textarea}
                />
                <span className="text-caption text-text-muted">{t('ads.primaryTextHint')}</span>
              </label>
              <Input label={t('ads.headline')} name={`a${i}.headline`} defaultValue={a.headline} />
              <Input
                label={t('ads.description')}
                name={`a${i}.description`}
                defaultValue={a.description}
              />
            </fieldset>
          ))}
        </>
      ) : null}
      <FormStatus message={form.message} />
      <div>
        <SaveButton pending={form.pending} />
      </div>
    </form>
  );
}

export function ApproveAd({ id }: { id: string }) {
  const t = useAdminT();
  return (
    <Act
      action={approveProposalAction}
      fields={{ id }}
      label={t('ads.approve')}
      testid="ads-approve"
      variant="primary"
    />
  );
}

export function RejectAd({ id }: { id: string }) {
  const t = useAdminT();
  return (
    <Act
      action={rejectProposalAction}
      fields={{ id }}
      label={t('ads.reject')}
      testid="ads-reject"
    />
  );
}

/** A block of text to paste into the platform, with a copy button. */
export function CopyBlock({ label, lines }: { label: string; lines: string[] }) {
  const t = useAdminT();
  const [copied, setCopied] = useState(false);
  const text = lines.join('\n');
  return (
    <div className="flex flex-col gap-1" data-testid="ads-copy-block">
      <div className="flex items-center justify-between gap-2">
        <span className="text-body-sm font-medium">{label}</span>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* the text stays selectable in the box below */
            }
          }}
        >
          {copied ? t('ads.copied') : t('ads.copy')}
        </Button>
      </div>
      <textarea
        readOnly
        value={text}
        rows={Math.min(Math.max(lines.length, 2), 10)}
        className={textarea}
      />
    </div>
  );
}
