'use client';

import { useActionState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loginAction, type LoginState } from '@/server/admin-actions';

export function LoginForm() {
  const t = useAdminT();
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, null);
  const error = state?.error
    ? t(`login.error${state.error[0]!.toUpperCase()}${state.error.slice(1)}`)
    : undefined;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <header>
        <p className="text-eyebrow text-text-muted">{t('login.subtitle')}</p>
        <h1 className="text-h2">{t('login.title')}</h1>
      </header>
      <Input name="email" type="email" label={t('login.email')} autoComplete="username" required />
      <Input
        name="password"
        type="password"
        label={t('login.password')}
        autoComplete="current-password"
        required
      />
      <Input
        name="code"
        type="text"
        inputMode="text"
        label={t('login.code')}
        hint={t('login.codeHint')}
        autoComplete="one-time-code"
      />
      {error ? (
        <p
          role="alert"
          className="rounded-md border-l-4 border-error bg-accent-clay-soft px-3 py-2 text-body-sm text-error"
        >
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        {t('login.submit')}
      </Button>
    </form>
  );
}
