import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ContentCalendar, type CalDay } from '@/components/admin/growth/content-calendar';
import { ContentList, IdeaDraftButton, WizardForm } from '@/components/admin/growth/content-forms';
import { MONTH_RE, monthGrid, shiftMonth } from '@/domain/growth/calendar';
import { bulkApprovable, canReschedule, type ContentStatus } from '@/domain/growth/content';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { loadCalendar } from '@/server/growth/calendar';
import { bucharestDay } from '@/server/growth/gsc-run';

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pill = 'rounded-full border border-border-subtle px-3 py-1 text-body-sm';

export default async function ContentPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const view = one(sp.view) === 'calendar' ? 'calendar' : 'list';
  const today = bucharestDay(new Date());
  const m = one(sp.month);
  const month = m && MONTH_RE.test(m) ? m : today.slice(0, 7);

  const rows = await prisma.contentDraft.findMany({
    where: { status: { not: 'rejected' } },
    orderBy: [{ plannedOn: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: 200,
  });
  const issuesOf = (r: (typeof rows)[number]) =>
    Array.isArray(r.issues) ? (r.issues as string[]) : [];

  let calendar: CalDay[][] = [];
  if (view === 'calendar') {
    const grid = monthGrid(month);
    const from = grid[0]![0]!.day;
    const to = grid.at(-1)!.at(-1)!.day;
    const events = await loadCalendar(from, to);
    const planned = rows.filter((r) => r.plannedOn);
    calendar = grid.map((w) =>
      w.map((d) => ({
        day: d.day,
        inMonth: d.inMonth,
        events: events.filter((e) => e.date <= d.day && d.day <= e.endDate).map((e) => e.names.ro),
        items: planned
          .filter((r) => r.plannedOn!.toISOString().slice(0, 10) === d.day)
          .map((r) => ({
            id: r.id,
            title: r.title,
            channel: r.channel,
            status: r.status,
            movable: canReschedule(r.status as ContentStatus),
          })),
      })),
    );
  }

  const ideas = await prisma.recommendation.findMany({
    where: { type: 'guide_idea', status: 'new' },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  const taken = new Set(
    (
      await prisma.contentDraft.findMany({
        where: { entityRef: { in: ideas.map((i) => `rec:${i.id}`) } },
        select: { entityRef: true },
      })
    ).map((r) => r.entityRef),
  );
  const open = ideas.filter((i) => !taken.has(`rec:${i.id}`));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h3">{t('factory.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('factory.intro')}</p>
        <nav aria-label={t('factory.views')} className="mt-2 flex flex-wrap items-center gap-2">
          <Link
            href="/admin/growth/content"
            aria-current={view === 'list' ? 'page' : undefined}
            className={`${pill} ${view === 'list' ? 'bg-surface-sand font-semibold' : ''}`}
          >
            {t('factory.viewList')}
          </Link>
          <Link
            href={`/admin/growth/content?view=calendar&month=${month}`}
            aria-current={view === 'calendar' ? 'page' : undefined}
            className={`${pill} ${view === 'calendar' ? 'bg-surface-sand font-semibold' : ''}`}
            data-testid="content-view-calendar"
          >
            {t('factory.viewCalendar')}
          </Link>
          {view === 'calendar' ? (
            <>
              <Link
                href={`/admin/growth/content?view=calendar&month=${shiftMonth(month, -1)}`}
                className={pill}
              >
                ← {t('calendar.prev')}
              </Link>
              <strong className="text-body-sm">{month}</strong>
              <Link
                href={`/admin/growth/content?view=calendar&month=${shiftMonth(month, 1)}`}
                className={pill}
              >
                {t('calendar.next')} →
              </Link>
            </>
          ) : null}
        </nav>
      </div>

      {view === 'calendar' ? (
        <ContentCalendar weeks={calendar} today={today} />
      ) : (
        <>
          <WizardForm />
          {open.length ? (
            <section className="flex max-w-3xl flex-col gap-2" data-testid="content-seo-ideas">
              <h2 className="text-h5">{t('factory.seoIdeas')}</h2>
              <p className="text-body-sm text-text-muted">{t('factory.seoIdeasHint')}</p>
              <ul className="flex flex-col gap-2">
                {open.map((i) => (
                  <li
                    key={i.id}
                    className="flex flex-wrap items-center gap-3 rounded-md border border-border-subtle bg-surface p-3"
                  >
                    <span className="text-body-sm">
                      {i.title.replace(/^Útmutató-ötlet:\s*/, '')}
                    </span>
                    <IdeaDraftButton recId={i.id} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {rows.length === 0 ? (
            <p className="text-body-sm text-text-muted">{t('factory.empty')}</p>
          ) : (
            <ContentList
              items={rows.map((r) => ({
                id: r.id,
                title: r.title,
                channel: r.channel,
                status: r.status,
                plannedOn: r.plannedOn ? r.plannedOn.toISOString().slice(0, 10) : null,
                aiGenerated: r.aiGenerated,
                bulkOk: bulkApprovable({
                  status: r.status,
                  channel: r.channel,
                  issues: issuesOf(r),
                }),
              }))}
            />
          )}
        </>
      )}
    </div>
  );
}
