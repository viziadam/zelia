'use client';

import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input } from '@/components/ui';
import type { SettingsView } from '@/server/admin/settings';
import { deleteCabinAction, saveCabinAction } from '@/server/admin/settings-actions';
import { FormStatus, SettingsCard, useSettingsForm } from './form-kit';

type Cabin = { id: string | null; input: SettingsView['cabins'][number]['input'] };

function CabinRow({ cabin }: { cabin: Cabin }) {
  const t = useAdminT();
  const v = cabin.input;
  const { onSubmit, pending, message, err, start, router, setMessage } = useSettingsForm(
    (fd) => saveCabinAction(cabin.id, fd),
    { reset: cabin.id === null },
  );
  const [confirming, setConfirming] = useState(false);
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 border-t border-border-subtle pt-4 first:border-0 first:pt-0"
      aria-label={cabin.id ? `${v.airline} ${v.bagType}` : t('settings.cabin.add')}
      data-testid={cabin.id ? 'cabin-row' : 'cabin-new'}
    >
      <FormStatus message={message} />
      <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-7">
        <Input
          label={t('settings.cabin.airline')}
          name="airline"
          defaultValue={v.airline}
          error={err('airline')}
          required
          className="lg:col-span-2"
        />
        <Input
          label={t('settings.cabin.bagType')}
          name="bagType"
          defaultValue={v.bagType}
          error={err('bagType')}
          required
        />
        <Input
          label={t('settings.cabin.height')}
          name="heightCm"
          inputMode="decimal"
          defaultValue={v.heightCm}
          error={err('heightCm')}
          required
        />
        <Input
          label={t('settings.cabin.width')}
          name="widthCm"
          inputMode="decimal"
          defaultValue={v.widthCm}
          error={err('widthCm')}
          required
        />
        <Input
          label={t('settings.cabin.depth')}
          name="depthCm"
          inputMode="decimal"
          defaultValue={v.depthCm}
          error={err('depthCm')}
          required
        />
        <Input
          label={t('settings.cabin.weight')}
          name="weightKg"
          inputMode="decimal"
          defaultValue={v.weightKg}
          error={err('weightKg')}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Checkbox label={t('settings.cabin.enabled')} name="enabled" defaultChecked={v.enabled} />
        <Button type="submit" size="sm" loading={pending}>
          {cabin.id ? t('settings.save') : t('settings.cabin.add')}
        </Button>
        {cabin.id ? (
          confirming ? (
            <>
              <span className="text-body-sm">{t('settings.cabin.confirmDelete')}</span>
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={() =>
                  start(async () => {
                    await deleteCabinAction(cabin.id!);
                    setMessage({ tone: 'ok', text: t('settings.cabin.deleted') });
                    router.refresh();
                  })
                }
              >
                {t('settings.cabin.delete')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                {t('settings.cancel')}
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              {t('settings.cabin.delete')}
            </Button>
          )
        ) : null}
      </div>
    </form>
  );
}

export function CabinTable({ cabins }: { cabins: SettingsView['cabins'] }) {
  const t = useAdminT();
  return (
    <div className="flex flex-col gap-4">
      <SettingsCard title={t('settings.cabin.title')} hint={t('settings.cabin.hint')}>
        {cabins.map((c) => (
          <CabinRow key={c.id} cabin={{ id: c.id, input: c.input }} />
        ))}
      </SettingsCard>
      <SettingsCard title={t('settings.cabin.addTitle')}>
        <CabinRow
          cabin={{
            id: null,
            input: {
              airline: '',
              bagType: 'cabină',
              heightCm: '',
              widthCm: '',
              depthCm: '',
              weightKg: '',
              enabled: true,
            },
          }}
        />
      </SettingsCard>
    </div>
  );
}
