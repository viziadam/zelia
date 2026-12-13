'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import type { SettingsView } from '@/server/admin/settings';
import { clearSecretAction, saveEmailAction } from '@/server/admin/settings-actions';
import { FormStatus, SaveButton, SettingsCard, useSettingsForm } from './form-kit';

export function EmailForm({ values }: { values: SettingsView['email'] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err, start, router, setMessage } =
    useSettingsForm(saveEmailAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('settings.tabs.email')}>
      <FormStatus message={message} />
      <SettingsCard title={t('settings.email.title')} hint={t('settings.email.hint')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('settings.email.host')}
            name="host"
            defaultValue={values.host}
            error={err('host')}
          />
          <Input
            label={t('settings.email.port')}
            name="port"
            inputMode="numeric"
            defaultValue={values.port}
            error={err('port')}
            hint={t('settings.email.portHint')}
          />
          <Input
            label={t('settings.email.user')}
            name="user"
            defaultValue={values.user}
            error={err('user')}
            autoComplete="off"
          />
          <div className="flex flex-col gap-2">
            <Input
              label={t('settings.email.password')}
              name="password"
              type="password"
              autoComplete="new-password"
              error={err('password')}
              hint={values.passwordSet ? t('settings.secretSet') : t('settings.secretNotSet')}
              placeholder={values.passwordSet ? '••••••••' : ''}
            />
            {values.passwordSet ? (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    start(async () => {
                      await clearSecretAction('mail.password');
                      setMessage({ tone: 'ok', text: t('settings.secretCleared') });
                      router.refresh();
                    })
                  }
                >
                  {t('settings.secretClear')}
                </Button>
              </div>
            ) : null}
          </div>
          <Input
            label={t('settings.email.from')}
            name="from"
            defaultValue={values.from}
            error={err('from')}
            hint={t('settings.email.fromHint')}
          />
          <Input
            label={t('settings.email.bcc')}
            name="bcc"
            type="email"
            defaultValue={values.bcc}
            error={err('bcc')}
            hint={t('settings.email.bccHint')}
          />
        </div>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
