'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, buttonClasses } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { confirmTotpAction, type ConfirmState } from '@/server/admin-2fa-actions';

export function SetupForm({ qr, secret }: { qr: string | null; secret: string | null }) {
  const t = useAdminT();
  const [state, action, pending] = useActionState<ConfirmState, FormData>(confirmTotpAction, null);

  if (state?.recoveryCodes) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-h2">{t('setup2fa.recoveryTitle')}</h1>
        <p className="text-text-muted">{t('setup2fa.recoveryText')}</p>
        <ul className="grid grid-cols-2 gap-2 rounded-lg border border-border-subtle bg-surface p-4 font-mono text-body-sm">
          {state.recoveryCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <Link href="/admin" className={buttonClasses({ size: 'lg' })}>
          {t('setup2fa.done')}
        </Link>
      </section>
    );
  }

  if (!qr || !secret) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-h2">{t('setup2fa.title')}</h1>
        <p className="text-text-muted">{t('setup2fa.alreadyDone')}</p>
        <Link href="/admin" className={buttonClasses({ size: 'lg' })}>
          {t('setup2fa.done')}
        </Link>
      </section>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <h1 className="text-h2">{t('setup2fa.title')}</h1>
      <p className="text-text-muted">{t('setup2fa.intro')}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={qr}
        alt={t('setup2fa.scan')}
        width={224}
        height={224}
        className="rounded-lg border border-border-subtle bg-surface p-2"
      />
      <p className="text-body-sm">
        <span className="text-text-muted">{t('setup2fa.manualKey')}: </span>
        <code className="font-mono break-all">{secret}</code>
      </p>
      <Input
        name="code"
        label={t('setup2fa.code')}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        error={state?.error ? t('setup2fa.invalidCode') : undefined}
      />
      <Button type="submit" size="lg" loading={pending}>
        {t('setup2fa.confirm')}
      </Button>
    </form>
  );
}
