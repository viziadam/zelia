'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui';
import type { SettingsState } from '@/server/admin/settings-actions';

/**
 * Submit handling shared by all settings forms: a client `onSubmit` (so uncontrolled inputs keep their
 * values on errors) that calls a server action, shows its field errors and refreshes the page on success.
 */
export function useSettingsForm(
  action: (fd: FormData) => Promise<SettingsState>,
  opts: { reset?: boolean } = {},
) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setMessage(null);
    start(async () => {
      const r = await action(data);
      if (r.ok) {
        setErrors({});
        setMessage({ tone: 'ok', text: r.message ?? t('settings.saved') });
        if (opts.reset) form.reset();
        router.refresh();
      } else {
        setErrors(r.errors);
        setMessage({
          tone: 'error',
          text: r.code ? t(`settings.error.${r.code}`) : t('settings.hasErrors'),
        });
      }
    });
  };
  const err = (field: string) =>
    errors[field] ? t(`settings.fieldError.${errors[field]}`) : undefined;
  return { onSubmit, pending, message, err, setMessage, start, router };
}

export function FormStatus({
  message,
}: {
  message: { tone: 'ok' | 'error'; text: string } | null;
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        message
          ? `rounded-md px-3 py-2 text-body-sm ${message.tone === 'ok' ? 'bg-accent-pine-soft text-accent-pine' : 'bg-accent-clay-soft text-accent-clay-text'}`
          : 'sr-only'
      }
    >
      {message?.text}
    </p>
  );
}

export function SettingsCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-4 md:p-6">
      <div>
        <h2 className="text-h5">{title}</h2>
        {hint ? <p className="mt-1 text-body-sm text-text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function SaveButton({ pending }: { pending: boolean }) {
  const t = useAdminT();
  return (
    <div>
      <Button type="submit" loading={pending}>
        {t('settings.save')}
      </Button>
    </div>
  );
}

export const textarea =
  'min-h-24 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-body-sm';
