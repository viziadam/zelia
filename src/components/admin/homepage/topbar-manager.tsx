'use client';

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { L3Field } from '@/components/admin/homepage/l3-field';
import { FormStatus, useSettingsForm } from '@/components/admin/settings/form-kit';
import { Badge, Button, Checkbox, Input } from '@/components/ui';
import { emptyTopbarForm, type TopbarFormInput } from '@/domain/banner-form';
import {
  deleteTopbarAction,
  moveTopbarAction,
  saveTopbarAction,
} from '@/server/admin/homepage-actions';

export type TopbarItem = {
  id: string;
  form: TopbarFormInput;
  status: 'active' | 'scheduled' | 'ended' | 'disabled';
};

function TopbarForm({
  id,
  initial,
  index,
  count,
  status,
}: {
  id: string | null;
  initial: TopbarFormInput;
  index: number;
  count: number;
  status?: TopbarItem['status'];
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err, start, router } = useSettingsForm(saveTopbarAction);
  const [form, setForm] = useState<TopbarFormInput>(initial);
  const act = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });
  const label = id ? `${t('homepage.topbar.line')} ${index + 1}` : t('homepage.topbar.newLine');
  return (
    <li
      data-testid={id ? 'topbar-row' : 'topbar-new'}
      className="rounded-lg border border-border-subtle bg-surface p-4"
    >
      <form onSubmit={onSubmit} aria-label={label} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-h5">{label}</h2>
          {status ? (
            <Badge variant={status === 'active' ? 'info' : 'low-stock'}>
              {t(`homepage.status.${status}`)}
            </Badge>
          ) : null}
        </div>
        <FormStatus message={message} />
        {id ? <input type="hidden" name="id" value={id} /> : null}
        <input type="hidden" name="payload" value={JSON.stringify(form)} />
        <L3Field
          label={t('homepage.topbar.text')}
          value={form.text}
          onChange={(v) => setForm((f) => ({ ...f, text: v }))}
          error={(l) => err(`text.${l}`)}
          max={140}
        />
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            label={t('homepage.startsAt')}
            type="datetime-local"
            value={form.startsAt}
            onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
            error={err('startsAt')}
          />
          <Input
            label={t('homepage.endsAt')}
            type="datetime-local"
            value={form.endsAt}
            onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
            error={err('endsAt')}
          />
          <div className="flex items-end pb-2">
            <Checkbox
              label={t('homepage.enabled')}
              checked={form.enabled}
              onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={pending}>
            {id ? t('settings.save') : t('homepage.topbar.add')}
          </Button>
          {id ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending || index === 0}
                aria-label={`${t('homepage.moveUp')}: ${label}`}
                onClick={() => act(() => moveTopbarAction(id, 'up'))}
              >
                <ArrowUp aria-hidden className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending || index === count - 1}
                aria-label={`${t('homepage.moveDown')}: ${label}`}
                onClick={() => act(() => moveTopbarAction(id, 'down'))}
              >
                <ArrowDown aria-hidden className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                aria-label={`${t('homepage.delete')}: ${label}`}
                onClick={() => {
                  if (!window.confirm(t('homepage.confirmDelete', { name: label }))) return;
                  act(() => deleteTopbarAction(id));
                }}
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            </>
          ) : null}
        </div>
      </form>
    </li>
  );
}

export function TopbarManager({ rows }: { rows: TopbarItem[] }) {
  const t = useAdminT();
  return (
    <ul className="flex flex-col gap-3" aria-label={t('homepage.topbar.title')}>
      {rows.map((r, i) => (
        <TopbarForm
          key={r.id}
          id={r.id}
          initial={r.form}
          index={i}
          count={rows.length}
          status={r.status}
        />
      ))}
      {/* keyed by the row count so the empty form starts over after a line was added */}
      <TopbarForm
        key={rows.length}
        id={null}
        initial={emptyTopbarForm()}
        index={rows.length}
        count={rows.length}
      />
    </ul>
  );
}
