'use client';

import { useAdminT } from '@/admin/i18n-client';
import { Act } from '@/components/admin/growth/segment-forms';
import {
  FormStatus,
  SaveButton,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Input } from '@/components/ui';
import { VOICE_LOCALES } from '@/domain/growth/brand-voice';
import type { GuideBody } from '@/domain/growth/content';
import {
  approveDraftAction,
  bulkApproveAction,
  commentAction,
  createContentAction,
  draftFromIdeaAction,
  generateDraftAction,
  moveDraftAction,
  rejectDraftAction,
  restoreVersionAction,
  saveBodyAction,
  scheduleDraftAction,
} from '@/server/admin/factory-actions';

const select = 'h-10 rounded-md border border-border-control bg-surface px-2 text-body-sm';
const box = 'rounded-lg border border-border-subtle bg-surface p-4';

export function WizardForm() {
  const t = useAdminT();
  const form = useSettingsForm(createContentAction, { reset: false });
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-3xl flex-col gap-3`}
      data-testid="content-wizard"
    >
      <h2 className="text-h5">{t('factory.newTitle')}</h2>
      <p className="text-body-sm text-text-muted">{t('factory.newHint')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Input label={t('factory.topic')} name="title" error={form.err('title')} />
        <label className="flex flex-col gap-1 text-body-sm">
          {t('factory.locale')}
          <select name="locale" defaultValue="ro" className={select}>
            {VOICE_LOCALES.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-body-sm">
        {t('factory.outline')}
        <textarea name="outline" rows={3} className={textarea} />
      </label>
      <Input label={t('factory.skus')} name="skus" hint={t('factory.skusHint')} />
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" loading={form.pending} data-testid="content-generate">
          {t('factory.generate')}
        </Button>
      </div>
    </form>
  );
}

export type ListItem = {
  id: string;
  title: string;
  channel: string;
  status: string;
  plannedOn: string | null;
  aiGenerated: boolean;
  bulkOk: boolean;
};

/** The shared list; the checkboxes of clean low-risk drafts feed the bulk approval. */
export function ContentList({ items }: { items: ListItem[] }) {
  const t = useAdminT();
  const form = useSettingsForm(bulkApproveAction);
  const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-3" data-testid="content-list-form">
      <ul className="flex flex-col gap-2" data-testid="content-list">
        {items.map((i) => (
          <li
            key={i.id}
            className="flex flex-wrap items-center gap-2 rounded-md border border-border-subtle bg-surface p-3"
            data-testid="content-item"
            data-status={i.status}
            data-channel={i.channel}
          >
            {i.bulkOk ? (
              <input
                type="checkbox"
                name="ids"
                value={i.id}
                aria-label={t('factory.selectOne', { title: i.title })}
              />
            ) : (
              <span className="w-4" aria-hidden />
            )}
            <a href={`/admin/growth/content/${i.id}`} className="font-semibold underline">
              {i.title}
            </a>
            <span className={badge}>{t(`factory.channel.${i.channel}`)}</span>
            <span className={badge} data-testid="content-status">
              {t(`factory.status.${i.status}`)}
            </span>
            {i.aiGenerated ? <span className={badge}>{t('factory.aiWritten')}</span> : null}
            {i.plannedOn ? (
              <span className="text-caption text-text-muted">{i.plannedOn}</span>
            ) : null}
          </li>
        ))}
      </ul>
      {items.some((i) => i.bulkOk) ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={form.pending} data-testid="content-bulk">
            {t('factory.bulk')}
          </Button>
          <span className="text-caption text-text-muted">{t('factory.bulkHint')}</span>
        </div>
      ) : null}
      <FormStatus message={form.message} />
    </form>
  );
}

export function IdeaDraftButton({ recId }: { recId: string }) {
  const t = useAdminT();
  return (
    <Act
      action={draftFromIdeaAction}
      fields={{ recId }}
      label={t('factory.draftFromIdea')}
      testid="content-idea-draft"
    />
  );
}

export function GenerateNow({ id }: { id: string }) {
  const t = useAdminT();
  return (
    <Act
      action={generateDraftAction}
      fields={{ id }}
      label={t('factory.generateNow')}
      testid="content-generate-now"
    />
  );
}

export function BodyForm({ id, body }: { id: string; body: GuideBody }) {
  const t = useAdminT();
  const form = useSettingsForm(saveBodyAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-col gap-3" data-testid="content-body-form">
      <input type="hidden" name="id" value={id} />
      <Input label={t('factory.fTitle')} name="title" defaultValue={body.title} />
      <Input label={t('factory.fExcerpt')} name="excerpt" defaultValue={body.excerpt} />
      <label className="flex flex-col gap-1 text-body-sm">
        {t('factory.fBody')}
        <textarea
          name="body"
          defaultValue={body.body}
          rows={14}
          className={`${textarea} font-mono`}
          data-testid="content-body"
        />
        <span className="text-caption text-text-muted">{t('factory.fBodyHint')}</span>
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <Input label={t('factory.fSeoTitle')} name="seoTitle" defaultValue={body.seoTitle} />
        <Input
          label={t('factory.fSeoDescription')}
          name="seoDescription"
          defaultValue={body.seoDescription}
        />
      </div>
      <FormStatus message={form.message} />
      <SaveButton pending={form.pending} />
    </form>
  );
}

export function RestoreVersion({ id, index }: { id: string; index: number }) {
  const t = useAdminT();
  return (
    <Act
      action={restoreVersionAction}
      fields={{ id, index: String(index) }}
      label={t('factory.restore')}
    />
  );
}

export function CommentForm({ id }: { id: string }) {
  const t = useAdminT();
  const form = useSettingsForm(commentAction, { reset: true });
  return (
    <form
      onSubmit={form.onSubmit}
      className="flex flex-col gap-2"
      data-testid="content-comment-form"
    >
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1 text-body-sm">
        {t('factory.comment')}
        <textarea name="text" rows={2} className={textarea} />
      </label>
      {form.err('text') ? (
        <span role="alert" className="text-caption text-accent-clay-text">
          {form.err('text')}
        </span>
      ) : null}
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" variant="secondary" disabled={form.pending}>
          {t('factory.addComment')}
        </Button>
      </div>
    </form>
  );
}

export function ApproveDraft({ id, disabled }: { id: string; disabled: boolean }) {
  const t = useAdminT();
  const form = useSettingsForm(approveDraftAction);
  return (
    <form onSubmit={form.onSubmit} className="inline-flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        size="sm"
        disabled={form.pending || disabled}
        data-testid="content-approve"
      >
        {t('factory.approve')}
      </Button>
      <FormStatus message={form.message} />
    </form>
  );
}

export function RejectDraft({ id }: { id: string }) {
  const t = useAdminT();
  return <Act action={rejectDraftAction} fields={{ id }} label={t('factory.reject')} />;
}

export function ScheduleForm({ id, defaultDay }: { id: string; defaultDay: string }) {
  const t = useAdminT();
  const form = useSettingsForm(scheduleDraftAction);
  return (
    <form
      onSubmit={form.onSubmit}
      className={`${box} flex max-w-md flex-col gap-2`}
      data-testid="content-schedule-form"
    >
      <h3 className="text-h6">{t('factory.scheduleTitle')}</h3>
      <p className="text-body-sm text-text-muted">{t('factory.scheduleHint')}</p>
      <input type="hidden" name="id" value={id} />
      <Input
        label={t('factory.publishDay')}
        name="day"
        type="date"
        defaultValue={defaultDay}
        error={form.err('day')}
      />
      <FormStatus message={form.message} />
      <div>
        <Button type="submit" size="sm" disabled={form.pending} data-testid="content-schedule">
          {t('factory.schedule')}
        </Button>
      </div>
    </form>
  );
}

export function MoveForm({ id, day }: { id: string; day: string }) {
  const t = useAdminT();
  const form = useSettingsForm(moveDraftAction, { reset: false });
  return (
    <form onSubmit={form.onSubmit} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <Input
        label={t('factory.plannedDay')}
        name="day"
        type="date"
        defaultValue={day}
        error={form.err('day')}
      />
      <Button type="submit" size="sm" variant="secondary" disabled={form.pending}>
        {t('factory.move')}
      </Button>
      <FormStatus message={form.message} />
    </form>
  );
}
