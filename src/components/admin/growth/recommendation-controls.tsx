'use client';

import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, textarea, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import {
  approveAllLowRiskAction,
  approveRecommendationAction,
  measureRecommendationAction,
  rejectRecommendationAction,
  retryRecommendationAction,
  revertRecommendationAction,
} from '@/server/admin/recommendation-actions';

/** Approve (and apply), optionally after editing the proposed text. */
export function ApproveControls({ id, text }: { id: string; text: string | null }) {
  const t = useAdminT();
  const quick = useSettingsForm(approveRecommendationAction);
  const edit = useSettingsForm(approveRecommendationAction);
  return (
    <div className="flex flex-col gap-2">
      <FormStatus message={quick.message ?? edit.message} />
      <div className="flex flex-wrap items-start gap-3">
        <form onSubmit={quick.onSubmit}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" size="sm" disabled={quick.pending} data-testid="rec-approve">
            {t('reco.approve')}
          </Button>
        </form>
        {text !== null ? (
          <details className="min-w-64 flex-1">
            <summary className="cursor-pointer text-body-sm underline">{t('reco.edit')}</summary>
            <form onSubmit={edit.onSubmit} className="mt-2 flex flex-col gap-2">
              <input type="hidden" name="id" value={id} />
              <label htmlFor={`text-${id}`} className="sr-only">
                {t('reco.proposedText')}
              </label>
              <textarea
                id={`text-${id}`}
                name="text"
                rows={3}
                defaultValue={text}
                className={textarea}
              />
              <div>
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  disabled={edit.pending}
                  data-testid="rec-edit-approve"
                >
                  {t('reco.editApprove')}
                </Button>
              </div>
            </form>
          </details>
        ) : null}
      </div>
    </div>
  );
}

export function RejectControls({ id }: { id: string }) {
  const t = useAdminT();
  const form = useSettingsForm(rejectRecommendationAction);
  return (
    <details>
      <summary className="cursor-pointer text-body-sm underline">{t('reco.reject')}</summary>
      <form onSubmit={form.onSubmit} className="mt-2 flex max-w-md flex-col gap-2">
        <FormStatus message={form.message} />
        <input type="hidden" name="id" value={id} />
        <Input label={t('reco.rejectReason')} name="reason" required />
        <div>
          <Button type="submit" size="sm" variant="secondary" disabled={form.pending}>
            {t('reco.rejectConfirm')}
          </Button>
        </div>
      </form>
    </details>
  );
}

export function RevertControl({ id }: { id: string }) {
  const t = useAdminT();
  const form = useSettingsForm(revertRecommendationAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <FormStatus message={form.message} />
      <input type="hidden" name="id" value={id} />
      <div>
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={form.pending}
          data-testid="rec-revert"
        >
          {t('reco.revert')}
        </Button>
      </div>
    </form>
  );
}

export function MeasureControl({ id }: { id: string }) {
  const t = useAdminT();
  const form = useSettingsForm(measureRecommendationAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <FormStatus message={form.message} />
      <input type="hidden" name="id" value={id} />
      <div>
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={form.pending}
          data-testid="rec-measure"
        >
          {t('reco.measureNow')}
        </Button>
      </div>
    </form>
  );
}

export function RetryControl({ id }: { id: string }) {
  const t = useAdminT();
  const form = useSettingsForm(retryRecommendationAction);
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <FormStatus message={form.message} />
      <input type="hidden" name="id" value={id} />
      <div>
        <Button type="submit" size="sm" disabled={form.pending}>
          {t('reco.retry')}
        </Button>
      </div>
    </form>
  );
}

export function BulkApprove({ count }: { count: number }) {
  const t = useAdminT();
  const form = useSettingsForm(async () => approveAllLowRiskAction());
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-2">
      <FormStatus message={form.message} />
      <div>
        <Button
          type="submit"
          variant="secondary"
          disabled={form.pending || count === 0}
          data-testid="rec-bulk"
        >
          {t('reco.bulk', { count })}
        </Button>
      </div>
    </form>
  );
}
