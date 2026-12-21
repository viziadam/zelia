'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { moveDraftAction } from '@/server/admin/factory-actions';

export type CalItem = {
  id: string;
  title: string;
  channel: string;
  status: string;
  movable: boolean;
};
export type CalDay = {
  day: string;
  inMonth: boolean;
  items: CalItem[];
  events: string[];
};

/**
 * A month grid of the planned content. A chip can be dragged to another day (the planned day changes through the same
 * action as the editor's date field, so the rules are the same); the editor is the keyboard-friendly way.
 */
export function ContentCalendar({ weeks, today }: { weeks: CalDay[][]; today: string }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const drop = (id: string, day: string) => {
    setError(null);
    start(async () => {
      const fd = new FormData();
      fd.set('id', id);
      fd.set('day', day);
      const r = await moveDraftAction(fd);
      if (!r.ok) setError(t(r.code ? `settings.error.${r.code}` : 'factory.moveFailed'));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-2" data-testid="content-calendar" aria-busy={pending}>
      <p className="text-caption text-text-muted">{t('factory.dragHint')}</p>
      {error ? (
        <p
          role="alert"
          className="text-body-sm text-accent-clay-text"
          data-testid="content-cal-error"
        >
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-7 gap-1 text-caption text-text-muted" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>
            {new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
              new Date(Date.UTC(2024, 0, 1 + i)),
            )}
          </span>
        ))}
      </div>
      {weeks.map((w, wi) => (
        <div key={wi} className="grid grid-cols-7 gap-1">
          {w.map((d) => (
            <div
              key={d.day}
              data-testid={`cal-day-${d.day}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(d.day);
              }}
              onDragLeave={() => setOver((o) => (o === d.day ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData('text/plain');
                if (id) drop(id, d.day);
              }}
              className={`flex min-h-24 flex-col gap-1 rounded-md border p-1 ${
                d.inMonth ? 'bg-surface' : 'bg-surface-sand/50'
              } ${over === d.day ? 'border-primary' : 'border-border-subtle'} ${
                d.day === today ? 'ring-1 ring-primary' : ''
              }`}
            >
              <span className="text-caption">{Number(d.day.slice(8))}</span>
              {d.events.map((e) => (
                <span key={e} className="truncate rounded bg-surface-sand px-1 text-caption">
                  {e}
                </span>
              ))}
              {d.items.map((i) => (
                <a
                  key={i.id}
                  href={`/admin/growth/content/${i.id}`}
                  draggable={i.movable}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', i.id)}
                  data-testid="cal-item"
                  data-id={i.id}
                  data-status={i.status}
                  className={`truncate rounded border border-border-subtle px-1 text-caption ${
                    i.movable ? 'cursor-grab bg-accent-clay-soft' : 'bg-surface'
                  }`}
                  title={`${t(`factory.channel.${i.channel}`)} · ${t(`factory.status.${i.status}`)}`}
                >
                  {i.title}
                </a>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
