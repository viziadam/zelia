'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input } from '@/components/ui';
import { DEFAULT_GLS_TRACKING_URL } from '@/domain/order-tracking';
import type { SettingsView } from '@/server/admin/settings';
import {
  clearSecretAction,
  saveMiscAction,
  savePaymentAction,
  saveShippingAction,
  saveStripeAction,
} from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, textarea, useSettingsForm } from './form-kit';

export function ShippingMethodForm({ method }: { method: SettingsView['shipping'][number] }) {
  const t = useAdminT();
  const v = method.input;
  const { onSubmit, pending, message, err } = useSettingsForm((fd) =>
    saveShippingAction(method.id, fd),
  );
  return (
    <form onSubmit={onSubmit} aria-label={`${t('settings.shipping.method')} ${method.code}`}>
      <SettingsCard
        title={`${t('settings.shipping.method')}: ${method.code}`}
        hint={t('settings.shipping.hint')}
      >
        <FormStatus message={message} />
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={t('settings.shipping.nameRo')}
            name="nameRo"
            defaultValue={v.nameRo}
            error={err('nameRo')}
            required
          />
          <Input
            label={t('settings.shipping.nameHu')}
            name="nameHu"
            defaultValue={v.nameHu}
            error={err('nameHu')}
          />
          <Input
            label={t('settings.shipping.nameEn')}
            name="nameEn"
            defaultValue={v.nameEn}
            error={err('nameEn')}
          />
          <Input
            label={t('settings.shipping.descriptionRo')}
            name="descriptionRo"
            defaultValue={v.descriptionRo}
            error={err('descriptionRo')}
          />
          <Input
            label={t('settings.shipping.descriptionHu')}
            name="descriptionHu"
            defaultValue={v.descriptionHu}
            error={err('descriptionHu')}
          />
          <Input
            label={t('settings.shipping.descriptionEn')}
            name="descriptionEn"
            defaultValue={v.descriptionEn}
            error={err('descriptionEn')}
          />
          <Input
            label={t('settings.shipping.price')}
            name="price"
            inputMode="decimal"
            defaultValue={v.price}
            error={err('price')}
            required
          />
          <Input
            label={t('settings.shipping.freeOver')}
            name="freeOver"
            inputMode="decimal"
            defaultValue={v.freeOver}
            error={err('freeOver')}
            hint={t('settings.shipping.freeOverHint')}
          />
          <Input
            label={t('settings.shipping.codFee')}
            name="codFee"
            inputMode="decimal"
            defaultValue={v.codFee}
            error={err('codFee')}
          />
          <Input
            label={t('settings.shipping.minDays')}
            name="minDays"
            inputMode="numeric"
            defaultValue={v.minDays}
            error={err('minDays')}
            required
          />
          <Input
            label={t('settings.shipping.maxDays')}
            name="maxDays"
            inputMode="numeric"
            defaultValue={v.maxDays}
            error={err('maxDays')}
            required
          />
          <Input
            label={t('settings.shipping.handlingDays')}
            name="handlingDays"
            inputMode="numeric"
            defaultValue={v.handlingDays}
            error={err('handlingDays')}
            hint={t('settings.shipping.handlingHint')}
            required
          />
          <Input
            label={t('settings.shipping.cutoff')}
            name="cutoffTime"
            defaultValue={v.cutoffTime}
            error={err('cutoffTime')}
            hint={t('settings.shipping.cutoffHint')}
            required
          />
        </div>
        <Checkbox
          label={t('settings.shipping.enabled')}
          name="enabled"
          defaultChecked={v.enabled}
        />
        <SaveButton pending={pending} />
      </SettingsCard>
    </form>
  );
}

