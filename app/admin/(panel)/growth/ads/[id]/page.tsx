import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AdIssues } from '@/components/admin/growth/ad-issues';
import { ApproveAd, CopyBlock, EditAdForm, RejectAd } from '@/components/admin/growth/ads-forms';
import { canEditAd, copyBlocks, validateStructure } from '@/domain/growth/ads';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getProposal } from '@/server/growth/ads';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';
const badge = 'rounded-full border border-border-subtle px-2 py-0.5 text-caption';

export default async function AdProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const row = await getProposal(id);
  if (!row) notFound();
  const owner = me.role === 'OWNER';
  const editable = canEditAd(row.status);
  const approver = row.approvedBy
    ? ((
        await prisma.adminUser.findUnique({ where: { id: row.approvedBy }, select: { name: true } })
      )?.name ?? null)
    : null;
  const open = validateStructure(row.structure);
  const blocks = copyBlocks(row.structure);
  const label = (key: string) => {
    const m = /^([ga])(\d+)\.(.*)$/.exec(key);
    const base = t(`ads.block.${m ? m[3] : key}`);
    return m ? `${t(m[1] === 'g' ? 'ads.group' : 'ads.ad', { n: Number(m[2]) })} – ${base}` : base;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/admin/growth/ads" className="text-body-sm underline">
          {t('ads.back')}
        </Link>
        <h1 className="text-h3">{row.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className={badge}>{t(`ads.platforms.${row.platform}`)}</span>
          <span className={badge}>{row.locale.toUpperCase()}</span>
          <span className={badge} data-testid="ads-status">
            {t(`ads.status.${row.status}`)}
          </span>
          {row.aiGenerated ? <span className={badge}>{t('ads.aiWritten')}</span> : null}
        </div>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('ads.pausedNote')}</p>
        <AdIssues t={t} issues={row.issues} />
      </div>

      {editable ? (
        <div className={card}>
          <EditAdForm id={row.id} structure={row.structure} />
          <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-3">
            {owner ? (
              <ApproveAd id={row.id} />
            ) : (
              <p className="text-caption text-text-muted">{t('ads.ownerApproves')}</p>
            )}
            <RejectAd id={row.id} />
            {open.length ? (
              <span className="text-caption text-text-muted">{t('ads.fixBeforeApproval')}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {row.status === 'approved' ? (
        <div className={card} data-testid="ads-export">
          <h2 className="text-h5">{t('ads.exportTitle')}</h2>
          {approver && row.approvedAt ? (
            <p className="text-caption text-text-muted">
              {t('ads.approvedBy', {
                name: approver,
                at: new Intl.DateTimeFormat(me.locale, {
                  dateStyle: 'short',
                  timeStyle: 'short',
                  timeZone: 'Europe/Bucharest',
                }).format(row.approvedAt),
              })}
            </p>
          ) : null}
          {row.structure.kind !== 'meta' ? (
            <div className="flex flex-col gap-1">
              <p className="text-body-sm text-text-muted">{t('ads.exportHint')}</p>
              <div>
                <a
                  href={`/api/admin/growth/ads/${row.id}/export`}
                  className="inline-flex h-9 items-center rounded-md border border-border-control px-3 text-body-sm"
                  data-testid="ads-download"
                >
                  {t('ads.download')}
                </a>
              </div>
            </div>
          ) : (
            <p className="text-body-sm text-text-muted">{t('ads.metaNoFile')}</p>
          )}
          <h3 className="text-h6">{t('ads.copyTitle')}</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {blocks.map((b) => (
              <CopyBlock key={b.key} label={label(b.key)} lines={b.lines} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
