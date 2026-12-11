'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminT } from '@/admin/i18n-client';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Badge, Button, Stars } from '@/components/ui';
import { controlBorder } from '@/components/ui/field';
import type { ReviewStatus } from '@/domain/review';
import { moderateReviewAction, replyToReviewAction } from '@/server/admin/reviews-actions';
import { cn } from '@/lib/cn';

export type ReviewRowData = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  authorName: string;
  status: ReviewStatus;
  reply: string | null;
  createdAt: string;
  locale: string;
  productName: string;
  productSku: string;
  verified: boolean;
};

const BADGE = { PENDING: 'info', APPROVED: 'new', REJECTED: 'low-stock' } as const;

/** One review with its moderation buttons and the shop's reply box. */
export function ReviewRow({ review: r, dateLabel }: { review: ReviewRowData; dateLabel: string }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const reply = useSettingsForm((fd) => replyToReviewAction(r.id, fd));

  const decide = (to: 'APPROVED' | 'REJECTED') =>
    start(async () => {
      const res = await moderateReviewAction(r.id, to);
      setNote(
        res.ok
          ? res.bonus
            ? t('reviews.bonusGranted', { points: res.bonus })
            : null
          : t('reviews.moderateFailed'),
      );
      router.refresh();
    });

  return (
    <li
      className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4"
      data-testid="review-item"
      data-status={r.status}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Stars value={r.rating} label={t('reviews.ratingLabel', { rating: r.rating })} />
          <Badge variant={BADGE[r.status]}>{t(`reviews.status.${r.status}`)}</Badge>
          {r.verified ? (
            <span className="text-caption text-text-muted">{t('reviews.verified')}</span>
          ) : null}
        </div>
        <span className="text-caption text-text-muted">{dateLabel}</span>
      </div>
      <p className="text-body-sm text-text-muted">
        {r.productName} <span className="tabular-nums">({r.productSku})</span>
      </p>
      <div>
        {r.title ? <p className="font-semibold">{r.title}</p> : null}
        <p className="whitespace-pre-line text-body-sm">{r.body}</p>
        <p className="mt-1 text-caption text-text-muted">
          {r.authorName} · {r.locale.toUpperCase()}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {r.status !== 'APPROVED' ? (
          <Button size="sm" disabled={pending} onClick={() => decide('APPROVED')}>
            {t('reviews.approve')}
          </Button>
        ) : null}
        {r.status !== 'REJECTED' ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => decide('REJECTED')}
          >
            {t('reviews.reject')}
          </Button>
        ) : null}
        {note ? (
          <span role="status" className="text-caption text-text-muted">
            {note}
          </span>
        ) : null}
      </div>
      <form
        onSubmit={reply.onSubmit}
        className="flex flex-col gap-2"
        aria-label={t('reviews.replyForm')}
      >
        <FormStatus message={reply.message} />
        <label className="text-body-sm font-medium" htmlFor={`reply-${r.id}`}>
          {t('reviews.reply')}
        </label>
        <textarea
          id={`reply-${r.id}`}
          name="reply"
          rows={2}
          defaultValue={r.reply ?? ''}
          aria-invalid={reply.err('reply') ? true : undefined}
          className={cn(
            'w-full rounded-md border bg-surface px-3 py-2 text-body-sm',
            controlBorder(reply.err('reply')),
          )}
        />
        {reply.err('reply') ? (
          <p className="text-caption text-error">{reply.err('reply')}</p>
        ) : null}
        <Button
          type="submit"
          size="sm"
          variant="ghost"
          disabled={reply.pending}
          className="self-start"
        >
          {t('reviews.saveReply')}
        </Button>
      </form>
    </li>
  );
}
