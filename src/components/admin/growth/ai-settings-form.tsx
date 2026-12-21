'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Input, Select } from '@/components/ui';
import { AI_TASKS, type AiRoute, type AiTask, type PriceTable } from '@/domain/growth/ai-cost';
import { EFFORT_CHOICES } from '@/domain/growth/ai-settings-form';
import { saveAiSettingsAction } from '@/server/admin/ai-actions';

const usd = (micro: number) => String(micro / 1_000_000);

export function AiSettingsForm({
  budgetMicro,
  batchDiscountPercent,
  routes,
  prices,
}: {
  budgetMicro: number;
  batchDiscountPercent: number;
  routes: Record<AiTask, AiRoute>;
  prices: PriceTable;
}) {
  const t = useAdminT();
  const form = useSettingsForm(saveAiSettingsAction);
  const models = Object.keys(prices);
  const cell = 'px-2 py-1.5 align-top';
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-4" data-testid="ai-settings-form">
      <FormStatus message={form.message} />
      <SettingsCard title={t('ai.settings.title')} hint={t('ai.settings.hint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('ai.settings.budget')}
            name="budgetUsd"
            inputMode="decimal"
            defaultValue={usd(budgetMicro)}
            hint={t('ai.settings.budgetHint')}
            error={form.err('budgetUsd')}
          />
          <Input
            label={t('ai.settings.discount')}
            name="batchDiscount"
            inputMode="numeric"
            defaultValue={String(batchDiscountPercent)}
            hint={t('ai.settings.discountHint')}
            error={form.err('batchDiscount')}
          />
        </div>

        <h3 className="text-h6">{t('ai.settings.routes')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-body-sm">
            <thead className="text-caption text-text-muted">
              <tr>
                <th className={cell}>{t('ai.settings.route.task')}</th>
                <th className={cell}>{t('ai.settings.route.model')}</th>
                <th className={cell}>{t('ai.settings.route.effort')}</th>
                <th className={cell}>{t('ai.settings.route.mode')}</th>
                <th className={cell}>{t('ai.settings.route.maxTokens')}</th>
              </tr>
            </thead>
            <tbody>
              {AI_TASKS.map((task) => {
                const r = routes[task];
                return (
                  <tr
                    key={task}
                    className="border-t border-border-subtle"
                    data-testid={`route-${task}`}
                  >
                    <th scope="row" className={`${cell} font-normal`}>
                      {t(`ai.task.${task}`)}
                    </th>
                    <td className={cell}>
                      <Select
                        hideLabel
                        label={`${t(`ai.task.${task}`)}: ${t('ai.settings.route.model')}`}
                        name={`route.${task}.model`}
                        defaultValue={r.model}
                        error={form.err(`route.${task}.model`)}
                      >
                        {models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className={cell}>
                      <Select
                        hideLabel
                        label={`${t(`ai.task.${task}`)}: ${t('ai.settings.route.effort')}`}
                        name={`route.${task}.effort`}
                        defaultValue={r.effort}
                        error={form.err(`route.${task}.effort`)}
                      >
                        {EFFORT_CHOICES.map((e) => (
                          <option key={e} value={e}>
                            {e}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className={cell}>
                      <Select
                        hideLabel
                        label={`${t(`ai.task.${task}`)}: ${t('ai.settings.route.mode')}`}
                        name={`route.${task}.mode`}
                        defaultValue={r.mode}
                        error={form.err(`route.${task}.mode`)}
                      >
                        <option value="batch">{t('ai.settings.route.mode_batch')}</option>
                        <option value="sync">{t('ai.settings.route.mode_sync')}</option>
                      </Select>
                    </td>
                    <td className={cell}>
                      <Input
                        hideLabel
                        label={`${t(`ai.task.${task}`)}: ${t('ai.settings.route.maxTokens')}`}
                        name={`route.${task}.maxTokens`}
                        inputMode="numeric"
                        defaultValue={String(r.maxTokens)}
                        error={form.err(`route.${task}.maxTokens`)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <h3 className="text-h6">{t('ai.settings.prices')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-body-sm">
            <thead className="text-caption text-text-muted">
              <tr>
                <th className={cell}>{t('ai.settings.price.model')}</th>
                {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
                  <th key={k} className={cell}>
                    {t(`ai.settings.price.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {models.map((m) => (
                <tr key={m} className="border-t border-border-subtle" data-testid={`price-${m}`}>
                  <th scope="row" className={`${cell} font-normal`}>
                    {m}
                  </th>
                  {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
                    <td key={k} className={cell}>
                      <Input
                        hideLabel
                        label={`${m}: ${t(`ai.settings.price.${k}`)}`}
                        name={`price.${m}.${k}`}
                        inputMode="decimal"
                        defaultValue={usd(prices[m]![k])}
                        error={form.err(`price.${m}.${k}`)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <SaveButton pending={form.pending} />
        </div>
      </SettingsCard>
    </form>
  );
}
