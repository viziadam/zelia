'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, textarea, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import {
  approveTranslationDraftAction,
  rejectTranslationDraftAction,
  requestTranslationsAction,
} from '@/server/admin/translation-draft-actions';

/** "Ask Claude for the missing product translations": one batch (half price) or at once (a few products). */
export function RequestTranslations({ missing }: { missing: number }) {
  const t = useAdminT();
  const batch = useSettingsForm(requestTranslationsAction);
  const now = useSettingsForm(requestTranslationsAction);
  if (missing === 0)
    return (
      <p className="text-body-sm text-text-muted" data-testid="translations-ai-none">
        {t('translations.ai.nothingMissing')}
      </p>
    );
  return (
    <div className="flex flex-col gap-2" data-testid="translations-ai">
      <FormStatus message={batch.message ?? now.message} />
      <div className="flex flex-wrap gap-3">
        <form onSubmit={batch.onSubmit}>
          <input type="hidden" name="mode" value="batch" />
          <Button
            type="submit"
            size="sm"
            disabled={batch.pending}
            data-testid="translations-request-batch"
          >
            {t('translations.ai.requestBatch', { count: missing })}
          </Button>
        </form>
        <form onSubmit={now.onSubmit}>
          <input type="hidden" name="mode" value="now" />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={now.pending}
            data-testid="translations-request-now"
          >
            {t('translations.ai.requestNow')}
          </Button>
        </form>
      </div>
    </div>
  );
}

export type DraftFields = {
  id: string;
  name: string;
  descriptionShort: string | null;
  descriptionLong: string | null;
  hasShort: boolean;
  hasLong: boolean;
  canDecide: boolean;
};

/** The reviewer's form: the translation is editable, approving publishes it, rejecting drops it. */
export function DraftReview(d: DraftFields) {
  const t = useAdminT();
  const approve = useSettingsForm(approveTranslationDraftAction);
  const reject = useSettingsForm(rejectTranslationDraftAction);
  return (
    <div className="flex flex-col gap-3">
      <FormStatus message={approve.message ?? reject.message} />
      <form onSubmit={approve.onSubmit} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={d.id} />
        <Input
          label={t('translations.ai.name')}
          name="name"
          defaultValue={d.name}
          required
          disabled={!d.canDecide}
        />
        {d.hasShort ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={`short-${d.id}`} className="text-body-sm font-medium">
              {t('translations.ai.short')}
            </label>
            <textarea
              id={`short-${d.id}`}
              name="descriptionShort"
              rows={3}
              defaultValue={d.descriptionShort ?? ''}
              className={textarea}
              disabled={!d.canDecide}
            />
          </div>
        ) : null}
        {d.hasLong ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={`long-${d.id}`} className="text-body-sm font-medium">
              {t('translations.ai.long')}
            </label>
            <textarea
              id={`long-${d.id}`}
              name="descriptionLong"
              rows={8}
              defaultValue={d.descriptionLong ?? ''}
              className={textarea + ' font-mono'}
              disabled={!d.canDecide}
            />
          </div>
        ) : null}
        {d.canDecide ? (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="sm" disabled={approve.pending} data-testid="draft-approve">
              {t('translations.ai.approve')}
            </Button>
          </div>
        ) : null}
      </form>
      {d.canDecide ? (
        <form onSubmit={reject.onSubmit}>
          <input type="hidden" name="id" value={d.id} />
          <Button
            type="submit"
            size="sm"
            variant="ghost"
            disabled={reject.pending}
            data-testid="draft-reject"
          >
            {t('translations.ai.reject')}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
