'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { validateAddress, type AddressErrors, type AddressInput } from '@/domain/account';
import { COUNTIES } from '@/domain/romania';
import { useRouter } from '@/i18n/navigation';
import { deleteAddressAction, saveAddressAction } from '@/server/account/actions';

export type SavedAddress = AddressInput & { id: string };

const EMPTY: AddressInput = {
  firstName: '',
  lastName: '',
  phone: '',
  county: '',
  city: '',
  street: '',
  details: '',
  postalCode: '',
  isDefault: false,
};

/** List of saved addresses with an inline form for adding and editing. */
export function AddressManager({ addresses }: { addresses: SavedAddress[] }) {
  const t = useTranslations('account.addresses');
  const router = useRouter();
  const [editing, setEditing] = useState<SavedAddress | 'new' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const remove = (a: SavedAddress) => {
    if (!window.confirm(t('deleteConfirm'))) return;
    start(async () => {
      await deleteAddressAction(a.id).catch(() => null);
      setStatus(t('deleted'));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {addresses.length === 0 && !editing ? <p className="text-text-muted">{t('empty')}</p> : null}
      {addresses.length ? (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="address-list">
          {addresses.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4"
            >
              <address className="text-body-sm not-italic">
                <strong className="font-medium">
                  {a.firstName} {a.lastName}
                </strong>
                <br />
                {a.street}
                {a.details ? <>, {a.details}</> : null}
                <br />
                {a.postalCode} {a.city}, {a.county}
                <br />
                {a.phone}
              </address>
              {a.isDefault ? (
                <span className="text-caption font-semibold text-accent-pine">{t('default')}</span>
              ) : null}
              <div className="flex gap-4 text-body-sm">
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setStatus(null);
                    setEditing(a);
                  }}
                >
                  {t('edit')}
                </button>
                <button
                  type="button"
                  className="underline"
                  disabled={pending}
                  onClick={() => remove(a)}
                >
                  {t('delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <div role="status" className="empty:hidden text-body-sm text-success">
        {status}
      </div>
      {editing ? (
        <AddressForm
          // A fresh form (fresh state) for every address that is opened.
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? EMPTY : editing}
          addressId={editing === 'new' ? undefined : editing.id}
          onDone={() => {
            setEditing(null);
            setStatus(t('saved'));
            router.refresh();
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setStatus(null);
              setEditing('new');
            }}
          >
            {t('add')}
          </Button>
        </div>
      )}
    </div>
  );
}

function AddressForm({
  initial,
  addressId,
  onDone,
  onCancel,
}: {
  initial: AddressInput;
  addressId?: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('account.addresses');
  const tf = useTranslations('checkout.fields');
  const te = useTranslations('account.errors');
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<AddressInput>({
    ...initial,
    details: initial.details ?? '',
  });
  const [errors, setErrors] = useState<AddressErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof AddressInput>(k: K, v: AddressInput[K]) => {
    setValues((x) => ({ ...x, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };
  const err = (k: keyof AddressInput) => {
    const c = errors[k];
    return c ? te(c === 'too_long' || c === 'invalid' ? c : 'required') : undefined;
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFailure(null);
    const { errors: found } = validateAddress(values);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    start(async () => {
      const res = await saveAddressAction(values, addressId).catch(() => null);
      if (res?.ok) onDone();
      else if (res && Object.keys(res.errors).length) setErrors(res.errors);
      else setFailure(res && !res.ok && res.failure === 'too_many' ? t('tooMany') : t('generic'));
    });
  };

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      aria-label={addressId ? t('edit') : t('add')}
      className="flex max-w-xl flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-4"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="firstName"
          label={tf('firstName')}
          autoComplete="given-name"
          value={values.firstName}
          onChange={(e) => set('firstName', e.target.value)}
          error={err('firstName')}
        />
        <Input
          name="lastName"
          label={tf('lastName')}
          autoComplete="family-name"
          value={values.lastName}
          onChange={(e) => set('lastName', e.target.value)}
          error={err('lastName')}
        />
      </div>
      <Input
        name="phone"
        type="tel"
        label={tf('phone')}
        hint={tf('phoneHint')}
        autoComplete="tel"
        value={values.phone}
        onChange={(e) => set('phone', e.target.value)}
        error={err('phone')}
      />
      <Select
        name="county"
        label={tf('county')}
        value={values.county}
        onChange={(e) => set('county', e.target.value)}
        error={err('county')}
      >
        <option value="">{tf('countyPlaceholder')}</option>
        {COUNTIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>
      <Input
        name="city"
        label={tf('city')}
        autoComplete="address-level2"
        value={values.city}
        onChange={(e) => set('city', e.target.value)}
        error={err('city')}
      />
      <Input
        name="street"
        label={tf('street')}
        autoComplete="address-line1"
        value={values.street}
        onChange={(e) => set('street', e.target.value)}
        error={err('street')}
      />
      <Input
        name="details"
        label={tf('details')}
        autoComplete="address-line2"
        value={values.details}
        onChange={(e) => set('details', e.target.value)}
        error={err('details')}
      />
      <Input
        name="postalCode"
        label={tf('postalCode')}
        hint={tf('postalHint')}
        autoComplete="postal-code"
        inputMode="numeric"
        value={values.postalCode}
        onChange={(e) => set('postalCode', e.target.value)}
        error={err('postalCode')}
      />
      <Checkbox
        name="isDefault"
        checked={values.isDefault}
        onChange={(e) => set('isDefault', e.target.checked)}
        label={t('makeDefault')}
      />
      {failure ? (
        <p role="alert" className="text-body-sm text-error">
          {failure}
        </p>
      ) : null}
      <div className="flex gap-3">
        <Button type="submit" loading={pending}>
          {pending ? t('saving') : t('save')}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
