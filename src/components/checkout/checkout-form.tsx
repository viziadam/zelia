'use client';

import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { RadioCard } from '@/components/ui/radio-card';
import { Select } from '@/components/ui/select';
import {
  checkoutTotals,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutField,
  type CheckoutInput,
  type PaymentMethodCode,
} from '@/domain/checkout';
import { formatMoney, type Locale } from '@/domain/money';
import { COUNTIES } from '@/domain/romania';
import { Link, useRouter } from '@/i18n/navigation';
import { readStoredTouch } from '@/lib/attribution';
import { announceCartChange } from '@/lib/cart-count';
import { placeOrderAction } from '@/server/checkout/actions';

export type CheckoutShippingOption = {
  code: string;
  name: string;
  description: string | null;
  priceBani: number;
  freeOverBani: number | null;
  codFeeBani: number;
  minDays: number;
  maxDays: number;
};
export type CheckoutPaymentOption = { method: PaymentMethodCode; name: string };
export type CheckoutSummaryLine = {
  productId: string;
  name: string;
  variant: string;
  imageUrl: string | null;
  quantity: number;
  lineTotalBani: number;
};

type Props = {
  shippingOptions: CheckoutShippingOption[];
  paymentOptions: CheckoutPaymentOption[];
  lines: CheckoutSummaryLine[];
  subtotalBani: number;
  /** Volume discount in force (a percentage of the goods, already worked out by the server). */
  volumeDiscountBani: number;
  /** The coupon already applied in the cart (its discount is judged again when the order is placed). */
  coupon: { code: string; discountBani: number; freeShipping: boolean } | null;
  /** Loyalty points already paid with in the cart (the order re-checks them against the balance). */
  pointsDiscountBani: number;
  vatNote: string;
  termsHref: React.ComponentProps<typeof Link>['href'];
  privacyHref: React.ComponentProps<typeof Link>['href'];
  returnsHref: React.ComponentProps<typeof Link>['href'];
  /** Pre-filled values for a signed-in customer (profile and default address). */
  initial?: Partial<Omit<CheckoutInput, 'shippingMethod' | 'paymentMethod' | 'termsAccepted'>>;
};

const EMPTY: Omit<CheckoutInput, 'shippingMethod' | 'paymentMethod'> = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  county: '',
  city: '',
  street: '',
  details: '',
  postalCode: '',
  termsAccepted: false,
  newsletter: false,
};

