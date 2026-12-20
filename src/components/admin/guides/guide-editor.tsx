'use client';

import { FormSeoSnippet } from '@/components/admin/seo/seo-snippet';
import { useRef, useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { BodyEditor } from '@/components/admin/content/page-editor';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Checkbox, Input } from '@/components/ui';
import { GUIDE_LOCALES, type GuideFormInput, type GuideLocale } from '@/domain/guides';
import { deleteGuideAction, saveGuideAction } from '@/server/admin/guides-actions';

type Fields = GuideFormInput['translations'][GuideLocale];

export function GuideEditor({
  id,
  initial,
  categories,
}: {
  id: string | null;
  initial: GuideFormInput;
  categories: { id: string; label: string }[];
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveGuideAction);
  const [active, setActive] = useState<GuideLocale>('ro');
  const [values, setValues] = useState(initial.translations);
  const refs = {
    ro: useRef<HTMLTextAreaElement | null>(null),
    hu: useRef<HTMLTextAreaElement | null>(null),
    en: useRef<HTMLTextAreaElement | null>(null),
  };
  const set = (l: GuideLocale, field: keyof Fields, v: string) =>
    setValues((cur) => ({ ...cur, [l]: { ...cur[l], [field]: v } }));
  const hasError = (l: GuideLocale) =>
    (['title', 'slug', 'excerpt', 'body', 'seoTitle', 'seoDescription'] as const).some((f) =>
      err(`${l}.${f}`),
    );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('guides.form')}>
      <input type="hidden" name="id" value={id ?? ''} />
      <FormStatus message={message} />
      <div role="tablist" aria-label={t('content.page.languages')} className="flex gap-2">
        {GUIDE_LOCALES.map((l) => (
          <button
            key={l}
            type="button"
            role="tab"
            id={`tab-${l}`}
            aria-selected={active === l}
            aria-controls={`panel-${l}`}
            onClick={() => setActive(l)}
            className={
              'inline-flex h-10 items-center gap-2 rounded-md border px-4 text-body-sm ' +
              (active === l
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t(`content.lang.${l}`)}
            {hasError(l) ? (
              <span aria-hidden className="text-accent-clay-text">
                !
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {GUIDE_LOCALES.map((l) => (
        <div
          key={l}
          role="tabpanel"
          id={`panel-${l}`}
          aria-labelledby={`tab-${l}`}
          hidden={active !== l}
        >
          <SettingsCard title={t(`content.lang.${l}`)}>
            <p className="text-caption text-text-muted">
              {l === 'ro' ? t('guides.langRo') : t('guides.langOptional')}
            </p>
            <Input
              label={t('guides.field.title')}
              name={`${l}.title`}
              value={values[l].title}
              onChange={(e) => set(l, 'title', e.target.value)}
              error={err(`${l}.title`)}
              maxLength={200}
            />
            <Input
              label={t('guides.field.slug')}
              hint={t('guides.field.slugHint')}
              name={`${l}.slug`}
              value={values[l].slug}
              onChange={(e) => set(l, 'slug', e.target.value)}
              error={err(`${l}.slug`)}
              maxLength={120}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${l}-excerpt`} className="text-body-sm font-medium">
                {t('guides.field.excerpt')}
              </label>
              <textarea
                id={`${l}-excerpt`}
                name={`${l}.excerpt`}
                rows={3}
                value={values[l].excerpt}
                onChange={(e) => set(l, 'excerpt', e.target.value)}
                maxLength={400}
                className={textarea}
              />
              {err(`${l}.excerpt`) ? (
                <p className="text-caption text-error">{err(`${l}.excerpt`)}</p>
              ) : null}
            </div>
            <BodyEditor
              name={`${l}.body`}
              value={values[l].body}
              onChange={(v) => set(l, 'body', v)}
              error={err(`${l}.body`)}
              inputRef={refs[l]}
            />
            <div className="grid gap-4 md:grid-cols-2">
              <Input
                label={t('content.page.seoTitle')}
                name={`${l}.seoTitle`}
                value={values[l].seoTitle}
                onChange={(e) => set(l, 'seoTitle', e.target.value)}
                error={err(`${l}.seoTitle`)}
                maxLength={120}
              />
              <Input
                label={t('content.page.seoDescription')}
                name={`${l}.seoDescription`}
                value={values[l].seoDescription}
                onChange={(e) => set(l, 'seoDescription', e.target.value)}
                error={err(`${l}.seoDescription`)}
                maxLength={320}
              />
            </div>
            <FormSeoSnippet
              titleName={`${l}.seoTitle`}
              descriptionName={`${l}.seoDescription`}
              fallbackTitleName={`${l}.title`}
              fallbackDescriptionName={`${l}.excerpt`}
              url={`/${l === 'ro' ? '' : `${l}/`}${values[l].slug || '…'}`}
            />
          </SettingsCard>
        </div>
      ))}

      <SettingsCard title={t('guides.common')}>
        <Input
          label={t('guides.field.author')}
          name="author"
          defaultValue={initial.author}
          error={err('author')}
          maxLength={120}
        />
        <Input
          label={t('guides.field.cover')}
          hint={t('guides.field.coverHint')}
          name="coverImageUrl"
          defaultValue={initial.coverImageUrl}
          error={err('coverImageUrl')}
          maxLength={500}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="relatedSkus" className="text-body-sm font-medium">
            {t('guides.field.relatedSkus')}
          </label>
          <textarea
            id="relatedSkus"
            name="relatedSkus"
            rows={3}
            defaultValue={initial.relatedSkus}
            className={`${textarea} font-mono`}
          />
          <p className="text-caption text-text-muted">{t('guides.field.relatedSkusHint')}</p>
          {err('relatedSkus') ? (
            <p className="text-caption text-error">{err('relatedSkus')}</p>
          ) : null}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-body-sm font-medium">
            {t('guides.field.relatedCategories')}
          </legend>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {categories.map((c) => (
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
          {err('relatedCategoryIds') ? (
            <p className="text-caption text-error">{err('relatedCategoryIds')}</p>
          ) : null}
        </fieldset>
        <Checkbox
          name="published"
          defaultChecked={initial.published}
          label={t('guides.field.published')}
        />
      </SettingsCard>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SaveButton pending={pending} />
        {id ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (window.confirm(t('guides.deleteConfirm'))) void deleteGuideAction(id);
            }}
          >
            {t('guides.delete')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
