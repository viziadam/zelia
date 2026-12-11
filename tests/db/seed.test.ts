import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runSeed } from '../../prisma/seed/index';
import { createPrismaClient } from '../../src/server/db';

const url = process.env.TEST_DATABASE_URL ?? 'postgresql://shop:shop@localhost:5432/shop_test';
const prisma = createPrismaClient(url);

let available = true;
try {
  await prisma.$queryRaw`SELECT 1`;
} catch {
  available = false;
}

describe.skipIf(!available)('migrations + seed (database)', () => {
  beforeAll(async () => {
    execSync('pnpm exec prisma migrate deploy', {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    });
    await runSeed(prisma, { adminPassword: 'test-password-123' });
  }, 120_000);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('seeds the category tree in three languages', async () => {
    const cats = await prisma.category.findMany({ include: { translations: true } });
    expect(cats).toHaveLength(17);
    for (const c of cats)
      expect(c.translations.map((t) => t.locale).sort()).toEqual(['en', 'hu', 'ro']);
    const roots = cats
      .filter((c) => !c.parentId)
      .map((c) => c.translations.find((t) => t.locale === 'ro')!.slug);
    expect(roots.sort()).toEqual(['calatorie', 'genti']);
  });

  it('seeds 24 products in variant groups with 3 translations and unique slugs', async () => {
    const products = await prisma.product.findMany({
      include: { translations: true, images: true, variantGroup: true, packaging: true },
    });
    expect(products).toHaveLength(24);
    expect(await prisma.variantGroup.count()).toBe(11);
    for (const p of products) {
      expect(p.translations).toHaveLength(3);
      expect(p.images.length).toBeGreaterThanOrEqual(3);
      expect(p.packaging.length).toBeGreaterThan(0);
      expect(p.variantGroup).not.toBeNull();
    }
    const slugs = products.flatMap((p) => p.translations.map((t) => `${t.locale}:${t.slug}`));
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('seeds six orders with different statuses, numbered from 1001, B2C only', async () => {
    const orders = await prisma.order.findMany({
      orderBy: { number: 'asc' },
      include: { items: true, events: true },
    });
    expect(orders).toHaveLength(6);
    expect(orders[0]!.number).toBe(1001);
    expect(new Set(orders.map((o) => o.status)).size).toBe(6);
    for (const o of orders) {
      expect(o.totalBani).toBe(
        o.subtotalBani -
          o.promotionDiscountBani -
          o.volumeDiscountBani -
          o.couponDiscountBani -
          o.pointsDiscountBani +
          o.shippingBani +
          o.codFeeBani,
      );
      expect(o.items.length).toBeGreaterThan(0);
      expect(o.vatMode).toBe('HU_SUBJECT_EXEMPT');
    }
  });

  it('creates an owner admin without 2FA yet', async () => {
    const admin = await prisma.adminUser.findFirstOrThrow();
    expect(admin.role).toBe('OWNER');
    expect(admin.totpEnabledAt).toBeNull();
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('supports accent-insensitive and fuzzy matching (unaccent + pg_trgm)', async () => {
    const rows = await prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM "ProductTranslation" WHERE locale = 'ro' AND unaccent(name) ILIKE unaccent('%geanta%') LIMIT 3`;
    expect(rows.length).toBeGreaterThan(0);
    const sim = await prisma.$queryRaw<{ s: number }[]>`SELECT similarity('geanta', 'geantă') AS s`;
    expect(sim[0]!.s).toBeGreaterThan(0.3);
  });

  it('is re-runnable (seed wipes and recreates)', async () => {
    await runSeed(prisma, { adminPassword: 'test-password-123' });
    expect(await prisma.product.count()).toBe(24);
    expect((await prisma.order.findFirstOrThrow({ orderBy: { number: 'asc' } })).number).toBe(1001);
  }, 60_000);
});
