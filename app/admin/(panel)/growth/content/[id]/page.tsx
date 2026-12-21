import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import {
  ApproveDraft,
  BodyForm,
  CommentForm,
  GenerateNow,
  MoveForm,
  RejectDraft,
  RestoreVersion,
  ScheduleForm,
} from '@/components/admin/growth/content-forms';
import { addDays } from '@/domain/growth/calendar';
import {
  canReschedule,
  isContentEditable,
  isWrittenHere,
  parseComments,
  parseGuideBody,
  parseVersions,
  type ContentStatus,
} from '@/domain/growth/content';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { bucharestDay } from '@/server/growth/gsc-run';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function ContentItemPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const row = await prisma.contentDraft.findUnique({ where: { id } });
  if (!row) notFound();

  const status = row.status as ContentStatus;
  const guide = row.channel === 'guide';
  const body = parseGuideBody(row.body);
  const versions = parseVersions(row.versions);
  const comments = parseComments(row.comments);
  const issues = Array.isArray(row.issues) ? (row.issues as string[]) : [];
  const owner = me.role === 'OWNER';
  const today = bucharestDay(new Date());
  const approver = row.approvedBy
    ? ((
        await prisma.adminUser.findUnique({ where: { id: row.approvedBy }, select: { name: true } })
      )?.name ?? null)
    : null;
  const guideId = row.entityRef?.startsWith('guide:') ? row.entityRef.slice(6) : null;
  const fmt = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const plannedOn = row.plannedOn ? row.plannedOn.toISOString().slice(0, 10) : '';
  const editor =
    row.channel === 'email' && row.campaignId
      ? `/admin/growth/campaigns/${row.campaignId}/email`
      : row.channel === 'social_fb' || row.channel === 'social_ig'
        ? '/admin/growth/social'
        : '/admin/growth/campaigns';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth/content" className="text-body-sm underline">
          ← {t('factory.title')}
        </Link>
        <h1 className="text-h3">{row.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className={badge}>{t(`factory.channel.${row.channel}`)}</span>
          <span className={badge} data-testid="content-status" data-status={status}>
            {t(`factory.status.${status}`)}
          </span>
          <span className={badge}>{row.locale.toUpperCase()}</span>
          {row.aiGenerated ? <span className={badge}>{t('factory.aiWritten')}</span> : null}
          {approver && row.approvedAt ? (
            <span className={badge} data-testid="content-approved-by">
              {t('factory.approvedBy', { name: approver, at: fmt.format(row.approvedAt) })}
            </span>
          ) : null}
        </div>
        {row.brief ? <p className="text-body-sm text-text-muted">{row.brief}</p> : null}
      </div>

      {!isWrittenHere(row.channel) ? (
        <section className={card}>
          <p className="text-body-sm">{t('factory.external')}</p>
          <p>
            <Link href={editor} className="underline" data-testid="content-open-editor">
              {t('factory.openEditor')}
            </Link>
          </p>
          {status === 'idea' ? <RejectDraft id={id} /> : null}
        </section>
      ) : null}

      {guide && status === 'idea' ? (
        <section className={card}>
          <p className="text-body-sm">{t('factory.ideaHint')}</p>
          <div className="flex flex-wrap gap-3">
            <GenerateNow id={id} />
            <RejectDraft id={id} />
          </div>
        </section>
      ) : null}

      {guide && isContentEditable(status) && status !== 'idea' ? (
        <section className={card}>
          {issues.length ? (
            <ul className="text-body-sm text-accent-clay-text" data-testid="content-issues">
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-accent-pine" data-testid="content-clean">
              {t('factory.clean')}
            </p>
          )}
          <BodyForm id={id} body={body} />
          <div className="flex flex-wrap items-start gap-3">
            <ApproveDraft id={id} disabled={issues.length > 0} />
            <RejectDraft id={id} />
          </div>
          <p className="text-caption text-text-muted">{t('factory.approveHint')}</p>
        </section>
      ) : null}

      {guide && status !== 'idea' && !isContentEditable(status) ? (
        <section className={card}>
          <h2 className="text-h5">{body.title}</h2>
          <p className="text-body-sm text-text-muted">{body.excerpt}</p>
          {guideId ? (
            <p>
              <Link
                href={`/admin/guides/${guideId}`}
                className="underline"
                data-testid="content-guide-link"
              >
                {t('factory.openGuide')}
              </Link>
            </p>
          ) : null}
          {status === 'approved' ? (
            owner ? (
              <ScheduleForm id={id} defaultDay={addDays(today, 1)} />
            ) : (
              <p className="text-caption text-text-muted">{t('factory.ownerSchedules')}</p>
            )
          ) : null}
          {status === 'scheduled' ? (
            <p className="text-body-sm" data-testid="content-scheduled">
              {t('factory.scheduledFor', { day: plannedOn })}
            </p>
          ) : null}
        </section>
      ) : null}

      {canReschedule(status) ? (
        <section className={card}>
          <MoveForm id={id} day={plannedOn} />
        </section>
      ) : null}

      {guide && versions.length ? (
        <section className={card}>
          <h2 className="text-h5">{t('factory.versions')}</h2>
          <ol className="flex flex-col gap-2" data-testid="content-versions">
            {versions.map((v, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 text-body-sm">
                <span>{fmt.format(new Date(v.at))}</span>
                <span className={badge}>{t(`factory.versionKind.${v.kind}`)}</span>
                <span className="text-text-muted">{v.body.title}</span>
                {isContentEditable(status) ? <RestoreVersion id={id} index={i} /> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className={card}>
        <h2 className="text-h5">{t('factory.comments')}</h2>
        <ul className="flex flex-col gap-2" data-testid="content-comments">
          {comments.map((c, i) => (
            <li key={i} className="text-body-sm">
              <strong>{c.name}</strong> · {fmt.format(new Date(c.at))}
              <br />
              {c.text}
            </li>
          ))}
        </ul>
        <CommentForm id={id} />
      </section>
    </div>
  );
}
