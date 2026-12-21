'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Act } from '@/components/admin/growth/segment-forms';
import { Button, Input } from '@/components/ui';
import { LIMITS, type EmailCopy } from '@/domain/growth/email-campaign';
import {
  approveEmailAction,
  generateEmailDraftAction,
  refreshEmailAction,
  saveEmailCopyAction,
  sendEmailTestAction,
} from '@/server/admin/email-actions';
import { textarea } from '@/components/admin/settings/form-kit';

const box = 'rounded-lg border border-border-subtle bg-surface p-4 md:p-5';

type Target = { campaignId: string; locale: string };

function Hidden({ campaignId, locale }: Target) {
  return (
    <>
      <input type="hidden" name="campaignId" value={campaignId} />
      <input type="hidden" name="locale" value={locale} />
    </>
  );
}

export function GenerateForm({
  target,
  skus,
  hasDraft,
}: {
  target: Target;
  skus: string;
  hasDraft: boolean;
}) {
  const t = useAdminT();
  const form = useSettingsForm(generateEmailDraftAction);
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-2xl flex-col gap-3`}
      data-testid="email-generate-form"
    >
      <h2 className="text-h5">{t('email.generateTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('email.generateHint')}</p>
      <Hidden {...target} />
      <Input label={t('email.skus')} name="skus" defaultValue={skus} hint={t('email.skusHint')} />
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" disabled={form.pending} data-testid="email-generate">
          {hasDraft ? t('email.regenerate') : t('email.generate')}
        </Button>
      </div>
    </form>
  );
}

export function CopyForm({
  target,
  copy,
  skus,
}: {
  target: Target;
  copy: EmailCopy;
  skus: string;
}) {
  const t = useAdminT();
  const form = useSettingsForm(saveEmailCopyAction);
  const variants = [0, 1, 2].map((i) => copy.subjects[i] ?? '');
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-2xl flex-col gap-3`}
      data-testid="email-copy-form"
    >
      <h2 className="text-h5">{t('email.editTitle')}</h2>
      <Hidden {...target} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-caption text-text-muted">
          {t('email.subjects', { max: LIMITS.subject })}
        </legend>
        {variants.map((s, i) => (
          <div key={i} className="flex items-end gap-2">
            <label
              className="flex items-center gap-1.5 pb-2 text-caption"
              title={t('email.useSubject')}
            >
              <input
                type="radio"
                name="subjectIndex"
                value={i}
                defaultChecked={i === copy.subjectIndex}
              />
              <span className="sr-only">{t('email.useSubject')}</span>
            </label>
            <div className="flex-1">
              <Input
                label={t('email.subjectN', { n: i + 1 })}
                name={`subject${i}`}
                defaultValue={s}
                error={i === copy.subjectIndex ? form.err('subject') : undefined}
              />
            </div>
          </div>
        ))}
      </fieldset>
      <Input
        label={t('email.preheader', { max: LIMITS.preheader })}
        name="preheader"
        defaultValue={copy.preheader}
        error={form.err('preheader')}
      />
      <Input
        label={t('email.headline')}
        name="headline"
        defaultValue={copy.headline}
        error={form.err('headline')}
      />
      <label className="flex flex-col gap-1 text-body-sm">
        {t('email.introField')}
        <textarea name="intro" rows={6} defaultValue={copy.intro} className={textarea} />
        {form.err('intro') ? (
          <span className="text-caption text-accent-clay-text">{form.err('intro')}</span>
        ) : null}
      </label>
      <Input label={t('email.cta')} name="cta" defaultValue={copy.cta} error={form.err('cta')} />
      <Input label={t('email.skus')} name="skus" defaultValue={skus} hint={t('email.skusHint')} />
      <FormStatus message={form.message} />
      <div>
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={form.pending}
          data-testid="email-save"
        >
          {t('email.save')}
        </Button>
      </div>
    </form>
  );
}

export function TestButton({ target }: { target: Target }) {
  const t = useAdminT();
  return (
    <Act
      action={sendEmailTestAction}
      fields={{ campaignId: target.campaignId, locale: target.locale }}
      label={t('email.testSend')}
      testid="email-test"
    />
  );
}

export function RefreshButton({ target }: { target: Target }) {
  const t = useAdminT();
  return (
    <Act
      action={refreshEmailAction}
      fields={{ campaignId: target.campaignId, locale: target.locale }}
      label={t('email.refresh')}
      testid="email-refresh"
    />
  );
}

export function ApproveForm({
  target,
  defaultAt,
  disabled,
}: {
  target: Target;
  defaultAt: string;
  disabled: boolean;
}) {
  const t = useAdminT();
  const form = useSettingsForm(approveEmailAction);
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-2xl flex-col gap-3`}
      data-testid="email-approve-form"
    >
      <h2 className="text-h5">{t('email.approveTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('email.approveHint')}</p>
      <Hidden {...target} />
      <Input
        label={t('email.approveAt')}
        name="at"
        type="datetime-local"
        defaultValue={defaultAt}
        error={form.err('at')}
      />
      <FormStatus message={form.message} />
      <div>
        <Button
          type="submit"
          size="sm"
          disabled={form.pending || disabled}
          data-testid="email-approve"
        >
          {t('email.approve')}
        </Button>
      </div>
    </form>
  );
}
