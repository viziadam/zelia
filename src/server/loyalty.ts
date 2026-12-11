import type { Prisma } from '@/generated/prisma/client';
import {
  LOYALTY_SETTING_KEYS,
  availableAtFor,
  checkAdjustment,
  effectiveRedeem,
  expiresAtFor,
  ledgerState,
  loyaltyConfigFrom,
  orderReversal,
  pointsEarned,
  type LedgerState,
  type LoyaltyConfig,
} from '@/domain/loyalty';
import { pointsToRevert } from '@/domain/rma';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

type Db = Prisma.TransactionClient | typeof prisma;

export async function loadLoyaltyConfig(db: Db = prisma): Promise<LoyaltyConfig> {
  const rows = await db.setting.findMany({
    where: { key: { in: [...LOYALTY_SETTING_KEYS] }, encrypted: false },
  });
  return loyaltyConfigFrom(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

const ENTRY_SELECT = {
  type: true,
  points: true,
  orderId: true,
  availableAt: true,
  expiresAt: true,
  createdAt: true,
  reason: true,
} as const;

async function accountEntries(db: Db, accountId: string) {
  return db.loyaltyLedgerEntry.findMany({
    where: { accountId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: ENTRY_SELECT,
  });
}

async function ensureAccount(db: Db, customerId: string): Promise<string> {
  const a = await db.loyaltyAccount.upsert({
    where: { customerId },
    update: {},
    create: { customerId },
    select: { id: true },
  });
  return a.id;
}

/** Serialises everything that changes one customer's balance (redeem, expire, adjust, revert). */
async function lockAccount(tx: Prisma.TransactionClient, accountId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "LoyaltyAccount" WHERE id = ${accountId} FOR UPDATE`;
}

export type Balance = { config: LoyaltyConfig; state: LedgerState };

export async function getBalance(
  customerId: string,
  now = new Date(),
  db: Db = prisma,
): Promise<Balance> {
  const config = await loadLoyaltyConfig(db);
  const account = await db.loyaltyAccount.findUnique({
    where: { customerId },
    select: { id: true },
  });
  const entries = account ? await accountEntries(db, account.id) : [];
  return { config, state: ledgerState(entries, now) };
}

/**
 * Records the points an order earns, as pending: they are earned on what the customer paid, and
 * released once the order is delivered and the withdrawal period is over. Idempotent per order.
 * Guest orders earn nothing.
 */
export async function accrueOrderPoints(
  db: Db,
  orderId: string,
  now = new Date(),
): Promise<number> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, customerId: true, totalBani: true, deliveredAt: true, pointsEarned: true },
  });
  if (!order?.customerId) return 0;
  const cfg = await loadLoyaltyConfig(db);
  const points = pointsEarned(order.totalBani, cfg);
  if (points <= 0) return 0;
  const accountId = await ensureAccount(db, order.customerId);
  const existing = await db.loyaltyLedgerEntry.count({
    where: { orderId, type: { in: ['EARN_PENDING', 'EARN_AVAILABLE'] } },
  });
  if (existing > 0) return 0;
  const availableAt = order.deliveredAt ? availableAtFor(order.deliveredAt, cfg) : null;
  await db.loyaltyLedgerEntry.create({
    data: {
      accountId,
      type: 'EARN_PENDING',
      points,
      orderId,
      availableAt,
      expiresAt: availableAt ? expiresAtFor(availableAt, cfg) : null,
      createdAt: now,
    },
  });
  await db.order.update({ where: { id: orderId }, data: { pointsEarned: points } });
  return points;
}

/** The order was delivered: its pending points get their release date (delivery + the hold period). */
export async function onOrderDelivered(db: Db, orderId: string, deliveredAt: Date): Promise<void> {
  const cfg = await loadLoyaltyConfig(db);
  const availableAt = availableAtFor(deliveredAt, cfg);
  await db.loyaltyLedgerEntry.updateMany({
    where: { orderId, type: 'EARN_PENDING', availableAt: null },
    data: { availableAt, expiresAt: expiresAtFor(availableAt, cfg) },
  });
}

/** Pending earnings whose release date has passed become available (also derived lazily on read). */
export async function releaseDueEarnings(now = new Date(), db: Db = prisma): Promise<number> {
  const r = await db.loyaltyLedgerEntry.updateMany({
    where: { type: 'EARN_PENDING', availableAt: { lte: now } },
    data: { type: 'EARN_AVAILABLE' },
  });
  return r.count;
}

/** Writes an EXPIRE entry for every account that holds points past their validity. */
export async function expireDuePoints(
  now = new Date(),
): Promise<{ accounts: number; points: number }> {
  const due = await prisma.loyaltyLedgerEntry.findMany({
    where: {
      type: { in: ['EARN_AVAILABLE', 'EARN_PENDING', 'ADJUST'] },
      points: { gt: 0 },
      expiresAt: { lte: now },
    },
    distinct: ['accountId'],
    select: { accountId: true },
  });
  let total = 0;
  let accounts = 0;
  for (const { accountId } of due) {
    const done = await prisma.$transaction(async (tx) => {
      await lockAccount(tx, accountId);
      const { expiredUnrecorded } = ledgerState(await accountEntries(tx, accountId), now);
      if (expiredUnrecorded <= 0) return 0;
      await tx.loyaltyLedgerEntry.create({
        data: {
          accountId,
          type: 'EXPIRE',
          points: -expiredUnrecorded,
          reason: 'expired',
          createdAt: now,
        },
      });
      return expiredUnrecorded;
    });
    if (done > 0) {
      accounts += 1;
      total += done;
    }
  }
  return { accounts, points: total };
}

export type RedeemQuote = { accountId: string; points: number; discountBani: number };

/**
 * What a cart's request comes to against the customer's real balance, with the account row locked
 * for the rest of the transaction (so two orders cannot spend the same points).
 */
export async function quoteRedeem(
  tx: Prisma.TransactionClient,
  args: { customerId: string; requested: number; goodsBani: number; now?: Date },
): Promise<RedeemQuote> {
  const now = args.now ?? new Date();
  const cfg = await loadLoyaltyConfig(tx);
  const accountId = await ensureAccount(tx, args.customerId);
  await lockAccount(tx, accountId);
  const { available } = ledgerState(await accountEntries(tx, accountId), now);
  return { accountId, ...effectiveRedeem(args.requested, args.goodsBani, available, cfg) };
}

/** Spends the quoted points on the order (the account is still locked from `quoteRedeem`). */
export async function recordRedeem(
  tx: Prisma.TransactionClient,
  quote: RedeemQuote,
  orderId: string,
  now = new Date(),
): Promise<void> {
  if (quote.points <= 0) return;
  await tx.loyaltyLedgerEntry.create({
    data: {
      accountId: quote.accountId,
      type: 'REDEEM',
      points: -quote.points,
      orderId,
      createdAt: now,
    },
  });
  await tx.order.update({ where: { id: orderId }, data: { pointsRedeemed: quote.points } });
}

/**
 * Cancellation or return of an order: its earned points are revoked and the points the customer paid
 * with come back. Safe to call twice (what was already undone is not undone again).
 */
export async function reverseOrderPoints(
  tx: Prisma.TransactionClient,
  orderId: string,
  reason: string,
  now = new Date(),
): Promise<{ reverted: number; restored: number }> {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { customerId: true } });
  if (!order?.customerId) return { reverted: 0, restored: 0 };
  const account = await tx.loyaltyAccount.findUnique({
    where: { customerId: order.customerId },
    select: { id: true },
  });
  if (!account) return { reverted: 0, restored: 0 };
  await lockAccount(tx, account.id);
  const { revertEarned, restoreRedeemed } = orderReversal(
    await accountEntries(tx, account.id),
    orderId,
  );
  if (revertEarned > 0)
    await tx.loyaltyLedgerEntry.create({
      data: {
        accountId: account.id,
        type: 'REVERT',
        points: -revertEarned,
        orderId,
        reason,
        createdAt: now,
      },
    });
  if (restoreRedeemed > 0) {
    const cfg = await loadLoyaltyConfig(tx);
    await tx.loyaltyLedgerEntry.create({
      data: {
        accountId: account.id,
        type: 'ADJUST',
        points: restoreRedeemed,
        orderId,
        reason,
        createdAt: now,
        expiresAt: expiresAtFor(now, cfg),
      },
    });
  }
  return { reverted: revertEarned, restored: restoreRedeemed };
}

/**
 * A refund after a return takes back the matching share of the points the order earned. A refund
 * of the whole order undoes everything (earned points revoked, points paid with restored).
 * Safe to call after each refund: it only takes back what earlier calls did not.
 */
export async function revertPointsForRefund(
  tx: Prisma.TransactionClient,
  orderId: string,
  refund: { refundedBani: number; totalBani: number },
  reason: string,
  now = new Date(),
): Promise<number> {
  if (refund.refundedBani >= refund.totalBani) {
    return (await reverseOrderPoints(tx, orderId, reason, now)).reverted;
  }
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { customerId: true } });
  if (!order?.customerId) return 0;
  const account = await tx.loyaltyAccount.findUnique({
    where: { customerId: order.customerId },
    select: { id: true },
  });
  if (!account) return 0;
  await lockAccount(tx, account.id);
  const mine = (await accountEntries(tx, account.id)).filter((e) => e.orderId === orderId);
  const earned = mine
    .filter((e) => e.type === 'EARN_PENDING' || e.type === 'EARN_AVAILABLE')
    .reduce((s, e) => s + e.points, 0);
  const reverted = -mine.filter((e) => e.type === 'REVERT').reduce((s, e) => s + e.points, 0);
  const points = pointsToRevert({
    earnedPoints: earned,
    revertedPoints: reverted,
    refundedBani: refund.refundedBani,
    totalBani: refund.totalBani,
  });
  if (points > 0)
    await tx.loyaltyLedgerEntry.create({
      data: {
        accountId: account.id,
        type: 'REVERT',
        points: -points,
        orderId,
        reason,
        createdAt: now,
      },
    });
  return points;
}

/** Welcome bonus for a new customer (when the program is on and a bonus is configured). */
export async function grantRegistrationBonus(
  tx: Prisma.TransactionClient,
  customerId: string,
  now = new Date(),
): Promise<number> {
  const cfg = await loadLoyaltyConfig(tx);
  if (!cfg.enabled || cfg.registrationBonus <= 0) return 0;
  const accountId = await ensureAccount(tx, customerId);
  await tx.loyaltyLedgerEntry.create({
    data: {
      accountId,
      type: 'ADJUST',
      points: cfg.registrationBonus,
      reason: 'registration_bonus',
      createdAt: now,
      expiresAt: expiresAtFor(now, cfg),
    },
  });
  return cfg.registrationBonus;
}

/** The loyalty bonus for an approved review; granted by the caller exactly once per review. */
export async function grantReviewBonus(
  tx: Prisma.TransactionClient,
  customerId: string,
  points: number,
  now = new Date(),
): Promise<number> {
  const cfg = await loadLoyaltyConfig(tx);
  if (!cfg.enabled || points <= 0) return 0;
  const accountId = await ensureAccount(tx, customerId);
  await tx.loyaltyLedgerEntry.create({
    data: {
      accountId,
      type: 'ADJUST',
      points,
      reason: 'review_bonus',
      createdAt: now,
      expiresAt: expiresAtFor(now, cfg),
    },
  });
  return points;
}

export type AdjustResult =
  | { ok: true }
  | {
      ok: false;
      code: 'invalid_points' | 'reason_required' | 'too_long' | 'exceeds_balance' | 'not_found';
    };

/** A manual correction by an operator: always with a reason, and audited. */
export async function adjustPoints(
  adminId: string,
  customerId: string,
  points: unknown,
  reason: string,
  now = new Date(),
): Promise<AdjustResult> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true },
  });
  if (!customer) return { ok: false, code: 'not_found' };
  const result = await prisma.$transaction(async (tx) => {
    const accountId = await ensureAccount(tx, customerId);
    await lockAccount(tx, accountId);
    const cfg = await loadLoyaltyConfig(tx);
    const { available } = ledgerState(await accountEntries(tx, accountId), now);
    const check = checkAdjustment(points, reason, available);
    if (!check.ok) return check;
    await tx.loyaltyLedgerEntry.create({
      data: {
        accountId,
        type: 'ADJUST',
        points: check.points,
        reason: check.reason,
        adminUserId: adminId,
        createdAt: now,
        expiresAt: check.points > 0 ? expiresAtFor(now, cfg) : null,
      },
    });
    return check;
  });
  if (!result.ok) return result;
  await writeAudit({
    adminUserId: adminId,
    action: 'loyalty.adjust',
    entityType: 'Customer',
    entityId: customerId,
    after: { points: result.points, reason: result.reason },
  });
  return { ok: true };
}

export type LedgerRow = {
  id: string;
  type: 'EARN_PENDING' | 'EARN_AVAILABLE' | 'REDEEM' | 'EXPIRE' | 'REVERT' | 'ADJUST';
  points: number;
  orderNumber: number | null;
  reason: string | null;
  availableAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
};

/** A customer's ledger (newest first) and balances. */
export async function loadLedger(
  customerId: string,
  now = new Date(),
  limit = 100,
): Promise<{ config: LoyaltyConfig; state: LedgerState; rows: LedgerRow[] }> {
  const config = await loadLoyaltyConfig();
  const account = await prisma.loyaltyAccount.findUnique({
    where: { customerId },
    select: { id: true },
  });
  if (!account) return { config, state: ledgerState([], now), rows: [] };
  const [all, rows] = await Promise.all([
    accountEntries(prisma, account.id),
    prisma.loyaltyLedgerEntry.findMany({
      where: { accountId: account.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      include: { order: { select: { number: true } } },
    }),
  ]);
  return {
    config,
    state: ledgerState(all, now),
    rows: rows.map((r) => ({
      id: r.id,
      type: r.type,
      points: r.points,
      orderNumber: r.order?.number ?? null,
      reason: r.reason,
      availableAt: r.availableAt,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
    })),
  };
}
