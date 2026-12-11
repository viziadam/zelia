'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { validateProfile, type ProfileErrors, type ProfileInput } from '@/domain/account';
import { useRouter } from '@/i18n/navigation';
import { LOCALES } from '@/i18n/routing';
import { setDeletionRequestAction, updateProfileAction } from '@/server/account/actions';

export function ProfileForm({ email, initial }: { email: string; initial: ProfileInput }) {
  const t = useTranslations('account.settings');
  const te = useTranslations('account.errors');
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [status, setStatus] = useState<'saved' | 'generic' | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof ProfileInput>(k: K, v: ProfileInput[K]) => {
    setValues((x) => ({ ...x, [k]: v }));
    setStatus(null);
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };
  const err = (k: keyof ProfileInput) => {
    const c = errors[k];
    return c ? te(c === 'too_long' || c === 'invalid' ? c : 'required') : undefined;
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { errors: found } = validateProfile(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    start(async () => {
      const res = await updateProfileAction(values).catch(() => null);
      if (res?.ok) {
        setStatus('saved');
        // A changed language switches the page too.
        router.replace('/account/settings', { locale: res.locale });
        router.refresh();
      } else if (res && Object.keys(res.errors).length) setErrors(res.errors);
      else setStatus('generic');
    });
  };
  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-4">
      <Input name="email" label={t('email')} value={email} disabled hint={t('emailHint')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="firstName"
          label={t('firstName')}
          autoComplete="given-name"
          value={values.firstName}
          onChange={(e) => set('firstName', e.target.value)}
          error={err('firstName')}
        />
        <Input
          name="lastName"
          label={t('lastName')}
          autoComplete="family-name"
          value={values.lastName}
          onChange={(e) => set('lastName', e.target.value)}
          error={err('lastName')}
        />
      </div>
      <Input
        name="phone"
        type="tel"
        label={t('phone')}
        autoComplete="tel"
        value={values.phone}
        onChange={(e) => set('phone', e.target.value)}
        error={err('phone')}
      />
      <Select
        name="locale"
        label={t('language')}
        value={values.locale}
        onChange={(e) => set('locale', e.target.value)}
        error={err('locale')}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {t(`languages.${l}`)}
          </option>
        ))}
      </Select>
      <Checkbox
        name="newsletter"
        checked={values.newsletter}
        onChange={(e) => set('newsletter', e.target.checked)}
        label={t('newsletter')}
      />
      <div role="status" className="empty:hidden text-body-sm">
        {status ? (
          <span className={status === 'saved' ? 'text-success' : 'text-error'}>{t(status)}</span>
        ) : null}
      </div>
      <div>
        <Button type="submit" loading={pending}>
          {pending ? t('saving') : t('save')}
        </Button>
      </div>
    </form>
  );
}

/** GDPR: data download and deletion request. */
export function PrivacyPanel({ requestedAt }: { requestedAt: string | null }) {
  const t = useTranslations('account.settings');
  const router = useRouter();
  const [pending, start] = useTransition();
  const toggle = (cancel: boolean) =>
    start(async () => {
      await setDeletionRequestAction(cancel).catch(() => null);
      router.refresh();
    });
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div className="flex flex-col items-start gap-3">
        <p className="text-body-sm text-text-muted">{t('privacyText')}</p>
        {/* A plain link: the browser downloads the JSON, the session cookie authorises it. */}
        <a
          href="/api/account/export"
          download
          className="inline-flex h-11 items-center justify-center rounded-md border border-primary bg-surface px-5 text-body-sm font-medium hover:bg-surface-sand"
        >
          {t('export')}
        </a>
      </div>
      <div className="flex flex-col items-start gap-3 border-t border-border-subtle pt-6">
        <h3 className="text-h4">{t('deletion')}</h3>
        <p className="text-body-sm text-text-muted">{t('deletionText')}</p>
        {requestedAt ? (
          <>
            <p role="status" className="text-body-sm">
              {t('deletionRequested', { date: requestedAt })}
            </p>
            <Button variant="secondary" loading={pending} onClick={() => toggle(true)}>
              {t('deletionCancel')}
            </Button>
          </>
        ) : (
          <Button variant="secondary" loading={pending} onClick={() => toggle(false)}>
            {t('deletionRequest')}
          </Button>
        )}
      </div>
    </div>
  );
}
