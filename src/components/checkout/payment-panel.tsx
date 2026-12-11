'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatMoney, type Locale } from '@/domain/money';
import { useRouter } from '@/i18n/navigation';
import { mockPayAction } from '@/server/payments/actions';

type Props = {
  publicId: string;
  amountBani: number;
  kind: 'stripe' | 'mock';
  clientSecret: string;
  publishableKey: string | null;
  /** Stripe sent the shopper back with a failed payment. */
  failedReturn: boolean;
};

/** Payment step on the order page: Stripe Payment Element, or the offline test form in development. */
export function PaymentPanel(props: Props) {
  const t = useTranslations('payment');
  const locale = useLocale() as Locale;
  const amount = formatMoney(props.amountBani, locale);
  return (
    <section
      aria-labelledby="pay-title"
      className="mx-auto mt-8 flex max-w-xl flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5"
    >
      <h2 id="pay-title" className="text-h4">
        {t('title')}
      </h2>
      <p className="text-body-sm text-text-muted">{t('amount', { amount })}</p>
      {props.failedReturn ? (
        <p role="alert" className="text-body-sm text-error">
          {t('failed')}
        </p>
      ) : null}
      {props.kind === 'mock' ? (
        <MockForm {...props} amount={amount} />
      ) : (
        <StripeForm {...props} amount={amount} />
      )}
    </section>
  );
}

function MockForm({ publicId, amount }: Props & { amount: string }) {
  const t = useTranslations('payment');
  const router = useRouter();
  const [card, setCard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await mockPayAction(publicId, card).catch(() => 'unavailable' as const);
      if (res === 'paid') router.refresh();
      else {
        setError(res === 'unavailable' ? t('unavailable') : t('declined'));
        router.refresh();
      }
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <p className="rounded-md bg-accent-clay-soft p-3 text-body-sm text-accent-clay-text">
        {t('mockNotice')}
      </p>
      <Input
        name="card"
        label={t('cardNumber')}
        value={card}
        onChange={(e) => setCard(e.target.value)}
        inputMode="numeric"
        autoComplete="off"
        placeholder="4242 4242 4242 4242"
      />
      {error ? (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? t('paying') : t('pay', { amount })}
      </Button>
    </form>
  );
}

function StripeForm(props: Props & { amount: string }) {
  const locale = useLocale();
  const stripePromise = useMemo(
    () => (props.publishableKey ? loadStripe(props.publishableKey) : null),
    [props.publishableKey],
  );
  const t = useTranslations('payment');
  if (!stripePromise) return <p className="text-body-sm text-error">{t('unavailable')}</p>;
  // Stripe's appearance API needs literal colours: read them from the design tokens at runtime.
  const css = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const token = (name: string) => css?.getPropertyValue(name).trim() || undefined;
  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret: props.clientSecret,
        locale: locale as 'ro' | 'hu' | 'en',
        appearance: {
          theme: 'flat',
          variables: {
            colorPrimary: token('--color-primary'),
            colorText: token('--color-text'),
            colorDanger: token('--color-error'),
            colorBackground: token('--color-surface'),
            borderRadius: token('--radius-md'),
          },
        },
      }}
    >
      <StripeInner {...props} />
    </Elements>
  );
}

function StripeInner({ amount }: Props & { amount: string }) {
  const t = useTranslations('payment');
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setError(null);
    start(async () => {
      const { error: err } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.origin + window.location.pathname },
      });
      // Only reached when the confirmation did not redirect (e.g. card error).
      if (err) setError(err.message ?? t('failed'));
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PaymentElement />
      {error ? (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || !stripe}>
        {pending ? t('paying') : t('pay', { amount })}
      </Button>
      <p className="text-caption text-text-muted">{t('secure')}</p>
    </form>
  );
}
