'use client';

import { useState } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Input, Select } from '@/components/ui';
import type { SettingsView } from '@/server/admin/settings';
import { refreshRatesAction, savePricingAction } from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, useSettingsForm } from './form-kit';

type Rate = { rate: number; date: string; source: string } | null;

export function PricingForm({
  values,
  bnr,
}: {
  values: SettingsView['pricing'];
  bnr: { hufRon: Rate; eurRon: Rate };
}) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const { onSubmit, pending, message, err, start, router, setMessage } =
    useSettingsForm(savePricingAction);
  const [source, setSource] = useState(values.fxSource);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso));

  function refresh() {
    setMessage(null);
    start(async () => {
      const r = await refreshRatesAction();
      if (r.ok) {
        setMessage({ tone: 'ok', text: t('settings.fx.refreshed', { date: r.message ?? '' }) });
        router.refresh();
      } else setMessage({ tone: 'error', text: t(`settings.error.${r.code ?? 'unavailable'}`) });
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('settings.tabs.pricing')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('settings.pricing.title')} hint={t('settings.pricing.hint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('settings.pricing.margin')}
            name="marginPercent"
            inputMode="decimal"
            defaultValue={values.marginPercent}
            error={err('marginPercent')}
            required
          />
          <Input
            label={t('settings.pricing.minMargin')}
            name="minMarginPercent"
            inputMode="decimal"
            defaultValue={values.minMarginPercent}
            error={err('minMarginPercent')}
            required
          />
          <Select
            label={t('settings.pricing.rounding')}
            name="rounding"
            defaultValue={values.rounding}
            error={err('rounding')}
          >
            <option value="99">{t('settings.pricing.rounding99')}</option>
            <option value="00">{t('settings.pricing.rounding00')}</option>
            <option value="none">{t('settings.pricing.roundingNone')}</option>
          </Select>
          <Select
            label={t('settings.pricing.costBasis')}
            name="costBasis"
            defaultValue={values.costBasis}
            error={err('costBasis')}
            hint={t('settings.pricing.costBasisHint')}
          >
            <option value="gross">{t('settings.pricing.costGross')}</option>
            <option value="net">{t('settings.pricing.costNet')}</option>
          </Select>
        </div>
      </SettingsCard>
      <SettingsCard title={t('settings.fx.title')} hint={t('settings.fx.hint')}>
        <div className="grid gap-4 md:grid-cols-3">
          <Select
            label={t('settings.fx.source')}
            name="fxSource"
            value={source}
            onChange={(e) => setSource(e.target.value as 'BNR' | 'MANUAL')}
            error={err('fxSource')}
          >
            <option value="BNR">{t('settings.fx.bnr')}</option>
            <option value="MANUAL">{t('settings.fx.manual')}</option>
          </Select>
          <Input
            label={t('settings.fx.manualHuf')}
            name="manualHufRon"
            inputMode="decimal"
            defaultValue={values.manualHufRon}
            error={err('manualHufRon')}
            hint={t('settings.fx.manualHufHint')}
            disabled={source !== 'MANUAL'}
          />
          <Input
            label={t('settings.fx.manualEur')}
            name="manualEurRon"
            inputMode="decimal"
            defaultValue={values.manualEurRon}
            error={err('manualEurRon')}
            disabled={source !== 'MANUAL'}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-body-sm" data-testid="bnr-status">
          {bnr.eurRon && bnr.hufRon ? (
            <span>
              {t('settings.fx.latest', {
                date: date(bnr.eurRon.date),
                eur: bnr.eurRon.rate.toFixed(4),
                huf: (bnr.hufRon.rate * 100).toFixed(4),
              })}
            </span>
          ) : (
            <span className="text-text-muted">{t('settings.fx.noBnr')}</span>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={refresh} disabled={pending}>
            {t('settings.fx.refresh')}
          </Button>
        </div>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
