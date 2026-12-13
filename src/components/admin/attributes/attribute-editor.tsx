'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input, Select } from '@/components/ui';
import {
  ATTRIBUTE_TYPES,
  emptyOption,
  type AttributeFormInput,
  type AttributeTypeValue,
  type OptionInput,
} from '@/domain/attribute-form';
import { PRODUCT_LOCALES } from '@/domain/product-form';
import { saveAttributeAction, type SaveAttributeState } from '@/server/admin/taxonomy-actions';

type Row = OptionInput & { rowKey: number };

export function AttributeEditor({
  attributeId,
  initial,
  typeLocked,
  productCount,
  justCreated,
}: {
  attributeId: string | null;
  initial: AttributeFormInput;
  typeLocked: boolean;
  productCount: number;
  justCreated: boolean;
}) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SaveAttributeState | null>(null);
  const [type, setType] = useState<AttributeTypeValue>(initial.type);
  const [rows, setRows] = useState<Row[]>(initial.options.map((o, i) => ({ ...o, rowKey: i })));
  const [nextKey, setNextKey] = useState(initial.options.length);
  const errors = result && !result.ok ? result.errors : {};
  const failure = result && !result.ok ? result.failure : undefined;
  const err = (key: string) => (errors[key] ? t(`attributes.error.${errors[key]}`) : undefined);
  const hasOptions = type === 'SELECT' || type === 'COLOR';

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      setResult((await saveAttributeAction(attributeId, fd)) ?? { ok: true });
      router.refresh();
    });
  }

  const move = (i: number, d: -1 | 1) =>
    setRows((cur) => {
      const next = [...cur];
      const [x] = next.splice(i, 1);
      next.splice(i + d, 0, x!);
      return next;
    });

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/attributes"
            className="text-body-sm text-text-muted underline-offset-2 hover:underline"
          >
            ← {t('attributes.back')}
          </Link>
          <h1 className="text-h3">
            {attributeId ? t('attributes.editTitle') : t('attributes.newTitle')}
          </h1>
        </div>
        <Button type="submit" loading={pending}>
          {pending ? t('attributes.saving') : t('attributes.save')}
        </Button>
      </header>
      <div role="status" className="min-h-6 text-body-sm">
        {result?.ok ? (
          <p className="text-success">{t('attributes.saved')}</p>
        ) : justCreated && !result ? (
          <p className="text-success">{t('attributes.created')}</p>
        ) : null}
      </div>
      {result && !result.ok ? (
        <p
          role="alert"
          className="rounded-md border-l-4 border-error bg-accent-clay-soft px-3 py-2 text-body-sm text-error"
        >
          {failure ? t(`attributes.error.${failure}`) : t('attributes.error.errorsSummary')}
        </p>
      ) : null}
      {productCount > 0 ? (
        <p className="text-body-sm text-text-muted">
          {t('attributes.field.productsUsing', { count: productCount })}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          name="key"
          label={t('attributes.field.key')}
          hint={t('attributes.field.keyHint')}
          defaultValue={initial.key}
          error={err('key')}
          required
        />
        <Select
          name="type"
          label={t('attributes.field.type')}
          hint={typeLocked ? t('attributes.field.typeLocked') : undefined}
          value={type}
          disabled={typeLocked}
          onChange={(e) => setType(e.target.value as AttributeTypeValue)}
          error={err('type')}
        >
          {ATTRIBUTE_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`attributes.type.${x}`)}
            </option>
          ))}
        </Select>
        {typeLocked ? <input type="hidden" name="type" value={type} /> : null}
        {type === 'NUMBER' ? (
          <Input
            name="unit"
            label={t('attributes.field.unit')}
            defaultValue={initial.unit}
            error={err('unit')}
          />
        ) : null}
        <Checkbox
          name="filterable"
          label={t('attributes.field.filterable')}
          defaultChecked={initial.filterable}
        />
        <Checkbox
          name="isVariantAxis"
          label={t('attributes.field.variantAxis')}
          defaultChecked={initial.isVariantAxis}
        />
      </div>

      <fieldset className="grid gap-4 rounded-lg border border-border-subtle p-4 sm:grid-cols-3">
        <legend className="px-1 text-body-sm font-semibold">{t('attributes.field.name')}</legend>
        {PRODUCT_LOCALES.map((l) => (
          <Input
            key={l}
            name={`names.${l}`}
            label={t(`attributes.lang.${l}`)}
            defaultValue={initial.names[l]}
            error={err(`names.${l}`)}
            required={l === 'ro'}
          />
        ))}
      </fieldset>

      {hasOptions ? (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-border-subtle p-4">
          <legend className="px-1 text-body-sm font-semibold">
            {t('attributes.field.optionsTitle')}
          </legend>
          <p className="text-caption text-text-muted">{t('attributes.field.optionsHint')}</p>
          {rows.map((row, i) => (
            <div
              key={row.rowKey}
              className="flex flex-col gap-2 rounded-md border border-border-subtle p-3"
              data-testid="option-row"
            >
              <input type="hidden" name={`opt.${i}.id`} value={row.id} />
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_1fr]">
                <Input
                  name={`opt.${i}.key`}
                  label={t('attributes.field.optionKey')}
                  defaultValue={row.key}
                  error={err(`options.${i}.key`)}
                />
                {type === 'COLOR' ? (
                  <Input
                    name={`opt.${i}.colorHex`}
                    label={t('attributes.field.optionColor')}
                    defaultValue={row.colorHex}
                    error={err(`options.${i}.colorHex`)}
                  />
                ) : null}
                {PRODUCT_LOCALES.map((l) => (
                  <Input
                    key={l}
                    name={`opt.${i}.name_${l}`}
                    label={`${t('attributes.field.optionName')} (${l.toUpperCase()})`}
                    defaultValue={row.names[l]}
                    error={err(`options.${i}.names.${l}`)}
                  />
                ))}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  {t('attributes.field.optionUp')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, 1)}
                >
                  {t('attributes.field.optionDown')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setRows((cur) => cur.filter((r) => r.rowKey !== row.rowKey))}
                >
                  {t('attributes.field.optionRemove')}
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setRows((cur) => [...cur, { ...emptyOption(), rowKey: nextKey }]);
                setNextKey((k) => k + 1);
              }}
            >
              {t('attributes.field.optionAdd')}
            </Button>
          </div>
        </fieldset>
      ) : null}
    </form>
  );
}
