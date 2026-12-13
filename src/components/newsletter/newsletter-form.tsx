'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { controlBorder, controlClasses } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { subscribeNewsletterAction } from '@/server/newsletter-actions';

/**
 * Newsletter sign-up (double opt-in): one field, the same answer for every valid address.
 * `tone="dark"` sits on the footer, `tone="light"` inside the homepage block.
 */
export function NewsletterForm({
  source,
  tone = 'light',
}: {
  source: 'footer' | 'homepage';
  tone?: 'light' | 'dark';
}) {
  const t = useTranslations('newsletter');
  const locale = useLocale();
  const id = useId();
  const [state, setState] = useState<'idle' | 'done' | 'invalid' | 'rate_limited'>('idle');
  const [pending, start] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = String(new FormData(form).get('email') ?? '');
    start(async () => {
      const res = await subscribeNewsletterAction(locale, email, source).catch(() => null);
      if (res?.ok) {
        setState('done');
        form.reset();
      } else setState(res?.error ?? 'invalid');
    });
  };
  const dark = tone === 'dark';
  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-2"
      data-testid={`newsletter-form-${source}`}
    >
      <label htmlFor={id} className="sr-only">
        {t('label')}
      </label>
      <div className={cn('flex gap-2', dark && 'flex-col items-stretch')}>
        <input
          id={id}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder={t('placeholder')}
          aria-invalid={state === 'invalid' || undefined}
          aria-describedby={`${id}-msg`}
          className={cn(
            controlClasses,
            controlBorder(state === 'invalid' ? 'x' : undefined),
            'min-w-0',
            !dark && 'flex-1',
          )}
        />
        <Button type="submit" variant={dark ? 'secondary' : 'primary'} disabled={pending}>
          {t('submit')}
        </Button>
      </div>
      <p
        id={`${id}-msg`}
        role="status"
        className={cn('text-caption', dark ? 'text-surface/80' : 'text-text-muted')}
      >
        {state === 'done' ? t('success') : state === 'idle' ? t('notice') : t(`errors.${state}`)}
      </p>
    </form>
  );
}