export function PaymentOptionForm({ option }: { option: SettingsView['payments'][number] }) {
  const t = useAdminT();
  const v = option.input;
  const { onSubmit, pending, message, err } = useSettingsForm((fd) =>
    savePaymentAction(option.id, fd),
  );
  return (
    <form onSubmit={onSubmit} aria-label={`${t('settings.payment.method')} ${option.method}`}>
      <SettingsCard
        title={`${t('settings.payment.method')}: ${t(`orders.method.${option.method}`)}`}
      >
        <FormStatus message={message} />
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={t('settings.shipping.nameRo')}
            name="nameRo"
            defaultValue={v.nameRo}
            error={err('nameRo')}
            required
          />
          <Input
            label={t('settings.shipping.nameHu')}
            name="nameHu"
            defaultValue={v.nameHu}
            error={err('nameHu')}
          />
          <Input
            label={t('settings.shipping.nameEn')}
            name="nameEn"
            defaultValue={v.nameEn}
            error={err('nameEn')}
          />
          {option.method === 'COD' ? (
            <Input
              label={t('settings.payment.fee')}
              name="fee"
              inputMode="decimal"
              defaultValue={v.fee}
              error={err('fee')}
              hint={t('settings.payment.feeHint')}
            />
          ) : (
            <input type="hidden" name="fee" value="" />
          )}
        </div>
        <Checkbox label={t('settings.payment.enabled')} name="enabled" defaultChecked={v.enabled} />
        <SaveButton pending={pending} />
      </SettingsCard>
    </form>
  );
}

export function StripeForm({ values }: { values: SettingsView['stripe'] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err, start, router, setMessage } =
    useSettingsForm(saveStripeAction);
  const clear = (key: string) =>
    start(async () => {
      await clearSecretAction(key);
      setMessage({ tone: 'ok', text: t('settings.secretCleared') });
      router.refresh();
    });
  return (
    <form onSubmit={onSubmit} aria-label={t('settings.stripe.title')}>
      <SettingsCard title={t('settings.stripe.title')} hint={t('settings.stripe.hint')}>
        <FormStatus message={message} />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Input
              label={t('settings.stripe.secretKey')}
              name="secretKey"
              type="password"
              autoComplete="off"
              error={err('secretKey')}
              hint={values.secretKeySet ? t('settings.secretSet') : t('settings.secretNotSet')}
              placeholder={values.secretKeySet ? '••••••••' : 'sk_live_…'}
            />
            {values.secretKeySet ? (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => clear('stripe.secretKey')}
                >
                  {t('settings.secretClear')}
                </Button>
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-2">
            <Input
              label={t('settings.stripe.webhookSecret')}
              name="webhookSecret"
              type="password"
              autoComplete="off"
              error={err('webhookSecret')}
              hint={values.webhookSecretSet ? t('settings.secretSet') : t('settings.secretNotSet')}
              placeholder={values.webhookSecretSet ? '••••••••' : 'whsec_…'}
            />
            {values.webhookSecretSet ? (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => clear('stripe.webhookSecret')}
                >
                  {t('settings.secretClear')}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        <SaveButton pending={pending} />
      </SettingsCard>
    </form>
  );
}

export function MiscForm({ values }: { values: SettingsView['misc'] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveMiscAction);
  return (
    <form onSubmit={onSubmit} aria-label={t('settings.misc.title')}>
      <SettingsCard title={t('settings.misc.title')} hint={t('settings.misc.hint')}>
        <FormStatus message={message} />
        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-body-sm font-medium">
            {t('settings.misc.holidays')}
            <textarea
              name="holidays"
              defaultValue={values.holidays}
              className={textarea}
              placeholder="2026-12-25"
            />
            <span className="text-caption font-normal text-text-muted">
              {t('settings.misc.holidaysHint')}
            </span>
            {err('holidays') ? <span className="text-error">{err('holidays')}</span> : null}
          </label>
          <Input
            label={t('settings.misc.limited')}
            name="limitedThreshold"
            inputMode="numeric"
            defaultValue={values.limitedThreshold}
            error={err('limitedThreshold')}
            hint={t('settings.misc.limitedHint')}
            required
          />
          <Input
            label={t('settings.misc.glsUrl')}
            name="glsTrackingUrl"
            defaultValue={values.glsTrackingUrl}
            error={err('glsTrackingUrl')}
            hint={t('settings.misc.glsUrlHint')}
            placeholder={DEFAULT_GLS_TRACKING_URL}
          />
        </div>
        <SaveButton pending={pending} />
      </SettingsCard>
    </form>
  );
}
