'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button } from '@/components/ui';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { previewEmailAction, saveMessagesAction } from '@/server/admin/content-actions';

export type EditorRow = {
  key: string;
  variables: string[];
  base: Record<AppLocale, string>;
  value: Record<AppLocale, string>;
  overridden: Record<AppLocale, boolean>;
};

type Props = {
  app: 'shop' | 'email';
  rows: EditorRow[];
  /** E-mail editor: one language at a time, with a live preview of this e-mail. */
  emailKind?: string;
};

const fieldName = (l: AppLocale, key: string) => `m:${l}:${key}`;

/**
 * Edits catalogue texts in the three languages. A text equal to the default is not stored; "Reset"
 * puts the default back in the field, and saving removes the override.
 */
export function MessageEditor({ app, rows, emailKind }: Props) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveMessagesAction);
  const formRef = useRef<HTMLFormElement>(null);
  const [active, setActive] = useState<AppLocale>('ro');
  const byTabs = emailKind !== undefined;

  const reset = (l: AppLocale, key: string, base: string) => {
    const el = formRef.current?.elements.namedItem(fieldName(l, key));
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.value = base;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  return (
    <div className={emailKind ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]' : ''}>
      <form
        ref={formRef}
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
        aria-label={t('content.messages.form')}
      >
        <input type="hidden" name="app" value={app} />
        <FormStatus message={message} />
        {byTabs ? (
          <div role="tablist" aria-label={t('content.page.languages')} className="flex gap-2">
            {LOCALES.map((l) => (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={active === l}
                onClick={() => setActive(l)}
                className={
                  'inline-flex h-10 items-center rounded-md border px-4 text-body-sm ' +
                  (active === l
                    ? 'border-primary bg-primary text-surface'
                    : 'border-border-control bg-surface hover:bg-surface-sand')
                }
              >
                {t(`content.lang.${l}`)}
              </button>
            ))}
          </div>
        ) : null}

        <SettingsCard title={t('content.messages.texts')}>
          <ul className="flex flex-col gap-6">
            {rows.map((row) => (
              <li
                key={row.key}
                className="flex flex-col gap-2 border-b border-border-subtle pb-5 last:border-0 last:pb-0"
                data-testid="message-row"
                data-key={row.key}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-caption break-all text-text-muted">{row.key}</code>
                  {row.variables.length ? (
                    <span className="text-caption text-text-muted">
                      {t('content.messages.variables')}:{' '}
                      {row.variables.map((v) => (
                        <code
                          key={v}
                          className="mr-1 rounded-sm bg-surface-sand px-1"
                        >{`{${v}}`}</code>
                      ))}
                    </span>
                  ) : null}
                </div>
                <div className={byTabs ? '' : 'grid gap-3 md:grid-cols-3'}>
                  {LOCALES.map((l) => {
                    const name = fieldName(l, row.key);
                    const error = err(name);
                    const long = row.base[l].length > 70 || row.base[l].includes('\n');
                    const shared = {
                      id: name,
                      name,
                      defaultValue: row.value[l],
                      'aria-invalid': error ? true : undefined,
                    };
                    return (
                      <div
                        key={`${name}:${row.value[l]}`}
                        hidden={byTabs && active !== l}
                        className="flex flex-col gap-1"
                      >
                        <label htmlFor={name} className="text-caption font-medium">
                          {l.toUpperCase()}
                          {row.overridden[l] ? (
                            <span className="ml-2 rounded-full bg-accent-clay-soft px-2 text-accent-clay-text">
                              {t('content.messages.modified')}
                            </span>
                          ) : null}
                        </label>
                        {long ? (
                          <textarea {...shared} rows={3} className={textarea} />
                        ) : (
                          <input
                            {...shared}
                            type="text"
                            className="h-11 w-full rounded-md border border-border-control bg-surface px-3 text-body-sm"
                          />
                        )}
                        {error ? <span className="text-caption text-error">{error}</span> : null}
                        {row.overridden[l] ? (
                          <button
                            type="button"
                            onClick={() => reset(l, row.key, row.base[l])}
                            className="self-start text-caption text-primary underline underline-offset-2"
                            title={row.base[l]}
                          >
                            {t('content.messages.reset')}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </SettingsCard>
        <SaveButton pending={pending} />
      </form>

      {emailKind ? <EmailPreviewPane kind={emailKind} locale={active} formRef={formRef} /> : null}
    </div>
  );
}

function EmailPreviewPane({
  kind,
  locale,
  formRef,
}: {
  kind: string;
  locale: AppLocale;
  formRef: React.RefObject<HTMLFormElement | null>;
}) {
  const t = useAdminT();
  const [pending, start] = useTransition();
  const [mail, setMail] = useState<{ subject: string; preheader: string; html: string } | null>(
    null,
  );

  const refresh = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    const draft: Record<string, string> = {};
    const prefix = `m:${locale}:`;
    for (const [name, value] of new FormData(form).entries()) {
      if (name.startsWith(prefix) && typeof value === 'string')
        draft[name.slice(prefix.length)] = value;
    }
    start(async () => setMail(await previewEmailAction(kind, locale, draft)));
  }, [formRef, kind, locale]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <aside
      aria-label={t('content.emails.preview')}
      className="flex flex-col gap-3 self-start rounded-lg border border-border-subtle bg-surface p-4 xl:sticky xl:top-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-h5">{t('content.emails.preview')}</h2>
        <Button type="button" variant="secondary" size="sm" loading={pending} onClick={refresh}>
          {t('content.emails.refresh')}
        </Button>
      </div>
      <p className="text-caption text-text-muted">{t('content.emails.previewHint')}</p>
      {mail ? (
        <>
          <dl className="text-body-sm">
            <dt className="text-caption text-text-muted uppercase">
              {t('content.emails.subject')}
            </dt>
            <dd className="font-medium" data-testid="email-preview-subject">
              {mail.subject}
            </dd>
            <dt className="mt-2 text-caption text-text-muted uppercase">
              {t('content.emails.preheader')}
            </dt>
            <dd data-testid="email-preview-preheader">{mail.preheader}</dd>
          </dl>
          <iframe
            title={t('content.emails.preview')}
            sandbox=""
            srcDoc={mail.html}
            className="h-[34rem] w-full rounded-md border border-border-subtle bg-surface"
            data-testid="email-preview-frame"
          />
        </>
      ) : null}
    </aside>
  );
}
