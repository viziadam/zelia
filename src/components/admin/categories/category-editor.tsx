'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormSeoSnippet } from '@/components/admin/seo/seo-snippet';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input, Select } from '@/components/ui';
import { PRODUCT_LOCALES } from '@/domain/product-form';
import type { CategoryFormInput } from '@/domain/category-form';
import {
  removeCategoryImageAction,
  saveCategoryAction,
  type SaveCategoryState,
} from '@/server/admin/taxonomy-actions';

type Props = {
  categoryId: string | null;
  initial: CategoryFormInput;
  imageUrl: string | null;
  parents: { id: string; label: string }[];
  attributes: { id: string; name: string }[];
  /** Other categories that can be linked as related. */
  relatedOptions: { id: string; label: string }[];
  justCreated: boolean;
};

export function CategoryEditor({
  categoryId,
  initial,
  imageUrl,
  parents,
  attributes,
  relatedOptions,
  justCreated,
}: Props) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SaveCategoryState | null>(null);
  const errors = result && !result.ok ? result.errors : {};
  const failure = result && !result.ok ? result.failure : undefined;
  const err = (key: string) => (errors[key] ? t(`categories.error.${errors[key]}`) : undefined);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      setResult((await saveCategoryAction(categoryId, fd)) ?? { ok: true });
      router.refresh();
    });
  }

  const failureText = failure
    ? t(`categories.error.${failure}`, {
        locale:
          result && !result.ok && result.slugLocale
            ? t(`categories.lang.${result.slugLocale}`)
            : '',
      })
    : null;

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/categories"
            className="text-body-sm text-text-muted underline-offset-2 hover:underline"
          >
            ← {t('categories.back')}
          </Link>
          <h1 className="text-h3">
            {categoryId ? t('categories.editTitle') : t('categories.newTitle')}
          </h1>
        </div>
        <Button type="submit" loading={pending}>
          {pending ? t('categories.saving') : t('categories.save')}
        </Button>
      </header>

      <div role="status" className="min-h-6 text-body-sm">
        {result?.ok ? (
          <p className="text-success">{t('categories.saved')}</p>
        ) : justCreated && !result ? (
          <p className="text-success">{t('categories.created')}</p>
        ) : null}
      </div>
      {result && !result.ok ? (
        <p
          role="alert"
          className="rounded-md border-l-4 border-error bg-accent-clay-soft px-3 py-2 text-body-sm text-error"
        >
          {failureText ?? t('categories.error.errorsSummary')}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          name="key"
          label={t('categories.field.key')}
          hint={t('categories.field.keyHint')}
          defaultValue={initial.key}
          error={err('key')}
          required
        />
        <Select
          name="parentId"
          label={t('categories.field.parent')}
          defaultValue={initial.parentId}
        >
          <option value="">{t('categories.field.parentNone')}</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
        <Checkbox
          name="enabled"
          label={t('categories.field.enabled')}
          defaultChecked={initial.enabled}
        />
        <Checkbox
          name="showInMenu"
          label={t('categories.field.showInMenu')}
          defaultChecked={initial.showInMenu}
        />
      </div>

      {PRODUCT_LOCALES.map((l) => (
        <fieldset
          key={l}
          className="flex flex-col gap-3 rounded-lg border border-border-subtle p-4"
        >
          <legend className="px-1 text-body-sm font-semibold">
            {t(l === 'ro' ? 'categories.lang.ro' : `categories.lang.${l}`)}
          </legend>
          {l !== 'ro' ? (
            <p className="text-caption text-text-muted">{t('categories.lang.optional')}</p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              name={`tr.${l}.name`}
              label={t('categories.field.name')}
              defaultValue={initial.translations[l].name}
              error={err(`translations.${l}.name`)}
              required={l === 'ro'}
            />
            <Input
              name={`tr.${l}.slug`}
              label={t('categories.field.slug')}
              hint={t('categories.field.slugHint')}
              defaultValue={initial.translations[l].slug}
              error={
                failure === 'slug_taken' && result && !result.ok && result.slugLocale === l
                  ? t('categories.error.slug_taken', { locale: t(`categories.lang.${l}`) })
                  : err(`translations.${l}.slug`)
              }
            />
          </div>
          <TextArea
            name={`tr.${l}.description`}
            label={t('categories.field.description')}
            defaultValue={initial.translations[l].description}
            rows={3}
            error={err(`translations.${l}.description`)}
          />
          <TextArea
            name={`tr.${l}.categoryBottomText`}
            label={t('categories.field.bottomText')}
            hint={t('categories.field.bottomTextHint')}
            defaultValue={initial.translations[l].categoryBottomText}
            rows={5}
            error={err(`translations.${l}.categoryBottomText`)}
          />
          <TextArea
            name={`tr.${l}.popularSearches`}
            label={t('categories.field.popularSearches')}
            hint={t('categories.field.popularSearchesHint')}
            defaultValue={initial.translations[l].popularSearches}
            rows={3}
          />
          <Input
            name={`tr.${l}.seoTitle`}
            label={t('categories.field.seoTitle')}
            defaultValue={initial.translations[l].seoTitle}
            maxLength={120}
          />
          <TextArea
            name={`tr.${l}.seoDescription`}
            label={t('categories.field.seoDescription')}
            defaultValue={initial.translations[l].seoDescription}
            rows={2}
          />
          <FormSeoSnippet
            titleName={`tr.${l}.seoTitle`}
            descriptionName={`tr.${l}.seoDescription`}
            fallbackTitleName={`tr.${l}.name`}
            fallbackDescriptionName={`tr.${l}.description`}
            url={`/${l === 'ro' ? '' : `${l}/`}${initial.translations[l].slug || '…'}`}
          />
        </fieldset>
      ))}

      <fieldset className="flex flex-col gap-2 rounded-lg border border-border-subtle p-4">
        <legend className="px-1 text-body-sm font-semibold">
          {t('categories.field.attributes')}
        </legend>
        <p className="text-caption text-text-muted">{t('categories.field.attributesHint')}</p>
        {attributes.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('categories.field.noAttributes')}</p>
        ) : (
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {attributes.map((a) => (
              <li key={a.id}>
                <Checkbox
                  name="attributeIds"
                  value={a.id}
                  label={a.name}
                  defaultChecked={initial.attributeIds.includes(a.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2 rounded-lg border border-border-subtle p-4">
        <legend className="px-1 text-body-sm font-semibold">{t('categories.field.related')}</legend>
        <p className="text-caption text-text-muted">{t('categories.field.relatedHint')}</p>
        {relatedOptions.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('categories.field.noRelatedOptions')}</p>
        ) : (
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {relatedOptions.map((c) => (
              <li key={c.id}>
                <Checkbox
                  name="relatedCategoryIds"
                  value={c.id}
                  label={c.label}
                  defaultChecked={initial.relatedCategoryIds.includes(c.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <ImageSection categoryId={categoryId} imageUrl={imageUrl} />
    </form>
  );
}

function ImageSection({
  categoryId,
  imageUrl,
}: {
  categoryId: string | null;
  imageUrl: string | null;
}) {
  const t = useAdminT();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [pending, start] = useTransition();

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file || !categoryId) return;
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set('file', file);
      const res = await fetch(`/api/admin/categories/${categoryId}/image`, {
        method: 'POST',
        body,
      });
      if (res.ok) {
        if (fileRef.current) fileRef.current.value = '';
        router.refresh();
      } else {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? '';
        const known = ['not_image', 'too_large', 'not_found'].includes(code) ? code : 'generic';
        setMessage({ tone: 'error', text: t(`categories.imageError.${known}`) });
      }
    } catch {
      setMessage({ tone: 'error', text: t('categories.imageError.generic') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-border-subtle p-4">
      <legend className="px-1 text-body-sm font-semibold">{t('categories.field.image')}</legend>
      {!categoryId ? (
        <p className="text-body-sm text-text-muted">{t('categories.field.saveFirst')}</p>
      ) : (
        <>
          {imageUrl ? (
            <div className="relative h-40 w-64 overflow-hidden rounded-md bg-surface-sand">
              <Image
                src={imageUrl}
                alt=""
                fill
                unoptimized
                sizes="256px"
                className="object-cover"
              />
            </div>
          ) : (
            <p className="text-body-sm text-text-muted">{t('categories.field.noImage')}</p>
          )}
          <label className="flex flex-col gap-1.5 text-body-sm font-medium">
            {t('categories.field.imageUpload')}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" />
            <span className="text-caption font-normal text-text-muted">
              {t('categories.field.imageHint')}
            </span>
          </label>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" loading={busy} onClick={upload}>
              {t('categories.field.imageUpload')}
            </Button>
            {imageUrl ? (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await removeCategoryImageAction(categoryId);
                    router.refresh();
                  })
                }
              >
                {t('categories.field.imageRemove')}
              </Button>
            ) : null}
          </div>
          <p role="status" className="text-body-sm text-error">
            {message?.text ?? ''}
          </p>
        </>
      )}
    </fieldset>
  );
}

function TextArea({
  name,
  label,
  defaultValue,
  rows,
  hint,
  error,
}: {
  name: string;
  label: string;
  defaultValue: string;
  rows: number;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        rows={rows}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        className={
          'w-full rounded-md border bg-surface px-3 py-2 text-body text-text ' +
          (error ? 'border-error' : 'border-border-control')
        }
      />
      {hint ? <p className="text-caption text-text-muted">{hint}</p> : null}
      {error ? <p className="text-caption text-error">{error}</p> : null}
    </div>
  );
}
