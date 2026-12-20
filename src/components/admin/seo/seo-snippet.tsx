'use client';

import { useEffect, useRef, useState } from 'react';
import { useAdminStoreName, useAdminT } from '@/admin/i18n-client';
import { seoLength, type SeoLengthKind, type SeoLengthStatus } from '@/domain/seo-templates';

const TONE: Record<SeoLengthStatus, string> = {
  empty: 'text-text-muted',
  short: 'text-accent-clay-text',
  ok: 'text-accent-pine',
  long: 'text-accent-clay-text',
};

/** "52 / 30–60" with a status word; the colour is never the only signal. */
export function LengthHint({ kind, text }: { kind: SeoLengthKind; text: string }) {
  const t = useAdminT();
  const r = seoLength(kind, text);
  return (
    <span className={`text-caption ${TONE[r.status]}`} data-testid={`seo-length-${kind}`}>
      {r.length} / {r.min}–{r.max} · {t(`seo.length.${r.status}`)}
    </span>
  );
}

/** A Google-result look-alike: title, address and description with length guidance. */
export function SnippetCard({
  title,
  description,
  url,
  placeholderTitle,
  placeholderDescription,
}: {
  title: string;
  description: string;
  url: string;
  placeholderTitle?: string;
  placeholderDescription?: string;
}) {
  const t = useAdminT();
  const shownTitle = title.trim() || placeholderTitle || '';
  const shownDescription = description.trim() || placeholderDescription || '';
  return (
    <div
      className="flex flex-col gap-1 rounded-md border border-border-subtle bg-surface-sand p-3"
      data-testid="seo-snippet"
    >
      <p className="text-caption font-medium text-text-muted">{t('seo.snippet.preview')}</p>
      <p className="truncate text-caption text-accent-pine">{url}</p>
      <p
        className={`line-clamp-2 text-body font-medium text-primary ${title.trim() ? '' : 'opacity-70'}`}
        data-testid="seo-snippet-title"
      >
        {shownTitle || t('seo.snippet.noTitle')}
      </p>
      <p
        className={`line-clamp-3 text-body-sm text-text ${description.trim() ? '' : 'opacity-70'}`}
        data-testid="seo-snippet-description"
      >
        {shownDescription || t('seo.snippet.noDescription')}
      </p>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        <LengthHint kind="title" text={shownTitle} />
        <LengthHint kind="description" text={shownDescription} />
      </div>
    </div>
  );
}

/**
 * Live preview for an editor whose SEO fields are plain inputs of the surrounding `<form>`: it reads the
 * two fields by name on every input, so the editors need no extra state.
 */
export function FormSeoSnippet({
  titleName,
  descriptionName,
  url,
  fallbackTitleName,
  fallbackDescriptionName,
}: {
  titleName: string;
  descriptionName: string;
  url: string;
  /** Fields whose value the shop uses while the SEO field is empty (the name, the short text). */
  fallbackTitleName?: string;
  fallbackDescriptionName?: string;
}) {
  const store = useAdminStoreName();
  const ref = useRef<HTMLDivElement>(null);
  const [v, setV] = useState({ title: '', description: '', fbTitle: '', fbDescription: '' });
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const read = () => {
      const f = (n: string) => {
        const el = form.elements.namedItem(n);
        return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : '';
      };
      setV({
        title: f(titleName),
        description: f(descriptionName),
        fbTitle: fallbackTitleName ? f(fallbackTitleName) : '',
        fbDescription: fallbackDescriptionName ? f(fallbackDescriptionName) : '',
      });
    };
    read();
    form.addEventListener('input', read);
    return () => form.removeEventListener('input', read);
  }, [titleName, descriptionName, fallbackTitleName, fallbackDescriptionName]);
  const custom = v.title.trim();
  const title =
    custom && store && !custom.toLowerCase().includes(store.toLowerCase())
      ? `${custom} | ${store}`
      : custom;
  return (
    <div ref={ref}>
      <SnippetCard
        title={title}
        description={v.description}
        url={url}
        placeholderTitle={v.fbTitle && store ? `${v.fbTitle} | ${store}` : v.fbTitle}
        placeholderDescription={v.fbDescription}
      />
    </div>
  );
}
