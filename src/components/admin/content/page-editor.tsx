'use client';

import { FormSeoSnippet } from '@/components/admin/seo/seo-snippet';
import { useRef, useState, type RefObject } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Checkbox, Input } from '@/components/ui';
import { sanitizePageHtml } from '@/domain/legal';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { savePageAction } from '@/server/admin/content-actions';

type Fields = { title: string; body: string; seoTitle: string; seoDescription: string };
type Props = {
  id: string;
  published: boolean;
  /** Per language: the editable fields and the (read-only) address of the page. */
  locales: Record<AppLocale, Fields & { slug: string }>;
};

type Tool = { id: string; open: string; close: string; block?: boolean };
const TOOLS: Tool[] = [
  { id: 'bold', open: '<strong>', close: '</strong>' },
  { id: 'italic', open: '<em>', close: '</em>' },
  { id: 'h2', open: '<h2>', close: '</h2>', block: true },
  { id: 'h3', open: '<h3>', close: '</h3>', block: true },
  { id: 'ul', open: '<ul>\n<li>', close: '</li>\n</ul>', block: true },
  { id: 'ol', open: '<ol>\n<li>', close: '</li>\n</ol>', block: true },
  { id: 'link', open: '<a href="https://">', close: '</a>' },
];

/** Wraps the selection of a textarea in tags and returns the new value and the selection to restore. */
function wrapSelection(el: HTMLTextAreaElement, tool: Tool, sampleText: string) {
  const { selectionStart: s, selectionEnd: e, value } = el;
  const selected = value.slice(s, e) || sampleText;
  const lead = tool.block && s > 0 && value[s - 1] !== '\n' ? '\n' : '';
  const next = value.slice(0, s) + lead + tool.open + selected + tool.close + value.slice(e);
  const from = s + lead.length + tool.open.length;
  return { next, from, to: from + selected.length };
}

export function BodyEditor({
  name,
  value,
  onChange,
  error,
  inputRef,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const t = useAdminT();
  const apply = (tool: Tool) => {
    const el = inputRef.current;
    if (!el) return;
    const { next, from, to } = wrapSelection(el, tool, t(`content.tool.${tool.id}Sample`));
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from, to);
    });
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${name}-field`} className="text-body-sm font-medium">
        {t('content.page.body')}
      </label>
      <div role="toolbar" aria-label={t('content.page.toolbar')} className="flex flex-wrap gap-1.5">
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            onClick={() => apply(tool)}
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-border-control px-2.5 text-body-sm hover:bg-surface-sand"
          >
            {t(`content.tool.${tool.id}`)}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <textarea
          id={`${name}-field`}
          ref={inputRef}
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={16}
          spellCheck
          aria-invalid={error ? true : undefined}
          aria-describedby={`${name}-hint`}
          className={`${textarea} min-h-80 font-mono`}
        />
        <div className="flex flex-col gap-1.5">
          <p className="text-caption font-medium text-text-muted uppercase">
            {t('content.page.preview')}
          </p>
          <div
            className="flex min-h-80 flex-col gap-4 rounded-md border border-border-subtle bg-surface-sand p-4 text-body [&_a]:text-accent-pine [&_a]:underline [&_h2]:mt-4 [&_h2]:text-h4 [&_h3]:text-h5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
            data-testid={`${name}-preview`}
            dangerouslySetInnerHTML={{ __html: sanitizePageHtml(value) }}
          />
        </div>
      </div>
      <p id={`${name}-hint`} className="text-caption text-text-muted">
        {t('content.page.bodyHint')}
      </p>
      {error ? <p className="text-caption text-error">{error}</p> : null}
    </div>
  );
}

export function PageEditor({ id, published, locales }: Props) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(savePageAction);
  const [active, setActive] = useState<AppLocale>('ro');
  const [values, setValues] = useState(locales);
  const refs = {
    ro: useRef<HTMLTextAreaElement | null>(null),
    hu: useRef<HTMLTextAreaElement | null>(null),
    en: useRef<HTMLTextAreaElement | null>(null),
  };
  const set = (l: AppLocale, field: keyof Fields, v: string) =>
    setValues((cur) => ({ ...cur, [l]: { ...cur[l], [field]: v } }));
  const hasError = (l: AppLocale) =>
    (['title', 'body', 'seoTitle', 'seoDescription'] as const).some((f) => err(`${l}.${f}`));

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label={t('content.page.form')}>
      <input type="hidden" name="id" value={id} />
      <FormStatus message={message} />
      <div role="tablist" aria-label={t('content.page.languages')} className="flex gap-2">
        {LOCALES.map((l) => (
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

      {LOCALES.map((l) => (
        <div
          key={l}
          role="tabpanel"
          id={`panel-${l}`}
          aria-labelledby={`tab-${l}`}
          hidden={active !== l}
        >
          <SettingsCard title={t(`content.lang.${l}`)}>
            <Input
              label={t('content.page.slug')}
              value={values[l].slug}
              readOnly
              hint={t('content.page.slugHint')}
            />
            <Input
              label={t('content.page.title')}
              name={`${l}.title`}
              value={values[l].title}
              onChange={(e) => set(l, 'title', e.target.value)}
              error={err(`${l}.title`)}
              maxLength={200}
            />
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
              url={`/${l === 'ro' ? '' : `${l}/`}pages/…`}
            />
          </SettingsCard>
        </div>
      ))}

      <SettingsCard title={t('content.page.visibility')}>
        <Checkbox name="published" defaultChecked={published} label={t('content.page.published')} />
      </SettingsCard>
      <SaveButton pending={pending} />
    </form>
  );
}
