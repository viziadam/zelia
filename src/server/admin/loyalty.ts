import { ledgerState, pointsValueBani, type LoyaltyConfig } from '@/domain/loyalty';
import { loyaltyFormFrom, type LoyaltyFormInput } from '@/domain/loyalty-form';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { loadLedger, loadLoyaltyConfig } from '@/server/loyalty';

export async function getLoyaltyForm(): Promise<{ config: LoyaltyConfig; form: LoyaltyFormInput }> {
  const config = await loadLoyaltyConfig();
  return { config, form: loyaltyFormFrom(config) };
}

export async function saveLoyaltySettings(adminId: string, cfg: LoyaltyConfig): Promise<void> {
  const before = await loadLoyaltyConfig();
  const entries: [string, unknown][] = [
    ['loyalty.enabled', cfg.enabled],
    ['loyalty.earnBps', cfg.earnBps],
    ['loyalty.pointValueBani', cfg.pointValueBani],
    ['loyalty.minRedeemPoints', cfg.minRedeemPoints],
    ['loyalty.maxRedeemBps', cfg.maxRedeemBps],
    ['loyalty.holdDays', cfg.holdDays],
    ['loyalty.expiryMonths', cfg.expiryMonths],
    ['loyalty.registrationBonus', cfg.registrationBonus],
  ];
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.setting.upsert({
        where: { key },
        create: { key, value: value as never },
        update: { value: value as never },
      }),
    ),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'loyalty.settings',
    entityType: 'Setting',
    before,
    after: cfg,
  });
}

export type AccountRow = {
  customerId: string;
  name: string;
  email: string;
  available: number;
  pending: number;
  lifetime: number;
};

export type LoyaltyOverview = {
  config: LoyaltyConfig;
  accounts: AccountRow[];
  /** Points owed to customers (available + pending) and what they are worth. */
  liability: { availablePoints: number; pendingPoints: number; valueBani: number };
  /** Accounts matching the search, before the listing limit. */
  total: number;
};

/** The program's accounts with their balances and the open liability in RON (SPEC 5.8). */
export async function loadOverview(
  q = '',
  limit = 100,
  now = new Date(),
): Promise<LoyaltyOverview> {
  const config = await loadLoyaltyConfig();
  const accounts = await prisma.loyaltyAccount.findMany({
    include: {
      customer: { select: { id: true, email: true, firstName: true, lastName: true } },
      entries: {
        select: {
          type: true,
          points: true,
          orderId: true,
          availableAt: true,
          expiresAt: true,
          createdAt: true,
        },
      },
    },
  });
  const rows = accounts.map((a) => {
    const s = ledgerState(a.entries, now);
    return {
      customerId: a.customer.id,
      name: [a.customer.firstName, a.customer.lastName].filter(Boolean).join(' '),
      email: a.customer.email,
      available: s.available,
      pending: s.pending,
      lifetime: s.lifetimeEarned,
    };
  });
  const availablePoints = rows.reduce((s, r) => s + r.available, 0);
  const pendingPoints = rows.reduce((s, r) => s + r.pending, 0);
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? rows.filter((r) => `${r.name} ${r.email}`.toLowerCase().includes(needle))
    : rows;
  filtered.sort(
    (a, b) => b.available + b.pending - (a.available + a.pending) || a.email.localeCompare(b.email),
  );
  return {
    config,
    accounts: filtered.slice(0, limit),
    total: filtered.length,
    liability: {
      availablePoints,
      pendingPoints,
      valueBani: pointsValueBani(availablePoints + pendingPoints, config),
    },
  };
}

export async function loadAccountDetail(customerId: string, now = new Date()) {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true, email: true, firstName: true, lastName: true },
  });
  if (!customer) return null;
  const ledger = await loadLedger(customerId, now, 200);
  return { customer, ...ledger };
}
