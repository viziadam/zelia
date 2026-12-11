'use client';

import { Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, controlBorder, controlClasses } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { REVIEW_LIMITS, type ReviewErrors } from '@/domain/review';
import { cn } from '@/lib/cn';
import { submitReviewAction } from '@/server/review-actions';

/** The review form behind the signed link: a star rating, an optional title, the text and the name. */
export function ReviewForm({ token, defaultName }: { token: string; defaultName: string }) {
  const t = useTranslations('reviews.write');
  const locale = useLocale();
  const [rating, setRating] = useState<number | null>(null);
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFailure(null);
    start(async () => {
      const res = await submitReviewAction(locale, token, {
        rating,
        title: String(fd.get('title') ?? ''),
        body: String(fd.get('body') ?? ''),
        authorName: String(fd.get('authorName') ?? ''),
      }).catch(() => null);
      if (res?.ok) {
        setDone(true);
        setErrors({});
      } else if (res?.code === 'validation') setErrors(res.errors ?? {});
      else {
        setErrors({});
        setFailure(res?.code ?? 'invalid');
      }
    });
  };

  if (done)
    return (
      <p
        role="status"
        data-testid="review-success"
        className="rounded-md border border-border-subtle bg-surface-sand p-4 text-body-sm"
      >
        {t('success')}
      </p>
    );

  const fieldError = (k: keyof ReviewErrors) => (errors[k] ? t(`errors.${errors[k]}`) : undefined);
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {failure ? (
        <p role="alert" className="rounded-md border border-error p-3 text-body-sm text-error">
          {t(`errors.${failure}`)}
        </p>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-body-sm font-medium">{t('rating')}</legend>
        <div className="flex items-center gap-3">
          <div className="flex gap-1" role="radiogroup" aria-label={t('rating')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                className="cursor-pointer rounded-md p-1 focus-within:ring-2 focus-within:ring-focus"
              >
                <input
                  type="radio"
                  name="rating"
                  value={n}
                  checked={rating === n}
                  onChange={() => setRating(n)}
                  className="sr-only"
                  aria-label={t('ratingOption', { count: n })}
                />
                <Star
                  aria-hidden
                  strokeWidth={1.5}
                  className={cn(
                    'size-8',
                    rating !== null && n <= rating
                      ? 'fill-current text-accent-clay'
                      : 'text-border-control',
                  )}
                />
              </label>
            ))}
          </div>
          {rating ? (
            <span className="text-body-sm text-text-muted">
              {t('ratingOption', { count: rating })}
            </span>
          ) : null}
        </div>
        {errors.rating ? (
          <p role="alert" className="text-caption text-error">
            {t('errors.rating')}
          </p>
        ) : null}
      </fieldset>
      <Input
        name="title"
        label={t('titleLabel')}
        maxLength={REVIEW_LIMITS.title}
        error={fieldError('title')}
      />
      <Field label={t('body')} hint={t('bodyHint')} error={fieldError('body')}>
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="body"
            rows={5}
            maxLength={REVIEW_LIMITS.body}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn(controlClasses, controlBorder(errors.body), 'h-auto py-2')}
          />
        )}
      </Field>
      <Input
        name="authorName"
        label={t('name')}
        hint={t('nameHint')}
        defaultValue={defaultName}
        autoComplete="name"
        maxLength={REVIEW_LIMITS.name}
        error={fieldError('authorName')}
      />
      <Button type="submit" disabled={pending} className="self-start">
        {t('submit')}
      </Button>
    </form>
  );
}
