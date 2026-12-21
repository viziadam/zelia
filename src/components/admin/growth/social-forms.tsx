'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Act } from '@/components/admin/growth/segment-forms';
import {
  FormStatus,
  SaveButton,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import { VOICE_LOCALES } from '@/domain/growth/brand-voice';
import { PLATFORMS } from '@/domain/growth/social';
import {
  approvePostAction,
  deletePostAction,
  generatePostDraftsAction,
  refreshMetricsAction,
  savePostCaptionAction,
} from '@/server/admin/social-actions';

const select = 'h-10 rounded-md border border-border-control bg-surface px-2 text-body-sm';
const box = 'rounded-lg border border-border-subtle bg-surface p-4';

export function DraftForm({ campaigns }: { campaigns: { id: string; name: string }[] }) {
  const t = useAdminT();
  const form = useSettingsForm(generatePostDraftsAction, { reset: false });
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-3xl flex-col gap-3`}
      data-testid="social-draft-form"
    >
      <h2 className="text-h5">{t('social.newTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('social.newHint')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Input label={t('social.sku')} name="sku" error={form.err('sku')} />
        <label className="flex flex-col gap-1 text-body-sm">
          {t('social.locale')}
          <select name="locale" defaultValue="ro" className={select}>
            {VOICE_LOCALES.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-body-sm">
          {t('social.campaign')}
          <select name="campaignId" defaultValue="" className={select}>
            <option value="">{t('social.noCampaign')}</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-body-sm">{t('social.platforms')}</legend>
          <div className="flex gap-4">
            {PLATFORMS.map((p) => (
              <label key={p} className="flex items-center gap-2 text-body-sm">
                <input type="checkbox" name="platforms" value={p} defaultChecked />
                {t(`social.platform.${p}`)}
              </label>
            ))}
          </div>
          {form.err('platforms') ? (
            <span role="alert" className="text-caption text-accent-clay-text">
              {form.err('platforms')}
            </span>
          ) : null}
        </fieldset>
      </div>
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" loading={form.pending} data-testid="social-generate">
          {t('social.generate')}
        </Button>
      </div>
    </form>
  );
}

export function CaptionForm({ id, caption }: { id: string; caption: string }) {
  const t = useAdminT();
  const form = useSettingsForm(savePostCaptionAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1 text-body-sm">
        {t('social.caption')}
        <textarea
          name="caption"
          defaultValue={caption}
          rows={6}
          className={textarea}
          data-testid="social-caption"
        />
      </label>
      {form.err('caption') ? (
        <span role="alert" className="text-caption text-accent-clay-text">
          {form.err('caption')}
        </span>
      ) : null}
      <FormStatus message={form.message} />
      <div>
        <SaveButton pending={form.pending} />
      </div>
    </form>
  );
}

export function ApprovePostForm({
  id,
  defaultAt,
  disabled,
}: {
  id: string;
  defaultAt: string;
  disabled: boolean;
}) {
  const t = useAdminT();
  const form = useSettingsForm(approvePostAction);
  return (
    <form
      onSubmit={form.onSubmit}
      className="flex flex-col gap-2"
      data-testid="social-approve-form"
    >
      <input type="hidden" name="id" value={id} />
      <Input
        label={t('social.approveAt')}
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
          data-testid="social-approve"
        >
          {t('social.approve')}
        </Button>
      </div>
    </form>
  );
}

export function DeletePost({ id }: { id: string }) {
  const t = useAdminT();
  return (
    <Act
      action={deletePostAction}
      fields={{ id }}
      label={t('social.delete')}
      testid="social-delete"
    />
  );
}

export function RefreshMetrics() {
  const t = useAdminT();
  return <Act action={refreshMetricsAction} fields={{}} label={t('social.refresh')} />;
}
