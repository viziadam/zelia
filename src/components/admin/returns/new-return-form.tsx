'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import { createReturnAction } from '@/server/admin/returns-actions';

export type ReturnLine = {
  id: string;
  name: string;
  detail: string;
  returnable: number;
};

/** Records a return claim on a delivered order: how many units of which line, and why. */
export function NewReturnForm({ orderId, lines }: { orderId: string; lines: ReturnLine[] }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    setFields({});
    start(async () => {
      const r = await createReturnAction(orderId, fd);
      if (r.ok && r.id) {
        router.push(`/admin/returns/${r.id}`);
        return;
      }
      if (!r.ok) {
        setFields(r.fields ?? {});
        setError(r.code === 'invalid' ? null : t(`returns.error.${r.code}`));
      }
    });
  }

  const open = lines.filter((l) => l.returnable > 0);
  if (open.length === 0)
    return <p className="text-body-sm text-text-muted">{t('returns.new.nothingLeft')}</p>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" aria-label={t('returns.new.title')}>
      <p
        role="status"
        aria-live="polite"
        className={
          error
            ? 'rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text'
            : 'sr-only'
        }
      >
        {error}
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-body-sm font-medium">{t('returns.new.units')}</legend>
        {open.map((l) => (
          <div key={l.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0 text-body-sm">
              <div className="truncate font-medium">{l.name}</div>
              <div className="text-caption text-text-muted">
                {l.detail} · {t('returns.new.left', { count: l.returnable })}
              </div>
            </div>
            <input
              type="number"
              name={`qty:${l.id}`}
              min={0}
              max={l.returnable}
              defaultValue={0}
              aria-label={`${t('returns.new.qty')}: ${l.name}`}
              className="h-11 w-20 rounded-md border border-border-control bg-surface px-3 text-body-sm"
            />
          </div>
        ))}
        {fields.items ? (
          <p className="text-caption text-accent-clay-text" data-testid="return-items-error">
            {t(`returns.fieldError.${fields.items}`)}
          </p>
        ) : null}
      </fieldset>
      <Input
        label={t('returns.new.reason')}
        name="reason"
        maxLength={300}
        error={fields.reason ? t(`returns.fieldError.${fields.reason}`) : undefined}
        required
      />
      <label className="flex flex-col gap-1.5 text-body-sm font-medium">
        {t('returns.new.note')}
        <textarea
          name="note"
          rows={3}
          maxLength={1000}
          className="rounded-md border border-border-control bg-surface px-3 py-2 text-body-sm"
        />
      </label>
      <div>
        <Button type="submit" variant="secondary" loading={pending}>
          {t('returns.new.submit')}
        </Button>
      </div>
    </form>
  );
}
