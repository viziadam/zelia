'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { withdrawOrderAction } from '@/server/legal/actions';

const textareaClasses =
  'min-h-20 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-body';

/** "Retragere din contract" on the signed-in customer's order page (S4.3). */
export function WithdrawOrder({ publicId }: { publicId: string }) {
  const t = useTranslations('account.order');
  const tw = useTranslations('withdrawal');
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<'done' | 'noted' | 'failed' | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      const r = await withdrawOrderAction(locale, publicId, {
        items: String(f.get('items') ?? ''),
        reason: String(f.get('reason') ?? ''),
      }).catch(() => null);
      if (r?.ok) {
        setResult(r.moved ? 'done' : 'noted');
        router.refresh();
      } else setResult('failed');
    });
  };

  if (result === 'done' || result === 'noted') {
    return (
      <p role="status" className="text-body-sm font-medium" data-testid="withdraw-result">
        {t(result === 'done' ? 'withdrawDone' : 'withdrawNoted')}
      </p>
    );
  }
  return (
    <section
      aria-labelledby="withdraw-title"
      className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-sand p-5"
      data-testid="withdraw-section"
    >
      <h2 id="withdraw-title" className="text-h4">
        {t('withdrawTitle')}
      </h2>
      <p className="text-body-sm">{t('withdrawText')}</p>
      {open ? (
        <form onSubmit={submit} className="flex flex-col gap-3" aria-label={t('withdrawTitle')}>
          <label className="flex flex-col gap-1.5 text-body-sm font-medium">
            {tw('items')}
            <textarea name="items" maxLength={1000} className={textareaClasses} />
            <span className="text-caption font-normal text-text-muted">{tw('itemsHint')}</span>
          </label>
          <label className="flex flex-col gap-1.5 text-body-sm font-medium">
            {tw('reason')}
            <textarea name="reason" maxLength={1000} className={textareaClasses} />
          </label>
          {result === 'failed' ? (
            <p role="alert" className="text-body-sm text-error">
              {t('withdrawFailed')}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={pending}>
              {t('withdrawConfirm')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              {t('withdrawCancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button type="button" onClick={() => setOpen(true)}>
            {t('withdrawButton')}
          </Button>
        </div>
      )}
    </section>
  );
}
