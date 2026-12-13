'use client';

import { useTranslations, useLocale } from 'next-intl';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { validateRegistration, type RegistrationErrors } from '@/domain/account';
import { Link, useRouter } from '@/i18n/navigation';
import { announceCartChange } from '@/lib/cart-count';
import {
  forgotPasswordAction,
  loginAction,
  registerAction,
  resetPasswordAction,
} from '@/server/account/actions';

type Href = React.ComponentProps<typeof Link>['href'];

const messageClasses = 'rounded-md border border-border-subtle bg-surface-sand p-4 text-body-sm';

/** Sign-in with e-mail and password. `next` is a same-site path to return to (checkout, favourites…). */
export function LoginForm() {
  const t = useTranslations('account.login');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await loginAction(String(form.get('email')), String(form.get('password'))).catch(
        () => null,
      );
      if (res?.ok) {
        announceCartChange();
        router.replace('/account');
        router.refresh();
      } else setError(t('errors.invalid'));
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Input name="email" type="email" autoComplete="email" label={t('email')} required />
      <Input
        name="password"
        type="password"
        autoComplete="current-password"
        label={t('password')}
        required
      />
      {error ? (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        {pending ? t('submitting') : t('submit')}
      </Button>
      <Link href="/account/forgot-password" className="text-body-sm underline">
        {t('forgot')}
      </Link>
    </form>
  );
}

type RegisterProps = { termsHref: Href; privacyHref: Href };

export function RegisterForm({ termsHref, privacyHref }: RegisterProps) {
  const t = useTranslations('account.register');
  const locale = useLocale();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);
  const [pending, start] = useTransition();
  const msg = (code?: string) =>
    code ? t(`errors.${code === 'too_long' ? 'too_long' : code}`) : undefined;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const input = {
      email: String(f.get('email') ?? ''),
      password: String(f.get('password') ?? ''),
      firstName: String(f.get('firstName') ?? ''),
      lastName: String(f.get('lastName') ?? ''),
      termsAccepted: terms,
    };
    setFailure(null);
    const { errors: found } = validateRegistration(input);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    start(async () => {
      const res = await registerAction(locale, input).catch(() => null);
      if (res?.ok) {
        announceCartChange();
        router.replace('/account');
        router.refresh();
      } else if (res && Object.keys(res.errors).length) setErrors(res.errors);
      else setFailure(res && !res.ok && res.failure ? res.failure : 'generic');
    });
  };

  return (
    <form ref={formRef} onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="firstName"
          autoComplete="given-name"
          label={t('firstName')}
          error={msg(errors.firstName)}
        />
        <Input
          name="lastName"
          autoComplete="family-name"
          label={t('lastName')}
          error={msg(errors.lastName)}
        />
      </div>
      <Input
        name="email"
        type="email"
        autoComplete="email"
        label={t('email')}
        error={msg(errors.email)}
      />
      <Input
        name="password"
        type="password"
        autoComplete="new-password"
        label={t('password')}
        hint={t('passwordHint')}
        error={msg(errors.password)}
      />
      <Checkbox
        name="termsAccepted"
        checked={terms}
        onChange={(e) => {
          setTerms(e.target.checked);
          setErrors((x) => ({ ...x, termsAccepted: undefined }));
        }}
        error={msg(errors.termsAccepted)}
        label={t.rich('termsLabel', {
          terms: (c) => (
            <Link href={termsHref} target="_blank" className="underline">
              {c}
            </Link>
          ),
          privacy: (c) => (
            <Link href={privacyHref} target="_blank" className="underline">
              {c}
            </Link>
          ),
        })}
      />
      {failure ? (
        <p role="alert" className="text-body-sm text-error">
          {t(`errors.${failure}`)}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        {pending ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('account.forgot');
  const locale = useLocale();
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (done) {
    return (
      <p role="status" className={messageClasses}>
        {t('done')}
      </p>
    );
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const email = String(new FormData(e.currentTarget).get('email') ?? '');
        start(async () => {
          await forgotPasswordAction(locale, email).catch(() => null);
          setDone(true);
        });
      }}
    >
      <Input name="email" type="email" autoComplete="email" label={t('email')} required />
      <Button type="submit" size="lg" loading={pending}>
        {t('submit')}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('account.reset');
  const tr = useTranslations('account.register');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className={messageClasses}>
          {t('done')}
        </p>
        <Link href="/account/login" className="text-body-sm underline">
          {t('goLogin')}
        </Link>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const password = String(new FormData(e.currentTarget).get('password') ?? '');
        setError(null);
        start(async () => {
          const res = await resetPasswordAction(token, password).catch(() => null);
          if (res?.ok) setDone(true);
          else setError(t(`errors.${res && !res.ok ? res.error : 'invalid_token'}`));
        });
      }}
    >
      <Input
        name="password"
        type="password"
        autoComplete="new-password"
        label={t('password')}
        hint={tr('passwordHint')}
        required
      />
      {error ? (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        {t('submit')}
      </Button>
    </form>
  );
}
