'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { SettingsCard, FormStatus } from '@/components/admin/settings/form-kit';
import { Button } from '@/components/ui';
import { runBackupAction } from '@/server/admin/backup-actions';

export type BackupRow = { name: string; at: string; bytes: number };

const fmtBytes = (n: number) =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export function BackupCard({ files, locale }: { files: BackupRow[]; locale: string }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const fmt = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const last = files[0];

  return (
    <SettingsCard title={t('settings.backup.title')} hint={t('settings.backup.hint')}>
      <FormStatus message={message} />
      <p className="text-body-sm" data-testid="last-backup">
        {last
          ? t('settings.backup.last', { time: fmt.format(new Date(last.at)) })
          : t('settings.backup.none')}
      </p>
      <div>
        <Button
          type="button"
          loading={pending}
          onClick={() => {
            setMessage(null);
            start(async () => {
              const r = await runBackupAction();
              setMessage(
                r.ok
                  ? { tone: 'ok', text: t('settings.backup.done', { name: r.name }) }
                  : { tone: 'error', text: t('settings.backup.failed') },
              );
              router.refresh();
            });
          }}
        >
          {t('settings.backup.run')}
        </Button>
      </div>
      {files.length > 0 ? (
        <ul className="divide-y divide-border-subtle rounded-md border border-border-subtle text-body-sm">
          {files.slice(0, 10).map((f) => (
            <li key={f.name} className="flex flex-wrap justify-between gap-2 px-3 py-2">
              <span className="font-mono break-all">{f.name}</span>
              <span className="text-text-muted">
                {fmt.format(new Date(f.at))} · {fmtBytes(f.bytes)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-body-sm text-text-muted">{t('settings.backup.restoreHint')}</p>
    </SettingsCard>
  );
}
