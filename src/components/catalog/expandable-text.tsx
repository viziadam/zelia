'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { cn } from '@/lib/cn';

/** Short description clamped to two lines with a "more" toggle (SPEC 4.3). */
export function ExpandableText({ text, className }: { text: string; className?: string }) {
  const t = useTranslations('catalog');
  const [open, setOpen] = useState(false);
  const id = useId();
  // Roughly two lines of the clamp width; shorter text needs no toggle.
  const long = text.length > 140;
  return (
    <div className={className}>
      <p id={id} className={cn('text-body-sm text-text-muted', !open && 'line-clamp-2')}>
        {text}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="mt-1 text-body-sm underline underline-offset-4"
        >
          {open ? t('readLess') : t('readMore')}
        </button>
      ) : null}
    </div>
  );
}