/** One-page checkout (SPEC 4.6): private individuals only – there is no company field. */
export function CheckoutForm({
  shippingOptions,
  paymentOptions,
  lines,
  subtotalBani,
  volumeDiscountBani,
  coupon,
  pointsDiscountBani,
  vatNote,
  termsHref,
  privacyHref,
  returnsHref,
  initial,
}: Props) {
  const t = useTranslations('checkout');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [values, setValues] = useState<CheckoutInput>({
    ...EMPTY,
    ...initial,
    shippingMethod: shippingOptions[0]?.code ?? '',
    paymentMethod: paymentOptions[0]?.method ?? 'COD',
  });
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const money = (n: number) => formatMoney(n, locale);

  const set = <K extends CheckoutField>(key: K, value: CheckoutInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const err = (field: CheckoutField) => {
    const code = errors[field];
    if (!code) return undefined;
    return field === 'termsAccepted' ? t('errors.terms') : t(`errors.${code}`);
  };

  const shipping = shippingOptions.find((s) => s.code === values.shippingMethod);
  const discounts = {
    volumeDiscountBani,
    couponDiscountBani: coupon?.discountBani ?? 0,
    freeShippingCoupon: coupon?.freeShipping ?? false,
    pointsDiscountBani,
  };
  const totals = shipping
    ? checkoutTotals(subtotalBani, shipping, values.paymentMethod, discounts)
    : {
        volumeDiscountBani: discounts.volumeDiscountBani,
        couponDiscountBani: discounts.couponDiscountBani,
        pointsDiscountBani: discounts.pointsDiscountBani,
        shippingBani: 0,
        codFeeBani: 0,
        totalBani:
          subtotalBani -
          discounts.volumeDiscountBani -
          discounts.couponDiscountBani -
          discounts.pointsDiscountBani,
      };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFailure(null);
    const { errors: found } = validateCheckout(values);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    start(async () => {
      const res = await placeOrderAction(locale, values, readStoredTouch()).catch(() => null);
      if (!res) return setFailure('generic');
      if (res.ok) {
        announceCartChange();
        router.push({
          pathname: '/order/[publicId]/confirmation',
          params: { publicId: res.publicId },
        });
        return;
      }
      setErrors(res.errors);
      setFailure(res.failure ?? (Object.keys(res.errors).length ? null : 'generic'));
    });
  };

  const text = (
    field: Exclude<
      CheckoutField,
      'termsAccepted' | 'newsletter' | 'shippingMethod' | 'paymentMethod' | 'county'
    >,
    label: string,
    extra: React.ComponentProps<typeof Input> extends infer P ? Partial<P> : never = {},
  ) => (
    <Input
      name={field}
      label={label}
      value={values[field]}
      onChange={(e) => set(field, e.target.value)}
      error={err(field)}
      {...extra}
    />
  );

  const section = 'flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5';
  const heading = 'text-h4';

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_26rem] lg:items-start"
    >
      <div className="flex flex-col gap-6">
        <section className={section} aria-labelledby="co-contact">
          <h2 id="co-contact" className={heading}>
            1. {t('sections.contact')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('firstName', t('fields.firstName'), { autoComplete: 'given-name' })}
            {text('lastName', t('fields.lastName'), { autoComplete: 'family-name' })}
            {text('email', t('fields.email'), {
              type: 'email',
              autoComplete: 'email',
              inputMode: 'email',
            })}
            {text('phone', t('fields.phone'), {
              type: 'tel',
              autoComplete: 'tel',
              inputMode: 'tel',
              hint: t('fields.phoneHint'),
            })}
          </div>
        </section>

        <section className={section} aria-labelledby="co-address">
          <h2 id="co-address" className={heading}>
            2. {t('sections.address')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              name="county"
              label={t('fields.county')}
              value={values.county}
              onChange={(e) => set('county', e.target.value)}
              error={err('county')}
              autoComplete="address-level1"
            >
              <option value="">{t('fields.countyPlaceholder')}</option>
              {COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            {text('city', t('fields.city'), { autoComplete: 'address-level2' })}
            {text('street', t('fields.street'), {
              autoComplete: 'address-line1',
              className: 'sm:col-span-2',
            })}
            {text('details', t('fields.details'), { autoComplete: 'address-line2' })}
            {text('postalCode', t('fields.postalCode'), {
              autoComplete: 'postal-code',
              inputMode: 'numeric',
              maxLength: 8,
              hint: t('fields.postalHint'),
            })}
          </div>
        </section>

        <section className={section} aria-labelledby="co-shipping">
          <h2 id="co-shipping" className={heading}>
            3. {t('sections.shipping')}
          </h2>
          <div role="radiogroup" aria-labelledby="co-shipping" className="flex flex-col gap-3">
            {shippingOptions.map((s) => {
              const cost = checkoutTotals(
                subtotalBani,
                s,
                values.paymentMethod,
                discounts,
              ).shippingBani;
              return (
                <RadioCard
                  key={s.code}
                  name="shippingMethod"
                  value={s.code}
                  checked={values.shippingMethod === s.code}
                  onChange={() => set('shippingMethod', s.code)}
                  title={s.name}
                  description={[t('shippingEta', { min: s.minDays, max: s.maxDays }), s.description]
                    .filter(Boolean)
                    .join(' · ')}
                  aside={cost === 0 ? t('shippingFree') : money(cost)}
                />
              );
            })}
          </div>
        </section>

        <section className={section} aria-labelledby="co-payment">
          <h2 id="co-payment" className={heading}>
            4. {t('sections.payment')}
          </h2>
          <div role="radiogroup" aria-labelledby="co-payment" className="flex flex-col gap-3">
            {paymentOptions.map((p) => (
              <RadioCard
                key={p.method}
                name="paymentMethod"
                value={p.method}
                checked={values.paymentMethod === p.method}
                onChange={() => set('paymentMethod', p.method)}
                title={p.name}
                description={
                  p.method === 'COD'
                    ? [
                        t('payment.codNote'),
                        shipping ? t('payment.codFee', { amount: money(shipping.codFeeBani) }) : '',
                      ]
                        .filter(Boolean)
                        .join(' ')
                    : undefined
                }
              />
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <Checkbox
            name="termsAccepted"
            checked={values.termsAccepted}
            onChange={(e) => set('termsAccepted', e.target.checked)}
            error={err('termsAccepted')}
            label={t.rich('terms', {
              terms: (chunks) => (
                <Link href={termsHref} target="_blank" className="underline">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href={privacyHref} target="_blank" className="underline">
                  {chunks}
                </Link>
              ),
            })}
          />
          <p className="text-body-sm text-text-muted" data-testid="withdrawal-info">
            {t.rich('withdrawalInfo', {
              returns: (chunks) => (
                <Link href={returnsHref} target="_blank" className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <Checkbox
            name="newsletter"
            checked={values.newsletter}
            onChange={(e) => set('newsletter', e.target.checked)}
            label={t('newsletter')}
          />
        </section>
      </div>

      <aside
        aria-labelledby="co-summary"
        className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 lg:sticky lg:top-24"
      >
        <h2 id="co-summary" className={heading}>
          {t('summary.title')}
        </h2>
        <ul className="flex flex-col gap-3">
          {lines.map((l) => (
            <li key={l.productId} className="flex gap-3">
              <span className="relative block aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-sm bg-surface-sand">
                {l.imageUrl ? (
                  <Image
                    src={l.imageUrl}
                    alt=""
                    fill
                    sizes="56px"
                    unoptimized={l.imageUrl.endsWith('.svg')}
                    className="object-contain"
                  />
                ) : (
                  <PlaceholderImage kind="bag" />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col text-body-sm">
                <span className="line-clamp-2">{l.name}</span>
                <span className="text-caption text-text-muted">
                  {[l.variant, t('summary.quantity', { count: l.quantity })]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-body-sm tabular-nums">{money(l.lineTotalBani)}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-2 border-t border-border-subtle pt-3 text-body-sm">
          <div className="flex justify-between gap-4">
            <dt>{t('summary.subtotalLabel')}</dt>
            <dd className="tabular-nums">{money(subtotalBani)}</dd>
          </div>
          {totals.volumeDiscountBani > 0 ? (
            <div
              className="flex justify-between gap-4 text-accent-clay"
              data-testid="checkout-volume"
            >
              <dt>{t('summary.volumeLabel')}</dt>
              <dd className="tabular-nums">−{money(totals.volumeDiscountBani)}</dd>
            </div>
          ) : null}
          {coupon ? (
            <div
              className="flex justify-between gap-4 text-accent-clay"
              data-testid="checkout-coupon"
            >
              <dt>{t('summary.couponLabel', { code: coupon.code })}</dt>
              <dd className="tabular-nums">
                {coupon.freeShipping
                  ? t('summary.couponFreeShipping')
                  : `−${money(totals.couponDiscountBani)}`}
              </dd>
            </div>
          ) : null}
          {totals.pointsDiscountBani > 0 ? (
            <div
              className="flex justify-between gap-4 text-accent-clay"
              data-testid="checkout-points"
            >
              <dt>{t('summary.pointsLabel')}</dt>
              <dd className="tabular-nums">−{money(totals.pointsDiscountBani)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt>{t('summary.shippingLabel')}</dt>
            <dd className="tabular-nums">
              {totals.shippingBani === 0 ? t('shippingFree') : money(totals.shippingBani)}
            </dd>
          </div>
          {totals.codFeeBani > 0 ? (
            <div className="flex justify-between gap-4">
              <dt>{t('summary.codFee')}</dt>
              <dd className="tabular-nums">{money(totals.codFeeBani)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4 border-t border-border-subtle pt-3 text-body font-semibold">
            <dt>{t('summary.totalLabel')}</dt>
            <dd className="tabular-nums" data-testid="checkout-total">
              {money(totals.totalBani)}
            </dd>
          </div>
        </dl>
        <p className="text-caption text-text-muted">{vatNote}</p>
        {Object.keys(errors).some((k) => errors[k as CheckoutField]) ? (
          <p role="alert" className="text-body-sm text-error">
            {t('errorSummary')}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="text-body-sm text-error">
            {t(`failures.${failure}`)}{' '}
            {failure !== 'generic' && failure !== 'rate_limited' ? (
              <Link href="/cart" className="underline">
                {t('summary.edit')}
              </Link>
            ) : null}
          </p>
        ) : null}
        <Button type="submit" size="lg" disabled={pending} className="w-full">
          {pending ? t('submitting') : t('submit')}
        </Button>
        <Link href="/cart" className="text-center text-body-sm text-text-muted underline">
          {t('summary.edit')}
        </Link>
      </aside>
    </form>
  );
}
