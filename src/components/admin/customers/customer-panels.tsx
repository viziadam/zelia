'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import { anonymizeAction, saveTagsAction } from '@/server/admin/customers-actions';

const section = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export function CustomerPanels({
  id,
  tags,
  anonymized,
  deletionRequested,
}: {
  id: string;
  tags: string[];
  anonymized: boolean;
  deletionRequested: boolean;
}) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  function saveTags(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setMessage(null);
    start(async () => {
      const r = await saveTagsAction(id, fd);
      setMessage(
        r.ok
          ? { tone: 'ok', text: t('customers.tags.saved') }
          : { tone: 'error', text: t(`customers.error.${r.code}`) },
      );
      if (r.ok) router.refresh();
    });
  }

  function anonymize() {
    if (!window.confirm(t('customers.gdpr.confirmAnonymize'))) return;
    setMessage(null);
    start(async () => {
      const r = await anonymizeAction(id);
      setMessage(
        r.ok
          ? { tone: 'ok', text: t('customers.gdpr.anonymized') }
          : { tone: 'error', text: t(`customers.error.${r.code}`) },
      );
      if (r.ok) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p
        role="status"
        aria-live="polite"
        data-testid="customer-message"
        className={
          message
            ? `rounded-md px-3 py-2 text-body-sm ${message.tone === 'ok' ? 'bg-accent-pine-soft text-accent-pine' : 'bg-accent-clay-soft text-accent-clay-text'}`
            : 'sr-only'
        }
      >
        {message?.text}
      </p>

      {anonymized ? (
        <p className="text-body-sm text-text-muted">{t('customers.gdpr.alreadyDone')}</p>
      ) : (
        <>
          <section className={section} aria-label={t('customers.tags.title')}>
            <h2 className="text-h5">{t('customers.tags.title')}</h2>
            <form onSubmit={saveTags} className="flex flex-wrap items-end gap-3">
              <Input
                label={t('customers.tags.label')}
                hint={t('customers.tags.hint')}
                name="tags"
                defaultValue={tags.join(', ')}
                className="w-72"
              />
              <Button type="submit" variant="secondary" loading={pending}>
                {t('customers.tags.save')}
              </Button>
            </form>
          </section>

          <section className={section} aria-label={t('customers.gdpr.title')}>
            <h2 className="text-h5">{t('customers.gdpr.title')}</h2>
            {deletionRequested ? (
              <p className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text">
                {t('customers.gdpr.deletionRequested')}
              </p>
            ) : null}
            <p className="text-body-sm text-text-muted">{t('customers.gdpr.hint')}</p>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/admin/customers/${id}/export`}
                download
                data-testid="customer-export"
                className="inline-flex h-11 items-center rounded-md border border-border-control bg-surface px-4 text-body-sm font-medium"
              >
                {t('customers.gdpr.export')}
              </a>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={anonymize}
                data-testid="customer-anonymize"
              >
                {t('customers.gdpr.anonymize')}
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
