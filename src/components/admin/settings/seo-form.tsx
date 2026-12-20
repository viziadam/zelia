'use client';

import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  renderTemplate,
  SEO_PAGE_TYPES,
  SEO_VARIABLES,
  type SeoPageType,
  type SeoTemplates,
} from '@/domain/seo-templates';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { Input, Select } from '@/components/ui';
import { saveIndexingAction, saveSeoTemplatesAction } from '@/server/admin/settings-actions';
import { SnippetCard } from '../seo/seo-snippet';
import { FormStatus, SaveButton, SettingsCard, textarea, useSettingsForm } from './form-kit';

type Sample = Record<(typeof SEO_VARIABLES)[number], string>;

function TemplateRow({
  locale,
  type,
  values,
  sample,
  err,
}: {
  locale: AppLocale;
  type: SeoPageType;
  values: { title: string; description: string };
  sample: Sample;
  err: (field: string) => string | undefined;
}) {
  const t = useAdminT();
  const [title, setTitle] = useState(values.title);
  const [description, setDescription] = useState(values.description);
  // Page types without a product or category show only the variables that make sense for them.
  const vars = type === 'home' ? { store: sample.store } : sample;
  const prefix = `${locale}.${type}`;
  return (
    <div className="flex flex-col gap-3 border-t border-border-subtle pt-4" data-testid={prefix}>
      <h3 className="text-h6">{t(`settings.seo.type.${type}`)}</h3>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Input
            label={t('settings.seo.titleTemplate')}
            name={`${prefix}.title`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            error={err(`${prefix}.title`)}
            maxLength={200}
          />
          <label className="flex flex-col gap-1.5 text-body-sm font-medium">
            {t('settings.seo.descriptionTemplate')}
            <textarea
              name={`${prefix}.description`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={400}
              className={textarea}
              aria-invalid={err(`${prefix}.description`) ? true : undefined}
            />
            {err(`${prefix}.description`) ? (
              <span className="text-caption text-error">{err(`${prefix}.description`)}</span>
            ) : null}
          </label>
        </div>
        <SnippetCard
          title={renderTemplate(title, vars)}
          description={renderTemplate(description, vars)}
          url={`example.ro${locale === 'ro' ? '' : `/${locale}`}/…`}
        />
      </div>
    </div>
  );
}

/** Title/description templates per language and page type (S5.1), with a live Google-result preview. */
export function SeoTemplatesForm({
  templates,
  storeName,
}: {
  templates: SeoTemplates;
  storeName: string;
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveSeoTemplatesAction);
  const [locale, setLocale] = useState<AppLocale>('ro');
  const sample: Sample = {
    name: t('settings.seo.sample.name'),
    brand: t('settings.seo.sample.brand'),
    category: t('settings.seo.sample.category'),
    price: t('settings.seo.sample.price'),
    store: storeName || t('settings.seo.sample.store'),
    excerpt: t('settings.seo.sample.excerpt'),
  };
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('settings.tabs.seo')}>
      <FormStatus message={message} />
      <SettingsCard title={t('settings.seo.title')} hint={t('settings.seo.hint')}>
        <p className="text-body-sm">
          {t('settings.seo.variables')}{' '}
          {SEO_VARIABLES.map((v) => (
            <code key={v} className="mx-0.5 rounded bg-surface-sand px-1.5 py-0.5 text-caption">
              {`{${v}}`}
            </code>
          ))}
        </p>
        <p className="text-caption text-text-muted">{t('settings.seo.overrideHint')}</p>
        <div role="tablist" aria-label={t('settings.seo.language')} className="flex gap-2">
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={l === locale}
              onClick={() => setLocale(l)}
              className={
                'inline-flex h-9 items-center rounded-full border px-3.5 text-body-sm ' +
                (l === locale
                  ? 'border-primary bg-primary text-surface'
                  : 'border-border-control bg-surface hover:bg-surface-sand')
              }
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        {LOCALES.map((l) => (
          // Every language stays in the DOM (hidden), so one save submits all of them.
          <div key={l} className={l === locale ? 'flex flex-col gap-4' : 'hidden'}>
            {SEO_PAGE_TYPES.map((type) => (
              <TemplateRow
                key={type}
                locale={l}
                type={type}
                values={templates[l][type]}
                sample={sample}
                err={err}
              />
            ))}
          </div>
        ))}
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}

/** What an archived product's address answers, and the IndexNow key (S5.3). */
export function IndexingForm({
  values,
  indexNowConfigured,
}: {
  values: { removedProducts: 'redirect' | 'gone'; indexNowKey: string };
  indexNowConfigured: boolean;
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveIndexingAction);
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={t('settings.indexing.title')}
    >
      <FormStatus message={message} />
      <SettingsCard title={t('settings.indexing.title')} hint={t('settings.indexing.hint')}>
        <Select
          label={t('settings.indexing.removed')}
          name="removedProducts"
          defaultValue={values.removedProducts}
          error={err('removedProducts')}
          hint={t('settings.indexing.removedHint')}
        >
          <option value="redirect">{t('settings.indexing.removedRedirect')}</option>
          <option value="gone">{t('settings.indexing.removedGone')}</option>
        </Select>
        <Input
          label={t('settings.indexing.indexNow')}
          name="indexNowKey"
          defaultValue={values.indexNowKey}
          error={err('indexNowKey')}
          hint={t('settings.indexing.indexNowHint')}
          maxLength={128}
        />
        <p className="text-caption text-text-muted" data-testid="indexnow-status">
          {indexNowConfigured
            ? t('settings.indexing.indexNowOn')
            : t('settings.indexing.indexNowOff')}
        </p>
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
