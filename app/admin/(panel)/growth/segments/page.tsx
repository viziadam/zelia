import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { parseDefinition } from '@/domain/growth/segments';
import {
  SegmentForm,
  SegmentRowActions,
  SoftOptInForm,
} from '@/components/admin/growth/segment-forms';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getSoftOptIn, loadContacts, previewDefinition } from '@/server/growth/segments';

const card = 'flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4 md:p-5';

export default async function SegmentsPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const now = new Date();
  const segments = await prisma.segment.findMany({
    orderBy: { createdAt: 'desc' },
    include: { snapshots: { orderBy: { date: 'desc' }, take: 1 } },
  });
  const contacts = segments.length ? await loadContacts(now) : [];
  const categories = (
    await prisma.category.findMany({
      where: { enabled: true },
      select: {
        id: true,
        key: true,
        translations: { where: { locale: 'ro' }, select: { name: true } },
      },
      orderBy: { key: 'asc' },
      take: 200,
    })
  ).map((c) => ({ id: c.id, name: c.translations[0]?.name ?? c.key }));
  const soft = await getSoftOptIn();
  const fmt = new Intl.NumberFormat(me.locale);
  const isOwner = me.role === 'OWNER';

  const rules = (raw: unknown): string => {
    const d = parseDefinition(raw);
    const parts = [t(`seg.sourceOption.${d.source}`)];
    if (d.locales.length) parts.push(d.locales.map((l) => l.toUpperCase()).join('/'));
    if (d.categoryIds.length) parts.push(t('seg.rulesCategories', { count: d.categoryIds.length }));
    if (d.lastOrderWithinDays !== null)
      parts.push(t('seg.rulesWithin', { days: d.lastOrderWithinDays }));
    if (d.lastOrderOlderThanDays !== null)
      parts.push(t('seg.rulesOlder', { days: d.lastOrderOlderThanDays }));
    if (d.minOrders !== null) parts.push(t('seg.rulesMinOrders', { count: d.minOrders }));
    if (d.minTotalBani !== null)
      parts.push(t('seg.rulesMinTotal', { lei: fmt.format(d.minTotalBani / 100) }));
    if (d.rfm) parts.push(t(`seg.rfmOption.${d.rfm}`));
    return parts.join(' · ');
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('seg.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('seg.intro')}</p>
      </div>

      {segments.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="seg-empty">
          {t('seg.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="seg-list">
          {await Promise.all(
            segments.map(async (s) => {
              const r = await previewDefinition(parseDefinition(s.definition), now, contacts);
              const snap = s.snapshots[0];
              return (
                <li key={s.id} className={card} data-testid="seg-card" data-name={s.name}>
                  <h2 className="text-h5">{s.name}</h2>
                  <p className="text-caption text-text-muted">{rules(s.definition)}</p>
                  <p className="text-body-sm" data-testid="seg-size">
                    {t('seg.size', {
                      eligible: fmt.format(r.eligible),
                      matched: fmt.format(r.matched),
                    })}
                  </p>
                  <p className="text-caption text-text-muted" data-testid="seg-excluded">
                    {t('seg.excluded', {
                      unsubscribed: r.excluded.unsubscribed,
                      noConsent: r.excluded.no_consent,
                      anonymized: r.excluded.anonymized,
                      optIn: r.byBasis.opt_in,
                      soft: r.byBasis.soft_opt_in,
                    })}
                  </p>
                  {snap ? (
                    <p className="text-caption text-text-muted">
                      {t('seg.lastSnapshot', {
                        date: snap.date.toISOString().slice(0, 10),
                        size: fmt.format(snap.size),
                      })}
                    </p>
                  ) : null}
                  <SegmentRowActions id={s.id} />
                </li>
              );
            }),
          )}
        </ul>
      )}

      <SegmentForm categories={categories} />
      {isOwner ? <SoftOptInForm enabled={soft.enabled} maxMonths={soft.maxMonths} /> : null}
    </div>
  );
}
