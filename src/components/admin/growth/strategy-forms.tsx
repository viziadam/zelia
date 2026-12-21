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
import type { StrategyPlan } from '@/domain/growth/strategy';
import {
  approvePlanAction,
  generatePlanAction,
  rejectPlanAction,
  saveMonthlyPlanAction,
  savePlanEditsAction,
} from '@/server/admin/strategy-actions';

const box = 'rounded-lg border border-border-subtle bg-surface p-4';

export function GenerateForm({ defaultMonth }: { defaultMonth: string }) {
  const t = useAdminT();
  const form = useSettingsForm(generatePlanAction, { reset: false });
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-3xl flex-col gap-3`}
      data-testid="plan-generate-form"
    >
      <h2 className="text-h5">{t('plan.newTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('plan.newHint')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Input
          label={t('plan.month')}
          name="month"
          type="month"
          defaultValue={defaultMonth}
          error={form.err('month')}
        />
        <Input
          label={t('plan.budget')}
          name="budget"
          inputMode="numeric"
          hint={t('plan.budgetHint')}
          error={form.err('budget')}
        />
      </div>
      <label className="flex flex-col gap-1 text-body-sm">
        {t('plan.offer')}
        <textarea name="offer" rows={3} maxLength={500} className={textarea} />
      </label>
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" loading={form.pending} data-testid="plan-generate">
          {t('plan.generate')}
        </Button>
      </div>
    </form>
  );
}

export function PlanEditForm({
  id,
  campaigns,
  budgetRon,
}: {
  id: string;
  campaigns: StrategyPlan['campaigns'];
  budgetRon: number;
}) {
  const t = useAdminT();
  const form = useSettingsForm(savePlanEditsAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-3" data-testid="plan-edit-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="count" value={campaigns.length} />
      <ul className="flex flex-col gap-3">
        {campaigns.map((c, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-md border border-border-subtle p-3">
            <label className="flex items-center gap-2 text-body-sm">
              <input type="checkbox" name={`include_${i}`} defaultChecked />
              {t('plan.include')}
            </label>
            <div className="grid gap-3 md:grid-cols-4">
              <Input label={t('plan.campName')} name={`name_${i}`} defaultValue={c.name} />
              <Input
                label={t('plan.campStart')}
                name={`startAt_${i}`}
                type="date"
                defaultValue={c.startAt}
              />
              <Input
                label={t('plan.campEnd')}
                name={`endAt_${i}`}
                type="date"
                defaultValue={c.endAt}
              />
              <Input
                label={t('plan.campBudget')}
                name={`budget_${i}`}
                inputMode="numeric"
                defaultValue={String(c.budgetRon)}
                error={form.err(`budget_${i}`)}
              />
            </div>
            <p className="text-caption text-text-muted">
              {t(`camp.goalOption.${c.goal}`)} ·{' '}
              {c.channels.map((ch) => t(`camp.channel.${ch}`)).join(', ')}
              {c.rationale ? ` · ${c.rationale}` : ''}
            </p>
          </li>
        ))}
      </ul>
      <Input
        label={t('plan.totalBudget')}
        name="budget"
        inputMode="numeric"
        defaultValue={String(budgetRon)}
        error={form.err('budget')}
      />
      <FormStatus message={form.message} />
      <SaveButton pending={form.pending} />
    </form>
  );
}

export function ApprovePlan({ id, disabled }: { id: string; disabled: boolean }) {
  const t = useAdminT();
  const form = useSettingsForm(approvePlanAction);
  return (
    <form onSubmit={form.onSubmit} className="inline-flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        size="sm"
        disabled={form.pending || disabled}
        data-testid="plan-approve"
      >
        {t('plan.approve')}
      </Button>
      <FormStatus message={form.message} />
    </form>
  );
}

export function RejectPlan({ id }: { id: string }) {
  const t = useAdminT();
  return (
    <Act action={rejectPlanAction} fields={{ id }} label={t('plan.reject')} testid="plan-reject" />
  );
}

export function MonthlyForm({ enabled, owner }: { enabled: boolean; owner: boolean }) {
  const t = useAdminT();
  const form = useSettingsForm(saveMonthlyPlanAction);
  return (
    <form onSubmit={form.onSubmit} className={`${box} flex max-w-2xl flex-col gap-2`}>
      <h2 className="text-h5">{t('plan.monthlyTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('plan.monthlyHint')}</p>
      <label className="flex items-center gap-2 text-body-sm">
        <input type="checkbox" name="enabled" defaultChecked={enabled} disabled={!owner} />
        {t('plan.monthlyEnable')}
      </label>
      <FormStatus message={form.message} />
      {owner ? (
        <SaveButton pending={form.pending} />
      ) : (
        <p className="text-caption text-text-muted">{t('plan.ownerOnly')}</p>
      )}
    </form>
  );
}
