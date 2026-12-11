import {
  subscriberCsvRows,
  type NewsletterConfig,
  type SubscriptionStatus,
} from '@/domain/newsletter';
import { toCsv } from '@/domain/csv';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { loadNewsletterConfig } from '@/server/newsletter';
import { NEWSLETTER_SETTING_KEYS } from '@/domain/newsletter';

export const SUBSCRIBER_STATUSES: readonly SubscriptionStatus[] = [
  'ACTIVE',
  'PENDING',
  'UNSUBSCRIBED',
];
const EXPORT_LIMIT = 50_000;

export async function saveNewsletterSettings(
  adminId: string,
  cfg: NewsletterConfig,
): Promise<void> {
  const before = await loadNewsletterConfig();
  const key = NEWSLETTER_SETTING_KEYS.abandonedCartHours;
  await prisma.setting.upsert({
    where: { key },
    create: { key, value: cfg.abandonedCartHours },
    update: { value: cfg.abandonedCartHours },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'newsletter.settings',
    entityType: 'Setting',
    before,
    after: cfg,
  });
}

export type SubscriberListing = {
  config: NewsletterConfig;
  counts: Record<SubscriptionStatus, number>;
  rows: {
    id: string;
    email: string;
    status: SubscriptionStatus;
    locale: string;
    source: string;
    consentAt: Date;
    confirmedAt: Date | null;
  }[];
  total: number;
};

const where = (status: SubscriptionStatus | null, q: string) => ({
  ...(status ? { status } : {}),
  ...(q.trim() ? { email: { contains: q.trim().toLowerCase() } } : {}),
});

export async function loadSubscribers(
  status: SubscriptionStatus | null,
  q: string,
  limit = 100,
): Promise<SubscriberListing> {
  const [config, grouped, rows, total] = await Promise.all([
    loadNewsletterConfig(),
    prisma.newsletterSubscriber.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.newsletterSubscriber.findMany({
      where: where(status, q),
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        email: true,
        status: true,
        locale: true,
        source: true,
        consentAt: true,
        confirmedAt: true,
      },
    }),
    prisma.newsletterSubscriber.count({ where: where(status, q) }),
  ]);
  const counts = { ACTIVE: 0, PENDING: 0, UNSUBSCRIBED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;
  return { config, counts, rows, total };
}

/** CSV of the list (everyone, or one status); formula-safe like every other export. */
export async function exportSubscribersCsv(status: SubscriptionStatus | null): Promise<string> {
  const rows = await prisma.newsletterSubscriber.findMany({
    where: where(status, ''),
    orderBy: { createdAt: 'asc' },
    take: EXPORT_LIMIT,
  });
  return toCsv(subscriberCsvRows(rows));
}

export async function auditExport(adminId: string, status: SubscriptionStatus | null) {
  await writeAudit({
    adminUserId: adminId,
    action: 'newsletter.export',
    entityType: 'NewsletterSubscriber',
    after: { status },
  });
}
