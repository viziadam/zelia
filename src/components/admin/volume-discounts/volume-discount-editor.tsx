'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Checkbox, Input } from '@/components/ui';
import { MAX_TIERS, type TierFormRow } from '@/domain/volume-discount';
import { saveVolumeTiersAction } from '@/server/admin/volume-discounts-actions';

/** Tiers as one editable table; the rows travel to the server as a single JSON field. */
export function VolumeDiscountEditor({ initial }: { initial: TierFormRow[] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveVolumeTiersAction);
  const [rows, setRows] = useState<TierFormRow[]>(initial);
  const set = (i: number, patch: Partial<TierFormRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('volumeDiscounts.title')}
    >
      <h1 className="text-h3">{t('volumeDiscounts.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('volumeDiscounts.intro')}</p>
      <FormStatus message={message} />
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <SettingsCard title={t('volumeDiscounts.tiers')} hint={t('volumeDiscounts.tiersHint')}>
        {rows.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('volumeDiscounts.empty')}</p>
        ) : null}
        <ul className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li
              key={i}
              className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto_auto]"
              data-testid="tier-row"
            >
              <Input
                label={t('volumeDiscounts.minCart')}
                inputMode="decimal"
                value={r.minCart}
                onChange={(e) => set(i, { minCart: e.target.value })}
                error={err(`minCart.${i}`)}
              />
              <Input
                label={t('volumeDiscounts.percent')}
                inputMode="decimal"
                value={r.percent}
                onChange={(e) => set(i, { percent: e.target.value })}
                error={err(`percent.${i}`)}
              />
              <Checkbox
                label={t('volumeDiscounts.enabled')}
                checked={r.enabled}
                onChange={(e) => set(i, { enabled: e.target.checked })}
              />
              <Button
                type="button"
                variant="ghost"
                aria-label={t('volumeDiscounts.removeRow')}
                onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
        <div>
          <Button
            type="button"
            variant="secondary"
            disabled={rows.length >= MAX_TIERS}
            onClick={() => setRows((rs) => [...rs, { minCart: '', percent: '', enabled: true }])}
          >
            <Plus aria-hidden className="size-4" /> {t('volumeDiscounts.addRow')}
          </Button>
        </div>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
