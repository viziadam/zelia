'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { validateWithdrawal, type WithdrawalErrors } from '@/domain/legal';
import { submitWithdrawalAction } from '@/server/legal/actions';

const textareaClasses =
  'min-h-24 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-body text-text';

/** Online withdrawal notice (SPEC 8.1) next to the downloadable model form. */
export function WithdrawalForm({ downloadHref }: { downloadHref: string }) {
  const t = useTranslations('withdrawal');
  const locale = useLocale();
  const [errors, setErrors] = useState<WithdrawalErrors>({});
  const [status, setStatus] = useState<'idle' | 'sent' | 'send_failed' | 'rate_limited'>('idle');
  const [pending, start] = useTransition();
  const msg = (code?: string) => (code ? t(`errors.${code}`) : undefined);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const input = {
      name: String(f.get('name') ?? ''),
      email: String(f.get('email') ?? ''),
      orderNumber: String(f.get('orderNumber') ?? ''),
      items: String(f.get('items') ?? ''),
      reason: String(f.get('reason') ?? ''),
    };
    setStatus('idle');
    const v = validateWithdrawal(input);
    setErrors(v.ok ? {} : v.errors);
    if (!v.ok) return;
    const form = e.currentTarget;
    start(async () => {
      const r = await submitWithdrawalAction(locale, input).catch(() => null);
      if (r?.ok) {
        setStatus('sent');
        form.reset();
      } else if (r && r.code === 'invalid') setErrors(r.errors as WithdrawalErrors);
      else setStatus(r && r.code === 'rate_limited' ? 'rate_limited' : 'send_failed');
    });
  };

  return (
    <section aria-labelledby="withdrawal-title" className="flex flex-col gap-4">
      <h2 id="withdrawal-title" className="text-h4">
        {t('title')}
      </h2>
      <p className="text-body-sm text-text-muted">{t('intro')}</p>
      <form
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
        aria-label={t('title')}
        data-testid="withdrawal-form"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Input name="name" autoComplete="name" label={t('name')} error={msg(errors.name)} />
          <Input
            name="email"
            type="email"
            autoComplete="email"
            label={t('email')}
            error={msg(errors.email)}
          />
          <Input
            name="orderNumber"
            inputMode="numeric"
            label={t('orderNumber')}
            hint={t('orderNumberHint')}
            error={msg(errors.orderNumber)}
          />
        </div>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('items')}
          <textarea name="items" maxLength={1000} className={textareaClasses} />
          <span className="text-caption font-normal text-text-muted">{t('itemsHint')}</span>
        </label>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('reason')}
          <textarea name="reason" maxLength={1000} className={textareaClasses} />
        </label>
        {status === 'sent' ? (
          <p
            role="status"
            className="rounded-md bg-accent-pine-soft p-3 text-body-sm text-accent-pine"
          >
            {t('success')}
          </p>
        ) : null}
        {status === 'send_failed' || status === 'rate_limited' ? (
          <p role="alert" className="text-body-sm text-error">
            {t(status === 'rate_limited' ? 'rateLimited' : 'sendFailed')}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" loading={pending}>
            {pending ? t('submitting') : t('submit')}
          </Button>
          <a href={downloadHref} className="text-body-sm underline" download>
            {t('download')}
          </a>
        </div>
      </form>
    </section>
  );
}
