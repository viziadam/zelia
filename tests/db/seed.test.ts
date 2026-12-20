import { execSync } from 'node:child_process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

  describe('category listing queries', () => {
    const labels = {
      discount: (p: number) => `-${p}%`,
      isNew: 'Nou',
      limitedStock: 'Stoc limitat',
    };
    const load = async () => {
      process.env.DATABASE_URL = url; // the shared client reads it lazily
      const { getCategoryTree, findTrailByKey } =
        await import('../../src/server/catalog/categories');
      const { getFacets, getListing } = await import('../../src/server/catalog/listing');
      const { parseCatalogQuery } = await import('../../src/domain/catalog-query');
      const tree = await getCategoryTree('ro');
      const open = async (key: string, raw: Record<string, string> = {}) => {
        const trail = findTrailByKey(tree, key)!;
        const category = trail.at(-1)!;
        const facets = await getFacets(category, trail, 'ro');
        const query = parseCatalogQuery(
          raw,
          facets.attributes.map((a) => a.param),
        );
        return {
          category,
          facets,
          listing: await getListing(category, facets, query, 'ro', labels, 50),
        };
      };
      return { open };
    };

    it('lists one card per variant group, including subcategory products', async () => {
      const { open } = await load();
      const { listing } = await open('bags');
      const groups = await prisma.variantGroup.count({
        where: {
          products: {
            some: {
              categories: {
                some: { category: { OR: [{ key: 'bags' }, { parent: { key: 'bags' } }] } },
              },
            },
          },
        },
      });
      expect(listing.total).toBeGreaterThan(0);
      expect(listing.total).toBeLessThanOrEqual(groups);
      expect(new Set(listing.cards.map((c) => c.id)).size).toBe(listing.cards.length);
    });

    it('filters by colour, price and stock, and exposes facets', async () => {
      const { open } = await load();
      const all = await open('suitcases');
      expect(all.facets.attributes.map((a) => a.param)).toContain('culoare');
      expect(all.facets.price!.maxLei).toBeGreaterThanOrEqual(all.facets.price!.minLei);
      expect(all.facets.cabinAirlines.length).toBeGreaterThan(0);

      const black = await open('suitcases', { culoare: 'negru' });
      expect(black.listing.total).toBeGreaterThan(0);
      expect(black.listing.total).toBeLessThanOrEqual(all.listing.total);

      const none = await open('suitcases', { 'pret-min': '99999' });
      expect(none.listing.total).toBe(0);
    });

    it('sorts by price ascending', async () => {
      const { open } = await load();
      const { listing } = await open('bags', { sortare: 'pret-crescator' });
      const prices = listing.cards.map((c) => c.priceBani);
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
    });

    it('cabin filter only keeps products that fit', async () => {
      const { open } = await load();
      const airlineKey = (await open('suitcases')).facets.cabinAirlines[0]!.key;
      const fit = await open('suitcases', { cabina: airlineKey });
      const dims = await prisma.product.findMany({
        where: { id: { in: fit.listing.cards.map((c) => c.id) } },
        select: { heightCm: true, widthCm: true, depthCm: true },
      });
      for (const d of dims)
        expect(Math.max(d.heightCm ?? 999, d.widthCm ?? 999, d.depthCm ?? 999)).toBeLessThanOrEqual(
          80,
        );
    });
  });

  describe('product view', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      return import('../../src/server/catalog/product');
    };

    it('builds the view of a discounted suitcase variant', async () => {
      const { findProductBySlug, getProductView } = await load();
      const t = await prisma.productTranslation.findFirstOrThrow({
        where: { locale: 'ro', product: { sku: 'PPB088-ALB-S' } },
      });
      const id = await findProductBySlug('ro', t.slug);
      expect(id).toBe(t.productId);
      const now = new Date('2026-12-14T08:00:00Z'); // Monday 10:00 in Bucharest
      const v = (await getProductView('ro', id!, now))!;
      expect(v.priceBani).toBeLessThan(v.compareAtBani!);
      expect(v.lowestPriorBani).toBe(v.compareAtBani); // regular price before the discount
      expect(v.colors.length).toBeGreaterThan(1);
      expect(v.sizes.map((s) => s.key)).toEqual(['S', 'M', 'L']);
      expect(v.colors.find((c) => c.active)!.key).toBe('albastru');
      expect(v.delivery).toEqual({ from: '2026-12-17', to: '2026-12-21' });
      expect(v.cabin?.length).toBeGreaterThan(0);
      expect(v.images).toHaveLength(3);
      expect(v.slugs.hu).not.toBe('');
      expect(v.vat.noteKey).toBe('exempt');
    });

    it('does not resolve unknown or draft products, and falls back to Romanian slugs', async () => {
      const { findProductBySlug } = await load();
      expect(await findProductBySlug('ro', 'nu-exista')).toBeNull();
      const t = await prisma.productTranslation.findFirstOrThrow({ where: { locale: 'ro' } });
      expect(await findProductBySlug('en', t.slug)).toBe(t.productId);
      await prisma.product.update({ where: { id: t.productId }, data: { status: 'DRAFT' } });
      expect(await findProductBySlug('ro', t.slug)).toBeNull();
      await prisma.product.update({ where: { id: t.productId }, data: { status: 'ACTIVE' } });
    });

    it('a sold-out product has no delivery estimate', async () => {
      const { getProductView } = await load();
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'ELARA-NEG' } });
      const v = (await getProductView('ro', p.id))!;
      expect(v.stock).toBe('out_of_stock');
      expect(v.delivery).toBeNull();
    });
  });

  describe('search', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      return import('../../src/server/catalog/search');
    };
    const nameOf = async (id: string) =>
      (await prisma.productTranslation.findFirstOrThrow({ where: { productId: id, locale: 'ro' } }))
        .name;

    it('"geanta" finds "geantă" products (accent-insensitive)', async () => {
      const { searchProducts } = await load();
      const plain = await searchProducts('geanta', 'ro');
      const accented = await searchProducts('GEANTĂ', 'ro');
      expect(plain.length).toBeGreaterThan(5);
      expect(accented.map((r) => r.id).sort()).toEqual(plain.map((r) => r.id).sort());
      for (const r of plain) expect((await nameOf(r.id)).toLowerCase()).toContain('geant');
    });

    it('requires every word, and finds by brand and by cedilla spelling', async () => {
      const { searchProducts } = await load();
      const lina = await searchProducts('geanta umar lina', 'ro');
      expect(lina.length).toBeGreaterThan(0);
      for (const r of lina) expect(await nameOf(r.id)).toContain('Lina');
      expect((await searchProducts('peterson', 'ro')).length).toBeGreaterThan(0);
      expect((await searchProducts('geanta xyzabc', 'ro')).length).toBe(0);
      expect((await searchProducts('roșu', 'ro')).length).toBe(
        (await searchProducts('rosu', 'ro')).length,
      );
    });

    it('tolerates a typo in longer words', async () => {
      const { searchProducts } = await load();
      const typo = await searchProducts('rucsak', 'ro');
      expect(typo.length).toBeGreaterThan(0);
      for (const r of typo) expect(await nameOf(r.id)).toContain('Rucsac');
    });

    it('ranks name matches first and ignores inactive products', async () => {
      const { searchProducts } = await load();
      const { rankByRelevance } = await import('../../src/domain/search');
      const ranked = rankByRelevance(await searchProducts('troler', 'ro'));
      expect(await nameOf(ranked[0]!.id)).toMatch(/^Troler/);
      const first = ranked[0]!;
      await prisma.product.update({ where: { id: first.id }, data: { status: 'DRAFT' } });
      expect((await searchProducts('troler', 'ro')).some((r) => r.id === first.id)).toBe(false);
      await prisma.product.update({ where: { id: first.id }, data: { status: 'ACTIVE' } });
    });

    it('searches the Hungarian fields and falls back to Romanian', async () => {
      const { searchProducts } = await load();
      const hu = await searchProducts('taska', 'hu');
      const t = await prisma.productTranslation.findMany({ where: { locale: 'hu' }, take: 1 });
      expect(t.length).toBe(1);
      expect(hu.length + (await searchProducts('geanta', 'hu')).length).toBeGreaterThan(0);
    });

    it('builds results with category chips and suggestions', async () => {
      const { getSearchResults, getSuggestions } = await load();
      const labels = { discount: () => '', isNew: 'new', limitedStock: 'few' };
      const res = await getSearchResults({
        q: 'geanta',
        locale: 'ro',
        sort: 'recommended',
        page: 1,
        categoryKey: null,
        labels,
        pageSize: 4,
      });
      expect(res.cards).toHaveLength(4);
      expect(res.total).toBeGreaterThanOrEqual(5);
      expect(res.pageCount).toBe(Math.ceil(res.total / 4));
      expect(res.categories.length).toBeGreaterThan(0);
      const scoped = await getSearchResults({
        q: 'geanta',
        locale: 'ro',
        sort: 'price-asc',
        page: 1,
        categoryKey: res.categories[0]!.key,
        labels,
      });
      expect(scoped.total).toBe(res.categories[0]!.count);
      const s = await getSuggestions('troler', 'ro');
      expect(s.products.length).toBeGreaterThan(0);
      expect(s.categories.map((c) => c.name)).toContain('Trolere');
      expect((await getSuggestions('  ', 'ro')).products).toEqual([]);
    });
  });

  describe('cart', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      return import('../../src/server/cart/cart');
    };
    const product = (sku: string) => prisma.product.findFirstOrThrow({ where: { sku } });

    it('adds, merges and caps quantities at the available stock', async () => {
      const { addToCart, getCartView, newCartToken } = await load();
      const token = newCartToken();
      const p = await product('PPB088-ALB-S');
      const available = Math.max(0, p.supplierStock - p.stockBuffer);
      expect(available).toBeGreaterThan(1);
      expect((await addToCart(token, 'ro', p.id, 1)).status).toBe('added');
      const second = await addToCart(token, 'ro', p.id, 1);
      expect(second).toEqual({ status: 'added', count: 2 });
      const capped = await addToCart(token, 'ro', p.id, 500);
      expect(capped.status).toBe('limited');
      expect(capped.count).toBe(Math.min(99, available));
      const view = (await getCartView(token, 'ro'))!;
      expect(view.lines).toHaveLength(1);
      expect(view.lines[0]!.variant).toContain('Albastru');
      expect(view.totals.subtotalBani).toBe(p.priceBani * Math.min(99, available));
    });

    it('rejects sold-out, unknown and inactive products and bad quantities', async () => {
      const { addToCart, newCartToken } = await load();
      const token = newCartToken();
      const soldOut = await product('ELARA-NEG');
      expect((await addToCart(token, 'ro', soldOut.id, 1)).status).toBe('sold_out');
      expect((await addToCart(token, 'ro', 'nope', 1)).status).toBe('invalid');
      const ok = await product('PPB088-ALB-S');
      expect((await addToCart(token, 'ro', ok.id, 0)).status).toBe('invalid');
      expect((await addToCart(token, 'ro', ok.id, Number.NaN)).status).toBe('invalid');
      await prisma.product.update({ where: { id: ok.id }, data: { status: 'DRAFT' } });
      expect((await addToCart(token, 'ro', ok.id, 1)).status).toBe('invalid');
      await prisma.product.update({ where: { id: ok.id }, data: { status: 'ACTIVE' } });
    });

    it('updates and removes lines; the cart is found again by its token', async () => {
      const { addToCart, setQuantity, getCartView, newCartToken } = await load();
      const token = newCartToken();
      const a = await product('PPB088-ALB-S');
      const b = await product('PPB088-NEG-S');
      await addToCart(token, 'hu', a.id, 1);
      await addToCart(token, 'hu', b.id, 2);
      expect(await setQuantity(token, a.id, 3)).toBe(5);
      expect(await setQuantity(token, b.id, 0)).toBe(3);
      const view = (await getCartView(token, 'hu'))!;
      expect(view.lines.map((l) => l.productId)).toEqual([a.id]);
      expect(await setQuantity('unknown-token-0000000000', a.id, 1)).toBeNull();
      expect(await getCartView(null, 'ro')).toBeNull();
      expect(await getCartView('unknown-token-0000000000', 'ro')).toBeNull();
    });

    it('flags lines whose product sold out or was deactivated after being added', async () => {
      const { addToCart, getCartView, newCartToken } = await load();
      const token = newCartToken();
      const p = await product('PPB088-ALB-M');
      await addToCart(token, 'ro', p.id, 2);
      await prisma.product.update({ where: { id: p.id }, data: { supplierStock: 2 } });
      let v = (await getCartView(token, 'ro'))!;
      expect(v.lines[0]).toMatchObject({ issue: 'quantity_reduced', effectiveQuantity: 1 });
      await prisma.product.update({ where: { id: p.id }, data: { supplierStock: 0 } });
      v = (await getCartView(token, 'ro'))!;
      expect(v.lines[0]).toMatchObject({ issue: 'out_of_stock', effectiveQuantity: 0 });
      expect(v.totals.subtotalBani).toBe(0);
      await prisma.product.update({
        where: { id: p.id },
        data: { supplierStock: p.supplierStock },
      });
    });

    it('applies the shipping rule of the default method (free over the threshold)', async () => {
      const { addToCart, getCartView, newCartToken } = await load();
      const token = newCartToken();
      const p = await product('PPB088-NEG-M');
      await addToCart(token, 'ro', p.id, 1);
      const v = (await getCartView(token, 'ro'))!;
      expect(v.shipping?.name).toMatch(/Curier/);
      const method = await prisma.shippingMethod.findFirstOrThrow({ orderBy: { position: 'asc' } });
      expect(v.totals.shippingBani).toBe(
        v.totals.subtotalBani >= method.freeOverBani! ? 0 : method.priceBani,
      );
      expect(v.totals.freeShipping?.thresholdBani).toBe(method.freeOverBani);
    });
  });

  describe('checkout', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [cart, order] = await Promise.all([
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
      ]);
      return { ...cart, ...order };
    };
    const data = {
      firstName: 'Ana',
      lastName: 'Popescu',
      phone: '+40721234567',
      email: 'ana@example.ro',
      county: 'Cluj',
      city: 'Cluj-Napoca',
      street: 'Strada Memorandumului 10',
      details: 'Bl. 2, ap. 5',
      postalCode: '400114',
      shippingMethod: 'courier',
      paymentMethod: 'COD' as const,
      termsAccepted: true,
      newsletter: true,
    };
    const sku = (s: string) => prisma.product.findFirstOrThrow({ where: { sku: s } });

    it('creates a confirmed cash-on-delivery order with price, VAT and delivery snapshots', async () => {
      const { addToCart, placeOrder, newCartToken } = await load();
      const token = newCartToken();
      const a = await sku('COSM1-NEG');
      await addToCart(token, 'ro', a.id, 2);
      const r = await placeOrder({
        token,
        locale: 'ro',
        data,
        vatNote: 'Prețul nu include TVA',
        now: new Date('2026-12-14T08:00:00Z'), // Monday 10:00 in Bucharest
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const o = await prisma.order.findUniqueOrThrow({
        where: { publicId: r.publicId },
        include: { items: true, events: true },
      });
      expect(o.number).toBeGreaterThanOrEqual(1001);
      expect(o).toMatchObject({
        status: 'CONFIRMED',
        paymentMethod: 'COD',
        paymentStatus: 'COD',
        email: 'ana@example.ro',
        shipCounty: 'Cluj',
        shipDetails: 'Bl. 2, ap. 5',
        vatMode: 'HU_SUBJECT_EXEMPT',
        vatNote: 'Prețul nu include TVA',
        vatIncludedBani: 0,
        newsletterOptIn: true,
        subtotalBani: a.priceBani * 2,
      });
      // 2 × 79,99 = 159,98 → below the free-shipping threshold: + 19,99 shipping + 9,99 COD fee
      expect(o.shippingBani).toBe(1999);
      expect(o.codFeeBani).toBe(999);
      expect(o.totalBani).toBe(a.priceBani * 2 + 1999 + 999);
      expect(o.shippingMethodName).toMatch(/Curier/);
      expect(o.expectedDeliveryDate?.toISOString().slice(0, 10)).toBe('2026-12-21');
      expect(o.items).toHaveLength(1);
      expect(o.items[0]).toMatchObject({
        sku: 'COSM1-NEG',
        quantity: 2,
        unitPriceBani: a.priceBani,
        lineTotalBani: a.priceBani * 2,
        variantLabel: 'Negru',
      });
      expect(o.events.map((e) => e.toStatus)).toEqual(['CONFIRMED']);
      // the cart is consumed
      expect(await prisma.cart.findUnique({ where: { token } })).toBeNull();
    });

    it('a second submit of the same cart creates no second order', async () => {
      const { addToCart, placeOrder, newCartToken } = await load();
      const token = newCartToken();
      await addToCart(token, 'ro', (await sku('COSM1-BEJ')).id, 1);
      const before = await prisma.order.count();
      const results = await Promise.all([
        placeOrder({ token, locale: 'ro', data, vatNote: '' }),
        placeOrder({ token, locale: 'ro', data, vatNote: '' }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await prisma.order.count()).toBe(before + 1);
    });

    it('refuses empty carts, sold-out lines, unknown shipping and disabled payment', async () => {
      const { addToCart, placeOrder, newCartToken } = await load();
      expect(await placeOrder({ token: newCartToken(), locale: 'ro', data, vatNote: '' })).toEqual({
        ok: false,
        code: 'empty_cart',
      });

      const token = newCartToken();
      const p = await sku('PPB088-ALB-L');
      await addToCart(token, 'ro', p.id, 2);
      expect(
        await placeOrder({
          token,
          locale: 'ro',
          data: { ...data, shippingMethod: 'nope' },
          vatNote: '',
        }),
      ).toEqual({ ok: false, code: 'invalid_shipping' });
      // card is not available until the card slice enables it
      expect(
        await placeOrder({
          token,
          locale: 'ro',
          data: { ...data, paymentMethod: 'CARD' },
          vatNote: '',
        }),
      ).toEqual({ ok: false, code: 'invalid_payment' });
      await prisma.product.update({ where: { id: p.id }, data: { supplierStock: 0 } });
      expect(await placeOrder({ token, locale: 'ro', data, vatNote: '' })).toEqual({
        ok: false,
        code: 'cart_issues',
      });
      await prisma.product.update({
        where: { id: p.id },
        data: { supplierStock: p.supplierStock },
      });
      // nothing was consumed by the failures
      expect(await prisma.cart.findUnique({ where: { token } })).not.toBeNull();
    });

    it('snapshots the OSS VAT included in the total, and later mode changes do not touch the order', async () => {
      const { addToCart, placeOrder, newCartToken } = await load();
      await prisma.setting.update({ where: { key: 'vat.mode' }, data: { value: 'OSS_RO_21' } });
      try {
        const token = newCartToken();
        await addToCart(token, 'ro', (await sku('COSM1-NEG')).id, 1);
        const r = await placeOrder({
          token,
          locale: 'ro',
          data,
          vatNote: 'Prețul include TVA 21%.',
        });
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const o = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
        expect(o.vatMode).toBe('OSS_RO_21');
        expect(o.vatRateBps).toBe(2100);
        expect(o.vatIncludedBani).toBe(Math.floor((o.totalBani * 2100 * 2 + 12100) / (12100 * 2)));
      } finally {
        await prisma.setting.update({
          where: { key: 'vat.mode' },
          data: { value: 'HU_SUBJECT_EXEMPT' },
        });
      }
    });
  });

  describe('card payment', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [cart, order, pay, mock] = await Promise.all([
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/payments/orders'),
        import('../../src/server/payments/mock-provider'),
      ]);
      return { ...cart, ...order, ...pay, ...mock };
    };
    const data = {
      firstName: 'Ion',
      lastName: 'Ionescu',
      phone: '+40722333444',
      email: 'ion@example.ro',
      county: 'Iași',
      city: 'Iași',
      street: 'Strada Lăpușneanu 1',
      details: null,
      postalCode: '700001',
      shippingMethod: 'courier',
      paymentMethod: 'CARD' as const,
      termsAccepted: true,
      newsletter: false,
    };
    async function cardOrder() {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(
        token,
        'ro',
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-BEJ' } })).id,
        1,
      );
      const r = await m.placeOrder({ token, locale: 'ro', data, vatNote: '', cardEnabled: true });
      if (!r.ok) throw new Error(r.code);
      const order = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      return { m, order };
    }

    it('a card order waits for payment, with no COD fee', async () => {
      const { order } = await cardOrder();
      expect(order).toMatchObject({
        status: 'AWAITING_PAYMENT',
        paymentMethod: 'CARD',
        paymentStatus: 'PENDING',
        codFeeBani: 0,
      });
      expect(order.totalBani).toBe(order.subtotalBani + order.shippingBani);
    });

    it('creates one intent per order and re-uses it', async () => {
      const { m, order } = await cardOrder();
      const a = await m.preparePayment(order.publicId);
      const b = await m.preparePayment(order.publicId);
      expect(a).toMatchObject({ state: 'pay', kind: 'mock' });
      expect(b).toEqual(a);
      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.stripePaymentIntentId).toBe(`pi_mock_${order.id}`);
    });

    it('a signed success webhook confirms the order once, however often it is delivered', async () => {
      const { m, order } = await cardOrder();
      await m.preparePayment(order.publicId);
      const hook = m.signMockWebhook('payment_intent.succeeded', `pi_mock_${order.id}`, order.id);
      expect(await m.handlePaymentWebhook(hook.payload, hook.signature)).toBe('ok');
      expect(await m.handlePaymentWebhook(hook.payload, hook.signature)).toBe('ok');
      const paid = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { events: true },
      });
      expect(paid).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
      expect(paid.paidAt).not.toBeNull();
      expect(paid.events.filter((e) => e.type === 'PAYMENT')).toHaveLength(1);
      expect((await m.preparePayment(order.publicId)).state).toBe('paid');
    });

    it('a failed payment can be retried and then succeed', async () => {
      const { m, order } = await cardOrder();
      await m.preparePayment(order.publicId);
      expect(await m.payWithMock(order.publicId, '4000 0000 0000 0002')).toBe('declined');
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
        status: 'AWAITING_PAYMENT',
        paymentStatus: 'FAILED',
      });
      expect((await m.preparePayment(order.publicId)).state).toBe('pay');
      expect(await m.payWithMock(order.publicId, '4242 4242 4242 4242')).toBe('paid');
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
      });
      // a late "failed" event cannot undo a payment
      const late = m.signMockWebhook(
        'payment_intent.payment_failed',
        `pi_mock_${order.id}`,
        order.id,
      );
      await m.handlePaymentWebhook(late.payload, late.signature);
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus,
      ).toBe('PAID');
    });

    it('sends the confirmation e-mail once, when the card payment succeeds', async () => {
      const { m, order } = await cardOrder();
      await m.preparePayment(order.publicId);
      const mails = () =>
        prisma.orderEvent.findMany({ where: { orderId: order.id, type: 'EMAIL' } });
      expect(await mails()).toHaveLength(0); // nothing while the payment is open
      const hook = m.signMockWebhook('payment_intent.succeeded', `pi_mock_${order.id}`, order.id);
      await m.handlePaymentWebhook(hook.payload, hook.signature);
      await m.handlePaymentWebhook(hook.payload, hook.signature);
      const events = await mails();
      expect(events).toHaveLength(1);
      expect(events[0]?.data).toMatchObject({
        kind: 'order_confirmation',
        status: 'sent',
        to: 'ion@example.ro',
        locale: 'ro',
      });
    });

    it('rejects a webhook with a bad signature and changes nothing', async () => {
      const { m, order } = await cardOrder();
      const hook = m.signMockWebhook('payment_intent.succeeded', `pi_mock_${order.id}`, order.id);
      expect(await m.handlePaymentWebhook(hook.payload, 't=1,v1=deadbeef')).toBe(
        'invalid_signature',
      );
      expect(await m.handlePaymentWebhook(hook.payload, null)).toBe('invalid_signature');
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus,
      ).toBe('PENDING');
    });

    it('does not offer payment for cash-on-delivery orders', async () => {
      const m = await load();
      const cod = await prisma.order.findFirstOrThrow({ where: { paymentMethod: 'COD' } });
      expect((await m.preparePayment(cod.publicId)).state).toBe('unavailable');
      expect(await m.payWithMock(cod.publicId, '4242424242424242')).toBe('unavailable');
    });
  });
  describe('order e-mails', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [cart, order, mail, transport] = await Promise.all([
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/email/send-order-email'),
        import('../../src/server/email/transport'),
      ]);
      return { ...cart, ...order, ...mail, ...transport };
    };
    async function codOrder(locale: 'ro' | 'hu' | 'en') {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(
        token,
        locale,
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
        1,
      );
      const r = await m.placeOrder({
        token,
        locale,
        vatNote: 'Test note',
        data: {
          firstName: 'Eva',
          lastName: 'Nagy',
          phone: '+40723111222',
          email: 'eva@example.ro',
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Test 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
      });
      if (!r.ok) throw new Error(r.code);
      return { m, publicId: r.publicId, number: r.number };
    }
    const events = (publicId: string) =>
      prisma.orderEvent.findMany({
        where: { order: { publicId }, type: 'EMAIL' },
        orderBy: { createdAt: 'asc' },
      });

    it.each([
      ['ro', 'a fost primită'],
      ['hu', 'megkaptuk'],
      ['en', 'received'],
    ] as const)('records a %s confirmation and never sends it twice', async (locale, word) => {
      const { m, publicId, number } = await codOrder(locale);
      expect(await m.sendOrderEmail({ publicId }, 'order_confirmation')).toBe('sent');
      expect(await m.sendOrderEmail({ publicId }, 'order_confirmation')).toBe('skipped');
      const list = await events(publicId);
      expect(list).toHaveLength(1);
      const data = list[0]?.data as { subject: string; status: string };
      expect(data.status).toBe('sent');
      expect(data.subject).toContain(String(number));
      expect(data.subject).toContain(word);
    });

    it('allows the shipped mail to be sent again when forced, and records a failure without throwing', async () => {
      const { m, publicId } = await codOrder('ro');
      await prisma.order.update({
        where: { publicId },
        data: {
          carrier: 'FAN Courier',
          trackingNumber: 'AWB1',
          trackingUrl: 'https://t.test/AWB1',
        },
      });
      expect(await m.sendOrderEmail({ publicId }, 'order_shipped')).toBe('sent');
      expect(await m.sendOrderEmail({ publicId }, 'order_shipped')).toBe('sent');
      m.setEmailTransportForTests({
        kind: 'smtp',
        send: async () => {
          throw new Error('connection refused');
        },
      });
      try {
        expect(await m.sendOrderEmail({ publicId }, 'order_cancelled')).toBe('failed');
      } finally {
        m.setEmailTransportForTests(undefined);
      }
      const list = await events(publicId);
      expect(list.map((e) => (e.data as { status: string }).status)).toEqual([
        'sent',
        'sent',
        'failed',
      ]);
      expect(list[2]?.data).toMatchObject({ error: 'connection refused' });
      // a failed attempt does not block a later retry
      expect(await m.sendOrderEmail({ publicId }, 'order_cancelled')).toBe('sent');
    });
  });
  describe('customer accounts', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [acc, cart, order] = await Promise.all([
        import('../../src/server/account/customer'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
      ]);
      return { ...acc, ...cart, ...order };
    };
    const RUN = Date.now().toString(36);
    const reg = (tag: string) => ({
      email: `acc-${RUN}-${tag}@example.ro`,
      password: 'correct horse battery',
      firstName: 'Ana',
      lastName: 'Pop',
    });
    const create = async (tag: string) => {
      const m = await load();
      const data = reg(tag);
      const r = await m.registerCustomer({ data, locale: 'ro', consentText: 'Accept termenii' });
      if (!r.ok) throw new Error(r.code);
      return { m, id: r.id, data };
    };

    it('registers once per e-mail, stores only a hash and logs the consent text', async () => {
      const { m, id, data } = await create('reg');
      const row = await prisma.customer.findUniqueOrThrow({ where: { id } });
      expect(row.passwordHash).not.toBeNull();
      expect(row.passwordHash).not.toContain(data.password);
      const consents = await prisma.consentLog.findMany({ where: { subject: id } });
      expect(consents.map((c) => c.kind).sort()).toEqual(['PRIVACY', 'TERMS']);
      expect(consents[0]).toMatchObject({ granted: true, text: 'Accept termenii', locale: 'ro' });
      expect(await m.registerCustomer({ data, locale: 'ro', consentText: 'x' })).toEqual({
        ok: false,
        code: 'email_taken',
      });
    });

    it('signs in only with the right password', async () => {
      const { m, data } = await create('login');
      expect(await m.verifyCustomerLogin(data.email, data.password)).toMatchObject({
        email: data.email,
      });
      expect(await m.verifyCustomerLogin(data.email, 'wrong password!')).toBeNull();
      expect(await m.verifyCustomerLogin('nobody@example.ro', data.password)).toBeNull();
    });

    it('password reset: one-time, expiring, replaces older links, hides unknown addresses', async () => {
      const { m, data } = await create('reset');
      expect(await m.createPasswordReset('nobody@example.ro')).toBeNull();
      const first = await m.createPasswordReset(data.email);
      const second = await m.createPasswordReset(data.email);
      expect(first && second).toBeTruthy();
      expect(await m.isResetTokenValid(first!.token)).toBe(false); // replaced by the newer link
      expect(await m.isResetTokenValid(second!.token)).toBe(true);
      const stored = await prisma.passwordResetToken.findMany({
        where: { customer: { email: data.email } },
      });
      expect(stored).toHaveLength(1);
      expect(stored[0]?.tokenHash).not.toBe(second!.token); // only the hash is stored
      expect(await m.resetPassword(second!.token, 'short')).toBe('too_short');
      expect(await m.resetPassword(second!.token, 'a brand new password')).toBe('ok');
      expect(await m.resetPassword(second!.token, 'another new password')).toBe('invalid_token');
      expect(await m.verifyCustomerLogin(data.email, data.password)).toBeNull();
      expect(await m.verifyCustomerLogin(data.email, 'a brand new password')).not.toBeNull();
      // expiry
      const late = await m.createPasswordReset(data.email, new Date(Date.now() - 2 * 3600_000));
      expect(await m.resetPassword(late!.token, 'yet another password')).toBe('invalid_token');
    });

    it('merges the guest cart with the account cart on sign-in, within stock', async () => {
      const { m, id } = await create('cart');
      const prod = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } });
      const other = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-BEJ' } });
      const oldToken = m.newCartToken();
      await m.addToCart(oldToken, 'ro', prod.id, 1);
      await m.attachCartToCustomer(oldToken, id);
      const guest = m.newCartToken();
      await m.addToCart(guest, 'ro', prod.id, 1);
      await m.addToCart(guest, 'ro', other.id, 2);
      expect(await m.mergeCartsOnLogin(id, guest)).toBe(guest);
      const items = await prisma.cartItem.findMany({
        where: { cart: { token: guest } },
        orderBy: { quantity: 'asc' },
      });
      expect(items.map((i) => [i.productId, i.quantity])).toEqual([
        [prod.id, 2],
        [other.id, 2],
      ]);
      expect(await prisma.cart.findUnique({ where: { token: oldToken } })).toBeNull();
      expect((await prisma.cart.findUniqueOrThrow({ where: { token: guest } })).customerId).toBe(
        id,
      );
      // a browser without a cart picks up the account's cart
      expect(await m.mergeCartsOnLogin(id, null)).toBe(guest);
    });

    it('does not take over a cart that belongs to another customer', async () => {
      const a = await create('cart-a');
      const b = await create('cart-b');
      const token = a.m.newCartToken();
      await a.m.addToCart(
        token,
        'ro',
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
        1,
      );
      await a.m.attachCartToCustomer(token, a.id);
      expect(await b.m.mergeCartsOnLogin(b.id, token)).toBeNull();
      expect((await prisma.cart.findUniqueOrThrow({ where: { token } })).customerId).toBe(a.id);
    });

    it('keeps a default address, limits the count and never touches other customers', async () => {
      const a = await create('addr-a');
      const b = await create('addr-b');
      const base = {
        firstName: 'Ana',
        lastName: 'Pop',
        phone: '+40721234567',
        county: 'Cluj',
        city: 'Cluj-Napoca',
        street: 'Strada 1',
        details: null,
        postalCode: '400114',
        isDefault: false,
      };
      const first = await a.m.saveAddress(a.id, base);
      const second = await a.m.saveAddress(a.id, { ...base, street: 'Strada 2', isDefault: true });
      expect(first.ok && second.ok).toBe(true);
      const list = await a.m.listAddresses(a.id);
      expect(list.map((x) => [x.street, x.isDefault])).toEqual([
        ['Strada 2', true],
        ['Strada 1', false],
      ]);
      // another customer cannot edit or delete it
      const foreign = list[0]!.id;
      expect(await b.m.saveAddress(b.id, base, foreign)).toEqual({ ok: false, code: 'not_found' });
      expect(await b.m.deleteAddress(b.id, foreign)).toBe(false);
      // deleting the default promotes another one
      expect(await a.m.deleteAddress(a.id, foreign)).toBe(true);
      expect((await a.m.listAddresses(a.id)).map((x) => x.isDefault)).toEqual([true]);
      for (let i = 0; i < 9; i++) await a.m.saveAddress(a.id, { ...base, street: `S${i}` });
      expect(await a.m.saveAddress(a.id, base)).toEqual({ ok: false, code: 'too_many' });
    });

    it('wishlist toggles and skips unknown products', async () => {
      const { m, id } = await create('wish');
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } });
      expect(await m.toggleWishlist(id, p.id)).toBe(true);
      expect(await m.toggleWishlist(id, p.id, true)).toBe(true);
      expect(await m.wishlistProductIds(id)).toEqual([p.id]);
      expect(await m.toggleWishlist(id, p.id)).toBe(false);
      expect(await m.wishlistProductIds(id)).toEqual([]);
      expect(await m.toggleWishlist(id, 'nope')).toBeNull();
    });

    it('lists only the customer’s own orders', async () => {
      const a = await create('ord-a');
      const b = await create('ord-b');
      const token = a.m.newCartToken();
      await a.m.addToCart(
        token,
        'ro',
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
        1,
      );
      const placed = await a.m.placeOrder({
        token,
        locale: 'ro',
        vatNote: '',
        customerId: a.id,
        data: {
          firstName: 'Ana',
          lastName: 'Pop',
          phone: '+40721234567',
          email: a.data.email,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
      });
      if (!placed.ok) throw new Error(placed.code);
      expect((await a.m.listCustomerOrders(a.id)).map((o) => o.publicId)).toEqual([
        placed.publicId,
      ]);
      expect(await b.m.listCustomerOrders(b.id)).toEqual([]);
      expect(await b.m.getCustomerOrder(b.id, placed.publicId)).toBeNull();
      expect(await a.m.getCustomerOrder(a.id, placed.publicId)).not.toBeNull();
    });

    it('exports the data, records a deletion request and can anonymise', async () => {
      const { m, id, data } = await create('gdpr');
      await m.saveAddress(id, {
        firstName: 'Ana',
        lastName: 'Pop',
        phone: '+40721234567',
        county: 'Cluj',
        city: 'Cluj-Napoca',
        street: 'Strada 1',
        details: null,
        postalCode: '400114',
        isDefault: true,
      });
      const dump = (await m.exportCustomerData(id)) as {
        account: { email: string };
        addresses: unknown[];
        consents: { kind: string }[];
      };
      expect(dump.account.email).toBe(data.email);
      expect(dump.addresses).toHaveLength(1);
      expect(dump.consents.map((c) => c.kind).sort()).toEqual(['PRIVACY', 'TERMS']);
      expect(JSON.stringify(dump)).not.toContain('passwordHash');

      await m.requestDeletion(id);
      expect(
        (await prisma.customer.findUniqueOrThrow({ where: { id } })).deletionRequestedAt,
      ).not.toBeNull();
      await m.requestDeletion(id, true);
      expect(
        (await prisma.customer.findUniqueOrThrow({ where: { id } })).deletionRequestedAt,
      ).toBeNull();

      await m.anonymizeCustomer(id);
      const gone = await prisma.customer.findUniqueOrThrow({ where: { id } });
      expect(gone).toMatchObject({ firstName: null, passwordHash: null, phone: null });
      expect(gone.email).toBe(`deleted-${id}@anonymized.invalid`);
      expect(gone.anonymizedAt).not.toBeNull();
      expect(await prisma.address.count({ where: { customerId: id } })).toBe(0);
      expect(await m.verifyCustomerLogin(gone.email, data.password)).toBeNull();
    });
  });
  describe('admin products', () => {
    const RUN = Date.now().toString(36);
    const createdIds: string[] = [];
    let uploadDir = '';
    const load = async () => {
      process.env.DATABASE_URL = url;
      const { mkdtempSync } = await import('node:fs');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      uploadDir ||= mkdtempSync(join(tmpdir(), 'zelia-uploads-'));
      process.env.UPLOAD_DIR = uploadDir;
      const [products, form] = await Promise.all([
        import('../../src/server/admin/products'),
        import('../../src/domain/product-form'),
      ]);
      return { ...products, ...form };
    };
    const formFor = async (tag: string, patch: Record<string, unknown> = {}) => {
      const m = await load();
      const input = m.emptyProductForm();
      Object.assign(input, {
        sku: `T-${RUN}-${tag}`,
        brand: 'Testbrand',
        price: '129,99',
        status: 'ACTIVE',
        ...patch,
      });
      input.translations.ro.name = `Rucsac ${RUN} ${tag}`;
      input.translations.hu.name = `Hátizsák ${RUN} ${tag}`;
      const { data, errors } = m.validateProductForm(input);
      if (!data) throw new Error(JSON.stringify(errors));
      return { m, data };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0]);

    afterAll(async () => {
      await prisma.product.deleteMany({ where: { id: { in: createdIds } } });
      await prisma.variantGroup.deleteMany({ where: { code: { startsWith: `vg-${RUN}` } } });
      if (uploadDir) {
        const { rm } = await import('node:fs/promises');
        await rm(uploadDir, { recursive: true, force: true });
      }
    });

    it('creates a product with translations, categories, packaging and a price history entry', async () => {
      const category = await prisma.category.findFirstOrThrow();
      const { m, data } = await formFor('create', {
        categoryIds: [category.id],
        packaging: [{ material: 'carton', grams: '120' }],
        variantGroupCode: `vg-${RUN}`,
      });
      const res = await m.saveProduct(await adminId(), null, data);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      createdIds.push(res.id);
      const p = await prisma.product.findUniqueOrThrow({
        where: { id: res.id },
        include: { translations: true, categories: true, packaging: true, variantGroup: true },
      });
      expect(p.priceBani).toBe(12999);
      expect(p.publishedAt).not.toBeNull();
      expect(p.translations.map((t) => t.locale).sort()).toEqual(['hu', 'ro']);
      expect(p.categories).toMatchObject([{ categoryId: category.id, isPrimary: true }]);
      expect(p.packaging).toMatchObject([{ material: 'carton', grams: 120 }]);
      expect(p.variantGroup?.code).toBe(`vg-${RUN}`);
      expect(await prisma.priceHistory.count({ where: { productId: res.id } })).toBe(1);
      expect(
        await prisma.auditLog.count({ where: { action: 'product.create', entityId: res.id } }),
      ).toBe(1);
      // round-trip into the editor form
      const edit = await m.getProductForEdit(res.id);
      expect(edit?.form.price).toBe('129,99');
      expect(edit?.form.translations.hu.name).toContain('Hátizsák');
      expect(edit?.form.translations.en.name).toBe('');
      expect(edit?.form.primaryCategoryId).toBe(category.id);
    });

    it('rejects a duplicate SKU or slug without writing anything', async () => {
      const { m, data } = await formFor('dup');
      const first = await m.saveProduct(await adminId(), null, data);
      if (!first.ok) throw new Error('setup failed');
      createdIds.push(first.id);
      const before = await prisma.product.count();
      expect(await m.saveProduct(await adminId(), null, data)).toEqual({
        ok: false,
        code: 'sku_taken',
      });
      const sameSlug = { ...data, sku: `T-${RUN}-dup2` };
      expect(await m.saveProduct(await adminId(), null, sameSlug)).toEqual({
        ok: false,
        code: 'slug_taken',
        locale: 'ro',
      });
      expect(await prisma.product.count()).toBe(before);
      expect(
        await m.saveProduct(await adminId(), null, { ...data, categoryIds: ['nope'] }),
      ).toMatchObject({ ok: false });
    });

    it('records price history only when the price changes and can drop a translation', async () => {
      const { m, data } = await formFor('hist');
      const created = await m.saveProduct(await adminId(), null, data);
      if (!created.ok) throw new Error('setup failed');
      createdIds.push(created.id);
      await m.saveProduct(await adminId(), created.id, { ...data, brand: 'Other' });
      expect(await prisma.priceHistory.count({ where: { productId: created.id } })).toBe(1);
      await m.saveProduct(await adminId(), created.id, {
        ...data,
        priceBani: 9999,
        compareAtPriceBani: 14999,
        translations: { ...data.translations, hu: null },
      });
      const rows = await prisma.priceHistory.findMany({
        where: { productId: created.id },
        orderBy: { effectiveFrom: 'asc' },
      });
      expect(rows.map((r) => r.priceBani)).toEqual([12999, 9999]);
      expect(rows[1]?.compareAtPriceBani).toBe(14999);
      expect(await prisma.productTranslation.count({ where: { productId: created.id } })).toBe(1);
      expect(await m.saveProduct(await adminId(), 'missing', data)).toEqual({
        ok: false,
        code: 'not_found',
      });
    });

    it('lists with search, status and stock filters and paging', async () => {
      const { m, data } = await formFor('list');
      const created = await m.saveProduct(await adminId(), null, {
        ...data,
        status: 'DRAFT',
        brand: `Zzbrand${RUN}`,
      });
      if (!created.ok) throw new Error('setup failed');
      createdIds.push(created.id);
      const byBrand = await m.listProducts({ q: `zzbrand${RUN}` });
      expect(byBrand.items.map((i) => i.id)).toEqual([created.id]);
      expect(byBrand.items[0]?.name).toContain('Rucsac');
      expect((await m.listProducts({ q: `zzbrand${RUN}`, status: 'ACTIVE' })).total).toBe(0);
      expect((await m.listProducts({ q: `zzbrand${RUN}`, status: 'DRAFT' })).total).toBe(1);
      expect((await m.listProducts({ q: `zzbrand${RUN}`, stock: 'in' })).total).toBe(0);
      const paged = await m.listProducts({ pageSize: 5, page: 2, sort: 'sku' });
      expect(paged.items).toHaveLength(5);
      expect(paged.pageCount).toBeGreaterThan(2);
    });

    it('applies bulk status, price percent (with rounding and history) and category changes', async () => {
      const a = await formFor('bulk-a', { price: '100' });
      const b = await formFor('bulk-b', { price: '50', compareAtPrice: '60' });
      const ra = await a.m.saveProduct(await adminId(), null, a.data);
      const rb = await b.m.saveProduct(await adminId(), null, b.data);
      if (!ra.ok || !rb.ok) throw new Error('setup failed');
      createdIds.push(ra.id, rb.id);
      const admin = await adminId();
      const ids = [ra.id, rb.id];

      expect(
        await a.m.bulkUpdateProducts(admin, ids, { type: 'status', status: 'ARCHIVED' }),
      ).toEqual({
        ok: true,
        changed: 2,
      });
      expect(await prisma.product.count({ where: { id: { in: ids }, status: 'ARCHIVED' } })).toBe(
        2,
      );

      expect(
        await a.m.bulkUpdateProducts(admin, ids, {
          type: 'price_percent',
          percent: 10,
          rounding: '99',
        }),
      ).toEqual({ ok: true, changed: 2 });
      const [pa, pb] = await Promise.all(
        ids.map((id) => prisma.product.findUniqueOrThrow({ where: { id } })),
      );
      expect(pa?.priceBani).toBe(11099); // 110,00 -> next ,99 ending
      expect(pb?.priceBani).toBe(5599); // 55,00 -> 55,99
      expect(pb?.compareAtPriceBani).toBe(6000);
      expect(await prisma.priceHistory.count({ where: { productId: ra.id } })).toBe(2);

      // a compare-at price that is no longer above the new price is dropped
      await a.m.bulkUpdateProducts(admin, [rb.id], {
        type: 'price_percent',
        percent: 20,
        rounding: 'none',
      });
      expect((await prisma.product.findUniqueOrThrow({ where: { id: rb.id } })).priceBani).toBe(
        6719,
      );
      expect(
        (await prisma.product.findUniqueOrThrow({ where: { id: rb.id } })).compareAtPriceBani,
      ).toBeNull();

      const category = await prisma.category.findFirstOrThrow();
      expect(
        await a.m.bulkUpdateProducts(admin, ids, { type: 'add_category', categoryId: category.id }),
      ).toEqual({ ok: true, changed: 2 });
      expect(
        await a.m.bulkUpdateProducts(admin, ids, { type: 'add_category', categoryId: 'missing' }),
      ).toEqual({ ok: false, code: 'invalid' });
      expect(await a.m.bulkUpdateProducts(admin, [], { type: 'status', status: 'ACTIVE' })).toEqual(
        {
          ok: false,
          code: 'invalid',
        },
      );
      expect(
        await a.m.bulkUpdateProducts(admin, ids, {
          type: 'price_percent',
          percent: 0,
          rounding: '99',
        }),
      ).toEqual({ ok: false, code: 'invalid' });
    });

    it('stores, orders, describes and deletes product images, refusing non-images', async () => {
      const { m, data } = await formFor('img');
      const created = await m.saveProduct(await adminId(), null, data);
      if (!created.ok) throw new Error('setup failed');
      createdIds.push(created.id);
      const admin = await adminId();
      const { existsSync } = await import('node:fs');
      const { join } = await import('node:path');

      expect(
        await m.addProductImage(
          admin,
          created.id,
          new TextEncoder().encode('<svg onload=alert(1)>'),
          '',
        ),
      ).toEqual({ ok: false, code: 'not_image' });
      expect(await m.addProductImage(admin, 'missing', png, '')).toEqual({
        ok: false,
        code: 'not_found',
      });
      expect(await m.addProductImage(admin, created.id, png, 'Prima')).toEqual({ ok: true });
      expect(await m.addProductImage(admin, created.id, png, '')).toEqual({ ok: true });

      let images = await prisma.productImage.findMany({
        where: { productId: created.id },
        orderBy: { position: 'asc' },
        include: { translations: true },
      });
      expect(images.map((i) => i.position)).toEqual([0, 1]);
      expect(images[0]?.translations[0]?.alt).toBe('Prima');
      expect(images[0]?.url).toMatch(/^\/files\/products\/[0-9a-f]{24}\.png$/);
      expect(existsSync(join(uploadDir, images[0]!.url.replace('/files/', '')))).toBe(true);

      expect(await m.reorderProductImages(admin, created.id, [images[1]!.id, images[0]!.id])).toBe(
        true,
      );
      expect(await m.reorderProductImages(admin, created.id, [images[1]!.id])).toBe(false);
      expect(await m.setImageAlt(images[1]!.id, '  Noua alt  ')).toBe(true);

      images = await prisma.productImage.findMany({
        where: { productId: created.id },
        orderBy: { position: 'asc' },
        include: { translations: true },
      });
      expect(images[0]?.translations[0]?.alt).toBe('Noua alt'); // the second upload is now first
      const first = images[0]!;
      expect(await m.removeProductImage(admin, first.id)).toBe(true);
      expect(existsSync(join(uploadDir, first.url.replace('/files/', '')))).toBe(false);
      const left = await prisma.productImage.findMany({ where: { productId: created.id } });
      expect(left).toHaveLength(1);
      expect(left[0]?.position).toBe(0);
      expect(await prisma.productImageTranslation.count({ where: { imageId: first.id } })).toBe(0);
    });
  });
  describe('product CSV import/export', () => {
    const loadImport = async () => {
      process.env.DATABASE_URL = url;
      const [imp, csv, fields] = await Promise.all([
        import('../../src/server/admin/product-import'),
        import('../../src/domain/csv'),
        import('../../src/domain/product-import'),
      ]);
      return { ...imp, ...csv, ...fields };
    };
    const fixture = async () => {
      const { readFileSync } = await import('node:fs');
      return readFileSync(new URL('../fixtures/products-20.csv', import.meta.url), 'utf8');
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const countImp = () => prisma.product.count({ where: { sku: { startsWith: 'IMP' } } });

    afterAll(async () => {
      await prisma.product.deleteMany({ where: { sku: { startsWith: 'IMP' } } });
    });

    it('a dry run checks the 20-product file and writes nothing', async () => {
      const m = await loadImport();
      const text = await fixture();
      const preview = m.previewCsv(text);
      expect(preview.ok).toBe(true);
      if (!preview.ok) return;
      expect(preview.rowCount).toBe(20);
      expect(preview.mapping.every((x) => x !== null)).toBe(true);
      const report = await m.runImport(await adminId(), text, preview.mapping, true);
      expect(report).toMatchObject({ ok: true, dryRun: true, created: 20, updated: 0, failed: 0 });
      expect(await countImp()).toBe(0);
    });

    it('imports the 20-product file without errors; a partial file then updates only its columns', async () => {
      const m = await loadImport();
      const text = await fixture();
      const preview = m.previewCsv(text);
      if (!preview.ok) throw new Error('preview failed');
      const report = await m.runImport(await adminId(), text, preview.mapping, false);
      expect(report).toMatchObject({ ok: true, dryRun: false, created: 20, updated: 0, failed: 0 });
      expect(await countImp()).toBe(20);

      const p = await prisma.product.findUniqueOrThrow({
        where: { sku: 'IMP-005' },
        include: {
          translations: true,
          categories: { include: { category: true } },
          packaging: true,
        },
      });
      expect(p.priceBani).toBe(13599);
      expect(p.status).toBe('ACTIVE');
      expect(p.categories.map((c) => c.category.key).sort()).toEqual(['toiletry-bags', 'travel']);
      expect(p.categories.find((c) => c.isPrimary)?.category.key).toBe('toiletry-bags');
      expect(p.packaging.map((x) => `${x.material}:${x.grams}`).sort()).toEqual([
        'carton:120',
        'polyethylene:5',
      ]);
      expect(p.translations.map((t) => t.locale).sort()).toEqual(['en', 'hu', 'ro']);
      expect(p.translations.find((t) => t.locale === 'ro')?.name).toBe(
        'Geantă import 5, ediția „specială”',
      );
      const odd = await prisma.productTranslation.findFirstOrThrow({
        where: { product: { sku: 'IMP-001' }, locale: 'ro' },
      });
      expect(odd.descriptionLong).toBe(
        'Linia 1 pentru 1.\nLinia 2; cu punct și virgulă, și "ghilimele".',
      );
      expect((await prisma.product.findUniqueOrThrow({ where: { sku: 'IMP-004' } })).status).toBe(
        'DRAFT',
      );

      // a file with only sku + price changes just the price (and keeps the rest)
      const partial = 'sku,price\nIMP-005,"200,00"\nIMP-007,210\n';
      const pr = m.previewCsv(partial);
      if (!pr.ok) throw new Error('preview failed');
      const up = await m.runImport(await adminId(), partial, pr.mapping, false);
      expect(up).toMatchObject({ ok: true, created: 0, updated: 2, failed: 0 });
      const after = await prisma.product.findUniqueOrThrow({
        where: { sku: 'IMP-005' },
        include: { translations: true, packaging: true },
      });
      expect(after.priceBani).toBe(20000);
      expect(after.translations).toHaveLength(3);
      expect(after.packaging).toHaveLength(2);
      expect(await prisma.priceHistory.count({ where: { productId: after.id } })).toBe(2);
    });

    it('lists bad rows with their line and reason and still imports the good ones', async () => {
      const m = await loadImport();
      const text = [
        'sku,brand,price,name_ro,categories,status',
        'IMPX-1,Zellia,"99,90",Rucsac valid,backpacks,ACTIVE', // line 2 ok
        ',Zellia,10,Fără SKU,,', // 3 no sku
        'IMPX-1,Zellia,10,Duplicat,,', // 4 duplicate in file
        'IMPX-3,Zellia,abc,Preț greșit,,', // 5 bad price
        'IMPX-4,Zellia,10,,,', // 6 no ro name
        'IMPX-5,Zellia,10,Categorie,nu-exista,', // 7 unknown category
        'IMPX-6,Zellia,10,Rucsac valid,,', // 8 same slug as line 2 in this file
        'IMP-001,Zellia,10,Alt nume,,maybe', // 9 bad status on an existing product
        'IMPX-8,Zellia,"1 299,00",Cu spații în preț,,DRAFT', // 10 ok
      ].join('\n');
      const preview = m.previewCsv(text);
      if (!preview.ok) throw new Error('preview failed');
      const report = await m.runImport(await adminId(), text, preview.mapping, false);
      if (!report.ok) throw new Error(report.code);
      expect(report).toMatchObject({ created: 2, updated: 0, failed: 7 });
      const byLine = Object.fromEntries(report.rows.map((r) => [r.line, r]));
      expect(byLine[2]).toMatchObject({ action: 'create' });
      expect(byLine[3]?.errors).toEqual([{ field: 'sku', code: 'required' }]);
      expect(byLine[4]?.errors).toEqual([{ field: 'sku', code: 'duplicate_in_file' }]);
      expect(byLine[5]?.errors).toEqual([{ field: 'price', code: 'invalid' }]);
      expect(byLine[6]?.errors).toEqual([{ field: 'translations.ro.name', code: 'required' }]);
      expect(byLine[7]?.errors).toEqual([
        { field: 'categories', code: 'unknown_category', detail: 'nu-exista' },
      ]);
      expect(byLine[8]?.errors).toEqual([{ field: 'slug', code: 'slug_taken' }]);
      expect(byLine[9]?.errors).toEqual([{ field: 'status', code: 'invalid' }]);
      expect(byLine[10]).toMatchObject({ action: 'create' });
      expect(await prisma.product.count({ where: { sku: { startsWith: 'IMPX' } } })).toBe(2);
      expect((await prisma.product.findUniqueOrThrow({ where: { sku: 'IMPX-8' } })).priceBani).toBe(
        129900,
      );
    });

    it('refuses unusable files as a whole', async () => {
      const m = await loadImport();
      const admin = await adminId();
      expect(m.previewCsv('')).toEqual({ ok: false, code: 'empty' });
      expect(m.previewCsv('sku,price\n')).toEqual({ ok: false, code: 'empty' });
      expect(m.previewCsv('sku\n"open')).toEqual({ ok: false, code: 'bad_csv' });
      expect(await m.runImport(admin, 'price,name_ro\n10,x', ['price', 'name_ro'], true)).toEqual({
        ok: false,
        code: 'no_sku_column',
      });
      // a mapping may point a column at a field the user chose, and ignore a column with null
      const r = await m.runImport(
        admin,
        'Cikkszám,Ár,Megjegyzés\nIMPX-9,10,x',
        ['sku', 'price', null],
        true,
      );
      expect(r).toMatchObject({ ok: true, failed: 1 }); // no name_ro column, so the new product is invalid
    });

    it('exports with the import column names and the export imports back unchanged', async () => {
      const m = await loadImport();
      const admin = await adminId();
      const exported = await m.exportProductsCsv({ q: 'IMP-0' });
      const parsed = m.parseCsv(exported);
      expect(parsed.delimiter).toBe(';');
      expect(exported.startsWith('﻿')).toBe(true);
      const header = parsed.rows[0]!;
      expect(header).toEqual(m.IMPORT_FIELDS.map((f) => f.key));
      expect(parsed.rows.length - 1).toBe(20);
      const row = (sku: string) =>
        Object.fromEntries(header.map((h, i) => [h, parsed.rows.find((r) => r[0] === sku)![i]]));
      expect(row('IMP-005')).toMatchObject({
        price: '200,00',
        categories: expect.stringContaining('travel'),
      });

      const preview = m.previewCsv(exported);
      if (!preview.ok) throw new Error('preview failed');
      const report = await m.runImport(admin, exported, preview.mapping, true);
      expect(report).toMatchObject({ ok: true, created: 0, updated: 20, failed: 0 });

      const template = m.parseCsv(await m.exportProductsCsv(null, true));
      expect(template.rows).toHaveLength(2);
      expect(template.rows[0]).toEqual(header);
    });
  });
  describe('admin categories and attributes', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [cats, attrs, cf, af, prods, pf, catalog, listing] = await Promise.all([
        import('../../src/server/admin/categories'),
        import('../../src/server/admin/attributes'),
        import('../../src/domain/category-form'),
        import('../../src/domain/attribute-form'),
        import('../../src/server/admin/products'),
        import('../../src/domain/product-form'),
        import('../../src/server/catalog/categories'),
        import('../../src/server/catalog/listing'),
      ]);
      return { cats, attrs, cf, af, prods, pf, catalog, listing };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const catData = async (
      tag: string,
      patch: Record<string, unknown> = {},
      names?: Record<string, string>,
    ) => {
      const { cf } = await load();
      const f = cf.emptyCategoryForm();
      f.key = `t-${RUN}-${tag}`;
      f.translations.ro.name = `Cat ${RUN} ${tag}`;
      f.translations.hu.name = `Kat ${RUN} ${tag}`;
      Object.assign(f, patch);
      Object.assign(f.translations.ro, names ?? {});
      const { data, errors } = cf.validateCategoryForm(f);
      if (!data) throw new Error(JSON.stringify(errors));
      return data;
    };
    const created: { cats: string[]; attrs: string[]; products: string[] } = {
      cats: [],
      attrs: [],
      products: [],
    };

    afterAll(async () => {
      await prisma.product.deleteMany({ where: { id: { in: created.products } } });
      // children first
      for (const id of [...created.cats].reverse())
        await prisma.category.deleteMany({ where: { id } });
      await prisma.attribute.deleteMany({ where: { id: { in: created.attrs } } });
    });

    it('creates a tree, keeps slugs unique among siblings and keys unique overall', async () => {
      const { cats } = await load();
      const admin = await adminId();
      const root = await cats.saveCategory(admin, null, await catData('root'));
      if (!root.ok) throw new Error(root.code);
      created.cats.push(root.id);
      const child = await cats.saveCategory(
        admin,
        null,
        await catData('child', { parentId: root.id }),
      );
      if (!child.ok) throw new Error(child.code);
      created.cats.push(child.id);

      expect(await cats.saveCategory(admin, null, await catData('root'))).toEqual({
        ok: false,
        code: 'key_taken',
      });
      // same Romanian slug under the same parent: refused, but fine under another parent
      expect(
        await cats.saveCategory(
          admin,
          null,
          await catData('child2', { parentId: root.id }, { slug: `cat-${RUN}-child` }),
        ),
      ).toEqual({ ok: false, code: 'slug_taken', locale: 'ro' });
      const other = await cats.saveCategory(
        admin,
        null,
        await catData('child3', {}, { slug: `cat-${RUN}-child` }),
      );
      expect(other.ok).toBe(true);
      if (other.ok) created.cats.push(other.id);

      const edit = await cats.getCategoryForEdit(child.id);
      expect(edit?.form.parentId).toBe(root.id);
      expect(edit?.form.translations.hu.name).toBe(`Kat ${RUN} child`);
      expect(edit?.form.translations.en.name).toBe('');
      expect(edit?.childCount).toBe(0);

      // dropping the Hungarian name removes that translation
      const data = await catData('child', { parentId: root.id });
      await cats.saveCategory(admin, child.id, {
        ...data,
        translations: { ...data.translations, hu: null },
      });
      expect(await prisma.categoryTranslation.count({ where: { categoryId: child.id } })).toBe(1);
    });

    it('moves categories: order among siblings, new parent, no cycles, depth limit, slug clash at the target', async () => {
      const { cats } = await load();
      const admin = await adminId();
      const make = async (tag: string, parentId = '') => {
        const r = await cats.saveCategory(admin, null, await catData(`mv-${tag}`, { parentId }));
        if (!r.ok) throw new Error(r.code);
        created.cats.push(r.id);
        return r.id;
      };
      const a = await make('a');
      const b = await make('b');
      const c = await make('c');
      const order = async (parentId: string | null) =>
        (
          await prisma.category.findMany({
            where: { parentId, id: { in: [a, b, c] } },
            orderBy: { position: 'asc' },
          })
        ).map((x) => x.id);

      expect(await order(null)).toEqual([a, b, c]);
      expect(await cats.moveCategory(admin, c, null, 0)).toEqual({ ok: true });
      expect(await order(null)).toEqual([c, a, b]);

      expect(await cats.moveCategory(admin, b, a, 0)).toEqual({ ok: true });
      expect(await order(a)).toEqual([b]);
      expect(await order(null)).toEqual([c, a]);
      expect(await cats.moveCategory(admin, c, b, 0)).toEqual({ ok: true }); // a > b > c, three levels

      expect(await cats.moveCategory(admin, a, c, 0)).toEqual({ ok: false, code: 'cycle' });
      const d = await make('d');
      expect(await cats.moveCategory(admin, d, c, 0)).toEqual({ ok: false, code: 'too_deep' });
      expect(await cats.moveCategory(admin, 'missing', null, 0)).toEqual({
        ok: false,
        code: 'not_found',
      });

      // a sibling with the same slug at the target is refused
      const x = await cats.saveCategory(
        admin,
        null,
        await catData('mv-x', { parentId: a }, { slug: `same-${RUN}` }),
      );
      const y = await cats.saveCategory(
        admin,
        null,
        await catData('mv-y', {}, { slug: `same-${RUN}` }),
      );
      if (!x.ok || !y.ok) throw new Error('setup failed');
      created.cats.push(x.id, y.id);
      expect(await cats.moveCategory(admin, y.id, a, 0)).toEqual({
        ok: false,
        code: 'slug_taken',
        locale: 'ro',
      });
    });

    it('only deletes empty categories and removes uploaded images', async () => {
      const { cats } = await load();
      const admin = await adminId();
      const parent = await cats.saveCategory(admin, null, await catData('del-p'));
      if (!parent.ok) throw new Error(parent.code);
      const kid = await cats.saveCategory(
        admin,
        null,
        await catData('del-k', { parentId: parent.id }),
      );
      if (!kid.ok) throw new Error(kid.code);
      expect(await cats.deleteCategory(admin, parent.id)).toEqual({
        ok: false,
        code: 'has_children',
      });
      const withProduct = await prisma.productCategory.create({
        data: { categoryId: kid.id, productId: (await prisma.product.findFirstOrThrow()).id },
      });
      expect(await cats.deleteCategory(admin, kid.id)).toEqual({ ok: false, code: 'has_products' });
      await prisma.productCategory.delete({
        where: { productId_categoryId: { productId: withProduct.productId, categoryId: kid.id } },
      });
      expect(await cats.deleteCategory(admin, kid.id)).toEqual({ ok: true });
      expect(await cats.deleteCategory(admin, parent.id)).toEqual({ ok: true });
      expect(await cats.deleteCategory(admin, parent.id)).toEqual({ ok: false, code: 'not_found' });
    });

    it('attributes: options keep their ids across edits, keys can swap, used attributes keep their type', async () => {
      const { attrs, af } = await load();
      const admin = await adminId();
      const form = af.emptyAttributeForm();
      form.key = `t-${RUN}-finish`;
      form.type = 'SELECT';
      form.names.ro = 'Finisaj';
      form.names.hu = 'Felület';
      form.options = [
        { id: '', key: 'matte', colorHex: '', names: { ro: 'Mat', hu: 'Matt', en: '' } },
        { id: '', key: 'glossy', colorHex: '', names: { ro: 'Lucios', hu: '', en: 'Glossy' } },
      ];
      const first = af.validateAttributeForm(form).data!;
      const saved = await attrs.saveAttribute(admin, null, first);
      if (!saved.ok) throw new Error(saved.code);
      created.attrs.push(saved.id);
      expect(await attrs.saveAttribute(admin, null, first)).toEqual({
        ok: false,
        code: 'key_taken',
      });

      const edit = (await attrs.getAttributeForEdit(saved.id))!;
      expect(edit.form.options.map((o) => o.key)).toEqual(['matte', 'glossy']);
      const [m, g] = edit.form.options as [
        (typeof edit.form.options)[number],
        (typeof edit.form.options)[number],
      ];
      // swap the two keys, rename one option, add one, drop none
      const next = structuredClone(edit.form);
      next.options = [
        { ...g, key: 'matte' },
        { ...m, key: 'glossy' },
        { id: '', key: 'satin', colorHex: '', names: { ro: 'Satin', hu: '', en: '' } },
      ];
      const upd = await attrs.saveAttribute(admin, saved.id, af.validateAttributeForm(next).data!);
      expect(upd.ok).toBe(true);
      const after = (await attrs.getAttributeForEdit(saved.id))!;
      expect(
        after.form.options.map(
          (o) => `${o.id === g.id ? 'G' : o.id === m.id ? 'M' : 'new'}:${o.key}`,
        ),
      ).toEqual(['G:matte', 'M:glossy', 'new:satin']);

      // an option that is dropped disappears; product values pointing at it are cleared, not the product
      const type = await attrs.saveAttribute(admin, saved.id, {
        ...af.validateAttributeForm({ ...after.form, type: 'TEXT' }).data!,
      });
      expect(type.ok).toBe(true); // unused attribute: the type may change
      await attrs.saveAttribute(
        admin,
        saved.id,
        af.validateAttributeForm({ ...after.form, type: 'SELECT' }).data!,
      );
    });

    it('a category attribute set drives the storefront filters, and used attributes are protected', async () => {
      const { attrs, af, cats, prods, pf, catalog, listing } = await load();
      const admin = await adminId();
      const form = af.emptyAttributeForm();
      form.key = `t-${RUN}-pattern`;
      form.type = 'SELECT';
      form.filterable = true;
      form.names.ro = 'Model';
      form.options = [
        { id: '', key: 'plain', colorHex: '', names: { ro: 'Uni', hu: '', en: '' } },
        { id: '', key: 'striped', colorHex: '', names: { ro: 'Vărgat', hu: '', en: '' } },
      ];
      const attr = await attrs.saveAttribute(admin, null, af.validateAttributeForm(form).data!);
      if (!attr.ok) throw new Error(attr.code);
      created.attrs.push(attr.id);
      const options = (await attrs.getAttributeForEdit(attr.id))!.form.options;

      const cat = await cats.saveCategory(
        admin,
        null,
        await catData('filter', { attributeIds: [attr.id] }),
      );
      if (!cat.ok) throw new Error(cat.code);
      created.cats.push(cat.id);

      const pform = prods.emptyProductForm();
      Object.assign(pform, {
        sku: `T-${RUN}-FILTER`,
        brand: 'T',
        price: '50',
        status: 'ACTIVE',
        categoryIds: [cat.id],
      });
      pform.translations.ro.name = `Produs filtru ${RUN}`;
      pform.attributes[attr.id] = { optionIds: [options[1]!.id], text: '', number: '' };
      const saved = await prods.saveProduct(admin, null, pf.validateProductForm(pform).data!);
      if (!saved.ok) throw new Error(saved.code);
      created.products.push(saved.id);

      const tree = await catalog.getCategoryTree('ro');
      const trail = catalog.findTrailByKey(tree, `t-${RUN}-filter`)!;
      const facets = await listing.getFacets(trail.at(-1)!, trail, 'ro');
      const facet = facets.attributes.find((a) => a.key === `t-${RUN}-pattern`);
      expect(facet?.name).toBe('Model');
      expect(facet?.options.map((o) => o.key)).toContain('striped');

      // without the attribute in the set, no such filter
      const data = await catData('filter');
      await cats.saveCategory(admin, cat.id, data);
      const tree2 = await catalog.getCategoryTree('ro');
      const trail2 = catalog.findTrailByKey(tree2, `t-${RUN}-filter`)!;
      const facets2 = await listing.getFacets(trail2.at(-1)!, trail2, 'ro');
      expect(facets2.attributes.find((a) => a.key === `t-${RUN}-pattern`)).toBeUndefined();

      // in use: cannot be deleted nor change type
      expect(await attrs.deleteAttribute(admin, attr.id)).toEqual({ ok: false, code: 'in_use' });
      const edit = (await attrs.getAttributeForEdit(attr.id))!;
      const retyped = await attrs.saveAttribute(
        admin,
        attr.id,
        af.validateAttributeForm({ ...edit.form, type: 'TEXT' }).data!,
      );
      expect(retyped).toEqual({ ok: false, code: 'type_locked' });
      // seeded product-column attributes are protected
      const dims = await prisma.attribute.findFirstOrThrow({
        where: { productField: { not: null } },
      });
      expect(await attrs.deleteAttribute(admin, dims.id)).toEqual({ ok: false, code: 'protected' });
      // ordering
      const list = await attrs.listAttributes();
      const idx = list.findIndex((a) => a.id === attr.id);
      expect(await attrs.moveAttribute(admin, attr.id, -1)).toBe(idx > 0);
      expect((await attrs.listAttributes()).findIndex((a) => a.id === attr.id)).toBe(
        Math.max(0, idx - 1),
      );
    });
  });
  describe('admin orders', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [orders, search, cart, place, mail] = await Promise.all([
        import('../../src/server/admin/orders'),
        import('../../src/server/admin/search'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/email/send-order-email'),
      ]);
      return { ...orders, ...search, ...cart, ...place, ...mail };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const createdOrders: string[] = [];
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: createdOrders } } });
    });

    async function place(tag: string, paymentMethod: 'COD' | 'CARD' = 'COD') {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(
        token,
        'ro',
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
        1,
      );
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        vatNote: '',
        data: {
          firstName: 'Ioana',
          lastName: `Test${RUN}${tag}`,
          phone: '+40723000111',
          email: `ord-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Test 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod,
          termsAccepted: true,
          newsletter: false,
        },
        cardEnabled: true,
      });
      if (!r.ok) throw new Error(r.code);
      const o = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      createdOrders.push(o.id);
      return { m, id: o.id, number: o.number, publicId: r.publicId };
    }
    /** Operator-made timeline entries only (placement and payment webhooks are system events). */
    const timeline = async (id: string) =>
      (
        await prisma.orderEvent.findMany({
          where: { orderId: id, actorType: 'admin' },
          orderBy: { createdAt: 'asc' },
        })
      ).map((e) => `${e.type}:${e.message}`);
    const track = { trackingNumber: 'AWB-1', carrier: 'FAN Courier', trackingUrl: '' };

    it('walks a cash-on-delivery order through the flow, with timeline, audit and e-mails', async () => {
      const { m, id } = await place('flow');
      const admin = await adminId();
      expect(await m.changeOrderStatus(admin, id, 'FORWARDED')).toEqual({ ok: true });
      expect(await m.changeOrderStatus(admin, id, 'SUPPLIER_CONFIRMED')).toEqual({ ok: true });
      // shipping needs a tracking number
      expect(await m.changeOrderStatus(admin, id, 'SHIPPED')).toEqual({
        ok: false,
        code: 'tracking_required',
      });
      const bad = await m.changeOrderStatus(admin, id, 'SHIPPED', {
        ...track,
        trackingNumber: ' ',
      });
      expect(bad).toMatchObject({ ok: false, code: 'tracking_invalid' });
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe(
        'SUPPLIER_CONFIRMED',
      );
      expect(await m.changeOrderStatus(admin, id, 'SHIPPED', track)).toEqual({
        ok: true,
        email: 'sent',
      });
      let o = await prisma.order.findUniqueOrThrow({ where: { id } });
      expect(o).toMatchObject({
        status: 'SHIPPED',
        trackingNumber: 'AWB-1',
        carrier: 'FAN Courier',
      });
      expect(o.shippedAt).not.toBeNull();
      const mail = await prisma.orderEvent.findFirstOrThrow({
        where: { orderId: id, type: 'EMAIL' },
      });
      expect(mail.data).toMatchObject({ kind: 'order_shipped', status: 'sent' });

      expect(await m.changeOrderStatus(admin, id, 'DELIVERED')).toMatchObject({ ok: true });
      o = await prisma.order.findUniqueOrThrow({ where: { id } });
      expect(o.deliveredAt).not.toBeNull();
      expect(await m.changeOrderStatus(admin, id, 'CLOSED')).toEqual({ ok: true });
      const kinds = await timeline(id);
      expect(kinds.filter((k) => k.startsWith('STATUS_CHANGE'))).toEqual([
        'STATUS_CHANGE:CONFIRMED → FORWARDED',
        'STATUS_CHANGE:FORWARDED → SUPPLIER_CONFIRMED',
        'STATUS_CHANGE:SUPPLIER_CONFIRMED → SHIPPED',
        'STATUS_CHANGE:SHIPPED → DELIVERED',
        'STATUS_CHANGE:DELIVERED → CLOSED',
      ]);
      const audit = await prisma.auditLog.findMany({
        where: { entityId: id, action: 'order.status' },
      });
      expect(audit).toHaveLength(5);
    });

    it('refuses forbidden transitions without writing anything', async () => {
      const { m, id } = await place('forbidden');
      const admin = await adminId();
      for (const to of ['DELIVERED', 'CLOSED', 'REFUNDED', 'CONFIRMED', 'NEW'] as const) {
        expect(await m.changeOrderStatus(admin, id, to)).toEqual({
          ok: false,
          code: 'not_allowed',
        });
      }
      expect(await m.changeOrderStatus(admin, 'does-not-exist', 'CANCELLED')).toEqual({
        ok: false,
        code: 'not_found',
      });
      expect(await timeline(id)).toEqual([]);
      // after cancelling, nothing moves any more
      expect(await m.changeOrderStatus(admin, id, 'CANCELLED')).toEqual({
        ok: true,
        email: 'sent',
      });
      expect(await m.changeOrderStatus(admin, id, 'CONFIRMED')).toEqual({
        ok: false,
        code: 'not_allowed',
      });
      const o = await prisma.order.findUniqueOrThrow({ where: { id } });
      expect(o).toMatchObject({ status: 'CANCELLED' });
      expect(o.cancelledAt).not.toBeNull();
      const cancelMail = await prisma.orderEvent.findFirstOrThrow({
        where: { orderId: id, type: 'EMAIL' },
      });
      expect(cancelMail.data).toMatchObject({ kind: 'order_cancelled' });
    });

    it('two operators cannot both move the same order (the second one sees a conflict)', async () => {
      const { m, id } = await place('race');
      const admin = await adminId();
      const results = await Promise.all([
        m.changeOrderStatus(admin, id, 'FORWARDED'),
        m.changeOrderStatus(admin, id, 'CANCELLED'),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const failed = results.find((r) => !r.ok);
      // either the transition no longer exists or the status moved under it
      expect(['conflict', 'not_allowed']).toContain((failed as { code: string }).code);
      const events = (await timeline(id)).filter((e) => e.startsWith('STATUS_CHANGE'));
      expect(events).toHaveLength(1); // exactly one admin move
    });

    it('corrects the tracking number of a shipped order and mails the customer again', async () => {
      const { m, id } = await place('tracking');
      const admin = await adminId();
      expect(await m.updateTracking(admin, id, track)).toEqual({ ok: false, code: 'not_shipped' });
      await m.changeOrderStatus(admin, id, 'SHIPPED', track);
      const r = await m.updateTracking(admin, id, {
        trackingNumber: 'AWB-2',
        carrier: '',
        trackingUrl: 'https://t.example/AWB-2',
      });
      expect(r).toEqual({ ok: true, email: 'sent' });
      expect(await prisma.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
        trackingNumber: 'AWB-2',
        carrier: null,
        trackingUrl: 'https://t.example/AWB-2',
      });
      expect(await prisma.orderEvent.count({ where: { orderId: id, type: 'EMAIL' } })).toBe(2);
      expect(
        await m.updateTracking(admin, id, {
          ...track,
          trackingUrl: 'javascript:alert(1)',
        }),
      ).toMatchObject({ ok: false, code: 'tracking_invalid' });
    });

    it('keeps an internal note and limits its length', async () => {
      const { m, id } = await place('note');
      const admin = await adminId();
      expect(await m.saveInternalNote(admin, id, '  Sună înainte de livrare  ')).toEqual({
        ok: true,
      });
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).internalNote).toBe(
        'Sună înainte de livrare',
      );
      expect(await m.saveInternalNote(admin, id, 'x'.repeat(m.MAX_NOTE + 1))).toEqual({
        ok: false,
        code: 'note_too_long',
      });
      expect(await m.saveInternalNote(admin, id, '   ')).toEqual({ ok: true });
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).internalNote).toBeNull();
    });

    it('does not let a card order that is still unpaid be confirmed or shipped', async () => {
      const { m, id } = await place('cardunpaid', 'CARD');
      const admin = await adminId();
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe(
        'AWAITING_PAYMENT',
      );
      expect(await m.changeOrderStatus(admin, id, 'CONFIRMED')).toEqual({
        ok: false,
        code: 'payment_required',
      });
      expect(await m.changeOrderStatus(admin, id, 'SHIPPED', track)).toEqual({
        ok: false,
        code: 'not_allowed',
      });
      // nothing to refund: the money never arrived
      expect(await m.refundOrder(admin, id, 100)).toEqual({
        ok: false,
        code: 'refund_invalid',
        reason: 'not_refundable',
      });
    });

    it('refunds a paid card order partly, then fully, through the payment adapter', async () => {
      const { m, id } = await place('refund', 'CARD');
      const admin = await adminId();
      const o0 = await prisma.order.update({
        where: { id },
        data: {
          status: 'CONFIRMED',
          paymentStatus: 'PAID',
          paidAt: new Date(),
          stripePaymentIntentId: `pi_mock_${id}`,
        },
      });
      expect(await m.refundOrder(admin, id, 0)).toMatchObject({
        ok: false,
        code: 'refund_invalid',
      });
      expect(await m.refundOrder(admin, id, o0.totalBani + 1)).toEqual({
        ok: false,
        code: 'refund_invalid',
        reason: 'exceeds',
      });
      expect(await m.refundOrder(admin, id, 1000)).toEqual({ ok: true });
      let o = await prisma.order.findUniqueOrThrow({ where: { id } });
      expect(o).toMatchObject({ refundedBani: 1000, paymentStatus: 'PARTIALLY_REFUNDED' });
      expect(o.status).toBe('CONFIRMED');
      expect(await m.refundOrder(admin, id, o0.totalBani - 1000)).toEqual({ ok: true });
      o = await prisma.order.findUniqueOrThrow({ where: { id } });
      expect(o).toMatchObject({ refundedBani: o0.totalBani, paymentStatus: 'REFUNDED' });
      expect(await m.refundOrder(admin, id, 1)).toMatchObject({
        ok: false,
        code: 'refund_invalid',
      });
      const refunds = await prisma.orderEvent.findMany({
        where: { orderId: id, type: 'PAYMENT' },
        orderBy: { createdAt: 'asc' },
      });
      expect(refunds.map((e) => e.message)).toEqual(['partially_refunded', 'refunded']);
      expect(refunds[0]?.data).toMatchObject({
        amountBani: 1000,
        refundId: expect.stringContaining('re_mock_'),
      });
    });

    it('a return in progress becomes REFUNDED once the full amount went back', async () => {
      const { m, id } = await place('return', 'CARD');
      const admin = await adminId();
      await prisma.order.update({
        where: { id },
        data: {
          status: 'RETURN_IN_PROGRESS',
          paymentStatus: 'PAID',
          stripePaymentIntentId: `pi_mock_${id}`,
        },
      });
      // cannot be flagged REFUNDED by hand while the card money has not been returned
      expect(await m.changeOrderStatus(admin, id, 'REFUNDED')).toEqual({
        ok: false,
        code: 'refund_required',
      });
      const total = (await prisma.order.findUniqueOrThrow({ where: { id } })).totalBani;
      expect(await m.refundOrder(admin, id, total)).toEqual({ ok: true });
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('REFUNDED');
    });

    it('lists, filters and searches orders, and exports them as CSV', async () => {
      const m = await load();
      const a = await place('list-a');
      const b = await place('list-b', 'CARD');
      const admin = await adminId();
      await m.changeOrderStatus(admin, a.id, 'CANCELLED');
      const { parseOrderListParams } = await import('../../src/domain/order-list');
      const f = (sp: Record<string, string>) => parseOrderListParams({ q: `${RUN}list`, ...sp });

      const all = await m.listOrders(f({}));
      expect(all.items.map((o) => o.number).sort()).toEqual([a.number, b.number].sort());
      expect(all.items[0]?.number).toBe(b.number); // newest first
      expect((await m.listOrders(f({ status: 'CANCELLED' }))).items.map((o) => o.number)).toEqual([
        a.number,
      ]);
      expect((await m.listOrders(f({ method: 'CARD' }))).items.map((o) => o.number)).toEqual([
        b.number,
      ]);
      expect((await m.listOrders(f({ status: 'open' }))).items.map((o) => o.number)).toEqual([
        b.number,
      ]);
      expect(
        (await m.listOrders(parseOrderListParams({ q: String(a.number) }))).items,
      ).toHaveLength(1);
      expect((await m.listOrders(parseOrderListParams({ q: `#${a.number}` }))).items).toHaveLength(
        1,
      );
      expect((await m.listOrders(f({ from: '2000-01-01', to: '2000-01-02' }))).total).toBe(0);
      expect((await m.listOrders(f({ sort: 'total_asc' }))).items).toHaveLength(2);
      const counts = await m.orderStatusCounts();
      expect(counts.CANCELLED).toBeGreaterThanOrEqual(1);

      const csv = await m.exportOrdersCsv(f({}));
      const lines = csv.replace(/^﻿/, '').trim().split(/\r?\n/);
      expect(lines[0]).toContain('number;placed_at;status');
      expect(lines).toHaveLength(3);
      expect(csv).toContain(`ord-${RUN}-list-a@example.ro`);
    });

    it('global search finds orders, products and customers, limited by the role', async () => {
      const m = await load();
      const o = await place('srch');
      const customer = await prisma.customer.create({
        data: { email: `srch-${RUN}@example.ro`, firstName: 'Zita', lastName: `Search${RUN}` },
      });
      try {
        const owner = await m.searchAdmin('OWNER', `srch`);
        expect(owner.orders.map((x) => x.number)).toContain(o.number);
        expect(owner.customers.map((x) => x.email)).toContain(`srch-${RUN}@example.ro`);
        expect((await m.searchAdmin('OWNER', String(o.number))).orders[0]?.number).toBe(o.number);
        const sku = await m.searchAdmin('OPERATOR', 'COSM1-NEG');
        expect(sku.products.some((p) => p.sku === 'COSM1-NEG')).toBe(true);
        // too short → nothing; an apostrophe or a LIKE wildcard is plain text
        expect(await m.searchAdmin('OWNER', 'a')).toMatchObject({
          orders: [],
          products: [],
          customers: [],
        });
        expect((await m.searchAdmin('OWNER', '\'; DROP TABLE "Order"; --')).orders).toEqual([]);
        expect(await prisma.order.count()).toBeGreaterThan(0);
      } finally {
        await prisma.customer.delete({ where: { id: customer.id } });
      }
    });
  });
  describe('admin settings', () => {
    const RUN = Date.now().toString(36);
    // secrets are encrypted with the app key; tests use a throw-away one
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [settings, form, store, fx, pricing, payments, mail, cart, place, options] =
        await Promise.all([
          import('../../src/server/admin/settings'),
          import('../../src/domain/settings-form'),
          import('../../src/server/store-settings'),
          import('../../src/server/fx'),
          import('../../src/server/admin/pricing-settings'),
          import('../../src/server/payments'),
          import('../../src/server/email/transport'),
          import('../../src/server/cart/cart'),
          import('../../src/server/checkout/place-order'),
          import('../../src/server/checkout/options'),
        ]);
      return { ...settings, form, store, fx, pricing, payments, mail, cart, place, options };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const rowsOf = (keys: string[]) => prisma.setting.findMany({ where: { key: { in: keys } } });
    const createdOrders: string[] = [];
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: createdOrders } } });
    });

    /** Puts settings rows back exactly as they were, whatever the test changed. */
    async function snapshot(prefixes: string[]) {
      const rows = await prisma.setting.findMany({
        where: { OR: prefixes.map((p) => ({ key: { startsWith: p } })) },
      });
      return async () => {
        await prisma.setting.deleteMany({
          where: { OR: prefixes.map((p) => ({ key: { startsWith: p } })) },
        });
        for (const r of rows)
          await prisma.setting.create({
            data: { key: r.key, value: r.value as never, encrypted: r.encrypted },
          });
      };
    }

    async function placeOrder(
      m: Awaited<ReturnType<typeof load>>,
      tag: string,
      now = new Date('2026-12-14T08:00:00Z'),
    ) {
      const token = m.cart.newCartToken();
      await m.cart.addToCart(
        token,
        'ro',
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
        1,
      );
      const r = await m.place.placeOrder({
        token,
        locale: 'ro',
        vatNote: '',
        now,
        data: {
          firstName: 'Set',
          lastName: `Tings${RUN}${tag}`,
          phone: '+40723000222',
          email: `set-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Test 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
      });
      if (!r.ok) throw new Error(r.code);
      const o = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      createdOrders.push(o.id);
      return o;
    }

    it('stores the store and seller data, reads them back with fallbacks, and audits the change', async () => {
      const m = await load();
      const restore = await snapshot(['store.', 'seller.']);
      try {
        const admin = await adminId();
        const { data } = m.form.validateStoreForm({
          brandName: `Zelia ${RUN}`,
          siteUrl: 'https://shop.example.ro/',
          contactEmail: 'Info@Example.ro',
          contactPhone: '+40 721 000 111',
          sellerName: 'Nagy Zsolt EV',
          sellerAddress: 'H-1011 Budapest, Fő utca 1.',
          sellerTaxId: 'HU12345678',
          sellerVatId: '',
          sellerExId: 'EX1234',
          sellerEprNumber: '',
        });
        await m.saveStore(admin, data!);
        const info = await m.store.getStoreInfo();
        expect(info).toMatchObject({
          brandName: `Zelia ${RUN}`,
          siteUrl: 'https://shop.example.ro',
          contactEmail: 'info@example.ro',
          seller: { name: 'Nagy Zsolt EV', exId: 'EX1234', vatId: '' },
        });
        // an empty optional field removes the row instead of storing ""
        expect(await rowsOf(['seller.vatId', 'seller.eprNumber'])).toEqual([]);
        const audit = await prisma.auditLog.findFirstOrThrow({
          where: { action: 'settings.store', adminUserId: admin },
          orderBy: { createdAt: 'desc' },
        });
        expect(JSON.stringify(audit.after)).toContain(`Zelia ${RUN}`);
        const view = await m.getSettingsView();
        expect(view.store.sellerName).toBe('Nagy Zsolt EV');
      } finally {
        await restore();
      }
    });

    it('a VAT mode change only affects new orders: placed orders keep their snapshot', async () => {
      const m = await load();
      const restore = await snapshot(['vat.']);
      try {
        const admin = await adminId();
        const before = await placeOrder(m, 'vat-a');
        expect(before).toMatchObject({ vatMode: 'HU_SUBJECT_EXEMPT', vatIncludedBani: 0 });

        const { data } = m.form.validateVatForm({
          mode: 'OSS_RO_21',
          ratePercent: '21',
          noteRo: 'Prețul include TVA 21%.',
          noteHu: '',
          noteEn: '',
        });
        await m.saveVat(admin, data!);
        const after = await placeOrder(m, 'vat-b');
        expect(after).toMatchObject({ vatMode: 'OSS_RO_21', vatRateBps: 2100 });
        expect(after.vatIncludedBani).toBeGreaterThan(0);

        const reread = await prisma.order.findUniqueOrThrow({ where: { id: before.id } });
        expect(reread).toMatchObject({
          vatMode: 'HU_SUBJECT_EXEMPT',
          vatIncludedBani: 0,
          vatRateBps: before.vatRateBps,
          vatNote: before.vatNote,
          totalBani: before.totalBani,
        });
      } finally {
        await restore();
      }
    });

    it('encrypts the secrets: never in clear text in the database or in the form view; Stripe and SMTP follow them', async () => {
      const m = await load();
      const restore = await snapshot(['stripe.', 'mail.']);
      try {
        const admin = await adminId();
        const secretKey = 'sk_test_' + 'A1b2C3d4'.repeat(4);
        await m.saveStripe(admin, { secretKey, webhookSecret: 'whsec_' + 'z9Y8x7W6'.repeat(4) });
        const [row] = await rowsOf(['stripe.secretKey']);
        expect(row?.encrypted).toBe(true);
        expect(JSON.stringify(row?.value)).not.toContain('A1b2C3d4');
        expect(await m.store.getSecret('stripe.secretKey')).toBe(secretKey);
        const view = await m.getSettingsView();
        expect(view.stripe).toEqual({ secretKeySet: true, webhookSecretSet: true });
        expect(JSON.stringify(view)).not.toContain('A1b2C3d4');
        // the audit log shows that a secret changed, not what it is
        const audit = await prisma.auditLog.findFirstOrThrow({
          where: { action: 'settings.stripe' },
          orderBy: { createdAt: 'desc' },
        });
        expect(JSON.stringify(audit)).not.toContain('A1b2C3d4');
        // the payment adapter is now the real Stripe one
        expect((await m.payments.getPaymentProvider())?.kind).toBe('stripe');
        // an empty field keeps the key; clearing removes it, and the mock (non-production) returns
        await m.saveStripe(admin, { secretKey: null, webhookSecret: null });
        expect(await m.store.getSecret('stripe.secretKey')).toBe(secretKey);
        expect(await m.clearSecret(admin, 'stripe.secretKey')).toBe(true);
        expect(await m.clearSecret(admin, 'store.brandName')).toBe(false);
        expect((await m.payments.getPaymentProvider())?.kind).toBe('mock');

        // SMTP: with a host the transport is SMTP, with the sender and the silent copy from the settings
        const { data } = m.form.validateEmailForm({
          host: 'smtp.example.ro',
          port: '587',
          user: 'mailer',
          password: 'smtp-pass-123',
          from: 'Zelia <shop@example.ro>',
          bcc: 'owner@example.ro',
        });
        await m.saveEmail(admin, data!);
        const setup = await m.mail.resolveMail('Zelia');
        expect(setup.transport?.kind).toBe('smtp');
        expect(setup).toMatchObject({ from: 'Zelia <shop@example.ro>', bcc: 'owner@example.ro' });
        expect((await rowsOf(['mail.password']))[0]?.encrypted).toBe(true);
        expect(JSON.stringify(await rowsOf(['mail.password']))).not.toContain('smtp-pass-123');
        expect((await m.getSettingsView()).email).toMatchObject({
          host: 'smtp.example.ro',
          passwordSet: true,
        });
      } finally {
        await restore();
      }
      expect((await (await load()).mail.resolveMail('Zelia')).transport?.kind).toBe('mock');
    });

    it('shipping and payment methods: edits reach the checkout; the last enabled method cannot be switched off', async () => {
      const m = await load();
      const ship = await prisma.shippingMethod.findFirstOrThrow({
        where: { code: 'courier' },
        include: { translations: true },
      });
      const original = (await m.getSettingsView()).shipping.find((x) => x.id === ship.id)!.input;
      try {
        const admin = await adminId();
        const input = {
          ...original,
          price: '24,50',
          freeOver: '250',
          cutoffTime: '14:30',
          nameHu: '',
          enabled: true,
        };
        const { data } = m.form.validateShippingMethodForm(input);
        expect(await m.saveShippingMethod(admin, ship.id, data!)).toEqual({ ok: true });
        const checkout = await m.options.getCheckoutOptions('hu');
        const opt = checkout.shippingOptions.find((o) => o.code === 'courier')!;
        expect(opt).toMatchObject({ priceBani: 2450, freeOverBani: 25000 });
        // no Hungarian name any more → the Romanian one is shown
        expect(opt.name).toBe(original.nameRo);
        expect(
          (await prisma.shippingMethod.findUniqueOrThrow({ where: { id: ship.id } })).cutoffTime,
        ).toBe('14:30');
        expect(await m.store.getFreeShippingThresholdBani()).toBe(25000);

        const off = m.form.validateShippingMethodForm({ ...input, enabled: false }).data!;
        expect(await m.saveShippingMethod(admin, ship.id, off)).toEqual({
          ok: false,
          code: 'last_enabled',
        });
        expect(await m.saveShippingMethod(admin, 'nope', data!)).toEqual({
          ok: false,
          code: 'not_found',
        });

        // payment options: the card can be switched off while cash on delivery stays; both off is refused
        const view = await m.getSettingsView();
        const card = view.payments.find((p) => p.method === 'CARD')!;
        const cod = view.payments.find((p) => p.method === 'COD')!;
        const toggle = (p: typeof card, enabled: boolean) =>
          m.form.validatePaymentOptionForm({ ...p.input, enabled }).data!;
        expect(await m.savePaymentOption(admin, card.id, toggle(card, false))).toEqual({
          ok: true,
        });
        expect(
          (await m.options.getCheckoutOptions('ro')).paymentOptions.map((p) => p.method),
        ).toEqual(['COD']);
        expect(await m.savePaymentOption(admin, cod.id, toggle(cod, false))).toEqual({
          ok: false,
          code: 'last_enabled',
        });
        expect(await m.savePaymentOption(admin, card.id, toggle(card, true))).toEqual({ ok: true });
      } finally {
        await prisma.shippingMethod.update({
          where: { id: ship.id },
          data: {
            priceBani: ship.priceBani,
            freeOverBani: ship.freeOverBani,
            cutoffTime: ship.cutoffTime,
            enabled: true,
          },
        });
        for (const t of ship.translations)
          await prisma.shippingMethodTranslation.upsert({
            where: { methodId_locale: { methodId: ship.id, locale: t.locale } },
            create: t,
            update: { name: t.name, description: t.description },
          });
        await prisma.paymentOption.updateMany({ data: { enabled: true } });
      }
    });

    it('holidays move the delivery date; the limited-stock threshold is a setting', async () => {
      const m = await load();
      const restore = await snapshot(['delivery.', 'stock.']);
      try {
        const admin = await adminId();
        const normal = await placeOrder(m, 'hol-a');
        const { data } = m.form.validateMiscForm({
          holidays: '2026-12-15\n2026-12-16',
          limitedThreshold: '7',
          glsTrackingUrl: '',
        });
        await m.saveMisc(admin, data!);
        expect(await m.store.getHolidays()).toEqual(['2026-12-15', '2026-12-16']);
        expect(await m.store.getLimitedStockThreshold()).toBe(7);
        const shifted = await placeOrder(m, 'hol-b');
        expect(shifted.expectedDeliveryDate!.getTime()).toBeGreaterThan(
          normal.expectedDeliveryDate!.getTime(),
        );
      } finally {
        await restore();
      }
      expect(await (await load()).store.getLimitedStockThreshold()).toBe(3);
    });

    it('exchange rates: BNR file is stored, a broken file changes nothing, a manual rate drives the margin', async () => {
      const m = await load();
      const restore = await snapshot(['fx.', 'pricing.']);
      const day = '2031-03-07';
      const xml = `<DataSet><Body><Cube date="${day}"><Rate currency="EUR">5.1000</Rate><Rate currency="HUF" multiplier="100">1.3000</Rate></Cube></Body></DataSet>`;
      const ok = async () => ({ ok: true, status: 200, text: async () => xml });
      try {
        const admin = await adminId();
        const r = await m.refreshRates(admin, ok);
        expect(r).toMatchObject({ ok: true });
        const stored = await prisma.exchangeRate.findMany({
          where: { date: new Date(`${day}T00:00:00Z`), source: 'bnr' },
        });
        expect(stored.map((x) => x.pair).sort()).toEqual(['EUR_HUF', 'EUR_RON', 'HUF_RON']);
        // idempotent per day
        await m.refreshRates(admin, ok);
        expect(
          await prisma.exchangeRate.count({
            where: { date: new Date(`${day}T00:00:00Z`), source: 'bnr' },
          }),
        ).toBe(3);
        // with the BNR source the newest BNR rate (0.013 RON/HUF) is the price basis
        expect((await m.pricing.getPricingSettings()).rateMicro).toBe(13000);

        const broken = async () => ({
          ok: true,
          status: 200,
          text: async () => '<html>oops</html>',
        });
        expect(await m.refreshRates(admin, broken)).toEqual({ ok: false, reason: 'invalid_file' });
        const down = async () => {
          throw new Error('ECONNREFUSED');
        };
        expect(await m.refreshRates(admin, down)).toEqual({ ok: false, reason: 'unavailable' });
        const notOk = async () => ({ ok: false, status: 503, text: async () => '' });
        expect(await m.refreshRates(admin, notOk)).toEqual({ ok: false, reason: 'unavailable' });

        const { data } = m.form.validatePricingForm({
          marginPercent: '50',
          minMarginPercent: '25',
          rounding: '00',
          costBasis: 'net',
          fxSource: 'MANUAL',
          manualHufRon: '0,02',
          manualEurRon: '5,2',
        });
        await m.savePricing(admin, data!);
        expect(await m.pricing.getPricingSettings()).toMatchObject({
          marginPercent: 50,
          minMarginPercent: 25,
          rounding: '00',
          costBasis: 'net',
          rateMicro: 20000,
        });
        expect((await m.getSettingsView()).pricing).toMatchObject({
          fxSource: 'MANUAL',
          manualHufRon: '0,02',
        });
      } finally {
        await prisma.exchangeRate.deleteMany({ where: { date: new Date(`${day}T00:00:00Z`) } });
        await prisma.exchangeRate.deleteMany({
          where: {
            source: 'manual',
            date: new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z'),
            rate: { in: [0.02, 5.2, 5.2 / 0.02] },
          },
        });
        await restore();
      }
    });

    it('cabin sizes can be created, edited and deleted', async () => {
      const m = await load();
      const admin = await adminId();
      const input = {
        airline: `Test Air ${RUN}`,
        bagType: 'cabină',
        heightCm: '55',
        widthCm: '40',
        depthCm: '20',
        weightKg: '',
        enabled: true,
      };
      const created = await m.saveCabin(admin, null, m.form.validateCabinForm(input).data!);
      expect(created.ok).toBe(true);
      const id = (created as { id: string }).id;
      try {
        expect(await prisma.airlineCabinSize.findUniqueOrThrow({ where: { id } })).toMatchObject({
          airline: `Test Air ${RUN}`,
          maxHeightCm: 55,
          maxWeightKg: null,
        });
        await m.saveCabin(
          admin,
          id,
          m.form.validateCabinForm({ ...input, heightCm: '56,5', weightKg: '8', enabled: false })
            .data!,
        );
        expect(await prisma.airlineCabinSize.findUniqueOrThrow({ where: { id } })).toMatchObject({
          maxHeightCm: 56.5,
          maxWeightKg: 8,
          enabled: false,
        });
        expect(await m.saveCabin(admin, 'missing', m.form.validateCabinForm(input).data!)).toEqual({
          ok: false,
          code: 'not_found',
        });
      } finally {
        expect(await m.deleteCabin(admin, id)).toEqual({ ok: true });
      }
      expect(await m.deleteCabin(admin, id)).toEqual({ ok: false, code: 'not_found' });
    });
  });

  describe('supplier forwarding', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [fwd, intg, stock, mail, suppliers, cart, place] = await Promise.all([
        import('../../src/server/suppliers/forward'),
        import('../../src/server/admin/integrations'),
        import('../../src/server/suppliers/stock-import'),
        import('../../src/server/email/transport'),
        import('../../src/server/suppliers'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
      ]);
      return { ...fwd, ...intg, ...stock, ...mail, ...suppliers, ...cart, ...place };
    };
    const created: string[] = [];
    let hadConnection = false;
    let before: { adapterId: string; config: unknown } | null = null;
    beforeAll(async () => {
      const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
      hadConnection = !!row;
      before = row ? { adapterId: row.adapterId, config: row.config } : null;
    });
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: created } } });
      if (hadConnection && before)
        await prisma.integrationConnection.update({
          where: { type: 'SUPPLIER' },
          data: { adapterId: before.adapterId, config: before.config as object },
        });
      else await prisma.integrationConnection.deleteMany({ where: { type: 'SUPPLIER' } });
    });
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;

    async function place(tag: string, paymentMethod: 'COD' | 'CARD' = 'COD') {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(
        token,
        'ro',
        (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
        2,
      );
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        vatNote: '',
        data: {
          firstName: 'Ioana',
          lastName: `Fwd${RUN}${tag}`,
          phone: '+40723000111',
          email: `fwd-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Test 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod,
          termsAccepted: true,
          newsletter: false,
        },
        cardEnabled: true,
      });
      if (!r.ok) throw new Error(r.code);
      const o = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      created.push(o.id);
      return { m, id: o.id, number: o.number };
    }
    const configure = async (adapterId: 'manual' | 'email', email = '', autoForward = false) => {
      const m = await load();
      expect(
        await m.saveSupplierConnection(await adminId(), { adapterId, email, autoForward }),
      ).toEqual({
        ok: true,
      });
    };
    const outbox = () => {
      const sent: {
        to: string;
        subject: string;
        text: string;
        attachments?: { filename: string; content: string }[];
      }[] = [];
      return {
        sent,
        transport: {
          kind: 'mock' as const,
          send: async (mail: (typeof sent)[number]) => {
            sent.push(mail);
            return { messageId: 'x' };
          },
        },
      };
    };

    it('manual mode: forwarding prepares the sheet and moves the order to FORWARDED, once', async () => {
      await configure('manual');
      const { m, id, number } = await place('manual');
      const r = await m.forwardOrderToSupplier(id, { actorId: await adminId() });
      expect(r).toEqual({ ok: true, externalId: String(number), status: 'sheet' });
      expect(await prisma.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: 'FORWARDED',
        supplierExternalId: String(number),
        forwardError: null,
        nextForwardAt: null,
      });
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id } })).supplierForwardedAt,
      ).not.toBeNull();
      // a second call cannot forward again
      expect(await m.forwardOrderToSupplier(id)).toEqual({ ok: false, code: 'already_forwarded' });
      const events = await prisma.orderEvent.findMany({
        where: { orderId: id, toStatus: 'FORWARDED' },
      });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ actorType: 'admin' });
    });

    it('e-mail mode sends the sheet to the supplier; two parallel calls send exactly one mail', async () => {
      await configure('email', 'supplier@example.hu');
      const { m, id, number } = await place('mail');
      const box = outbox();
      m.setEmailTransportForTests(box.transport);
      try {
        const results = await Promise.all([
          m.forwardOrderToSupplier(id),
          m.forwardOrderToSupplier(id),
          m.forwardOrderToSupplier(id),
        ]);
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect(box.sent).toHaveLength(1);
        const mail = box.sent[0]!;
        expect(mail.to).toBe('supplier@example.hu');
        expect(mail.subject).toContain(String(number));
        expect(mail.text).toContain('Cluj-Napoca');
        expect(mail.text).toContain(`Fwd${RUN}mail`.replace('Fwd', 'Ioana Fwd'));
        expect(mail.attachments?.[0]?.filename).toBe(`order-${number}.csv`);
        expect(mail.attachments?.[0]?.content).toContain('Strada Test 1');
        // a COD order tells the supplier how much to collect
        expect(mail.text).toMatch(/Cash on delivery: \d+,\d{2} RON/);
        expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('FORWARDED');
      } finally {
        m.setEmailTransportForTests(undefined);
      }
    });

    it('a failing send is retried on the back-off schedule and stops after five attempts', async () => {
      await configure('email', 'supplier@example.hu');
      const { m, id } = await place('retry');
      const failedBefore = await m.countFailedForwards();
      m.setEmailTransportForTests({
        kind: 'smtp',
        send: async () => {
          throw new Error('smtp down');
        },
      });
      try {
        let now = new Date();
        const delays = [60_000, 600_000, 3_600_000, 21_600_000];
        for (const [i, delay] of delays.entries()) {
          const r = await m.forwardOrderToSupplier(id, { now });
          expect(r).toMatchObject({ ok: false, code: 'adapter_failed', error: 'smtp down' });
          const o = await prisma.order.findUniqueOrThrow({ where: { id } });
          expect(o).toMatchObject({
            status: 'CONFIRMED',
            forwardAttempts: i + 1,
            forwardError: 'smtp down',
          });
          expect(o.nextForwardAt?.getTime()).toBe(now.getTime() + delay);
          // not due before the back-off is over
          expect(
            await m.forwardOrderToSupplier(id, { now: new Date(now.getTime() + delay - 1) }),
          ).toEqual({
            ok: false,
            code: 'busy',
          });
          now = new Date(now.getTime() + delay);
        }
        const last = await m.forwardOrderToSupplier(id, { now });
        expect(last).toMatchObject({ ok: false, code: 'adapter_failed', exhausted: true });
        expect(await prisma.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
          forwardAttempts: 5,
          nextForwardAt: null,
        });
        expect(await m.forwardOrderToSupplier(id, { now })).toEqual({
          ok: false,
          code: 'exhausted',
        });
        expect(await m.countFailedForwards()).toBe(failedBefore + 1);
        const due = await m.findOrdersDueForForwarding(new Date(now.getTime() + 86_400_000), 500);
        expect(due.map((o) => o.id)).not.toContain(id);
        // the operator's retry starts over and now succeeds
        m.setEmailTransportForTests(outbox().transport);
        expect(await m.resetForwarding(id)).toBe(true);
        expect(await m.forwardOrderToSupplier(id)).toMatchObject({ ok: true, status: 'sent' });
        expect(await m.countFailedForwards()).toBe(failedBefore);
        const failures = await prisma.orderEvent.count({
          where: { orderId: id, type: 'INTEGRATION', message: 'forward_failed' },
        });
        expect(failures).toBe(5);
      } finally {
        m.setEmailTransportForTests(undefined);
      }
    });

    it('refuses an unpaid card order and an order cancelled in the meantime', async () => {
      await configure('manual');
      const { m, id } = await place('card', 'CARD');
      expect(await m.forwardOrderToSupplier(id)).toMatchObject({ ok: false });
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id } })).supplierForwardedAt,
      ).toBeNull();
      const cod = await place('cancel');
      await prisma.order.update({ where: { id: cod.id }, data: { status: 'CANCELLED' } });
      expect(await m.forwardOrderToSupplier(cod.id)).toEqual({ ok: false, code: 'not_confirmed' });
      expect(await m.forwardOrderToSupplier('missing')).toEqual({ ok: false, code: 'not_found' });
    });

    it('the worker pass forwards due orders only when automatic forwarding is on', async () => {
      const { m, id } = await place('auto');
      await configure('manual', '', false);
      const off = await m.runForwardingPass();
      expect(off).toEqual({ enabled: false, forwarded: 0, failed: 0 });
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('CONFIRMED');
      await configure('manual', '', true);
      const on = await m.runForwardingPass();
      expect(on.enabled).toBe(true);
      expect(on.forwarded).toBeGreaterThanOrEqual(1);
      expect(await prisma.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: 'FORWARDED',
        supplierExternalId: expect.any(String),
      });
      // a pass with nothing due does nothing more
      expect((await m.runForwardingPass()).forwarded).toBe(0);
    });

    it('saves the connection with validation and audit, and tests it', async () => {
      const m = await load();
      const admin = await adminId();
      expect(
        await m.saveSupplierConnection(admin, {
          adapterId: 'email',
          email: '',
          autoForward: false,
        }),
      ).toEqual({
        ok: false,
        errors: { email: 'required' },
      });
      await configure('email', 'supplier@example.hu', true);
      expect(await m.getSupplierConfig()).toEqual({
        adapterId: 'email',
        email: 'supplier@example.hu',
        autoForward: true,
      });
      m.setEmailTransportForTests(outbox().transport);
      try {
        expect(await m.testSupplierConnection(admin)).toMatchObject({ ok: true });
      } finally {
        m.setEmailTransportForTests(undefined);
      }
      await configure('email', 'supplier@example.hu');
      m.setEmailTransportForTests(null);
      try {
        expect(await m.testSupplierConnection(admin)).toEqual({
          ok: false,
          detail: 'no_transport',
        });
      } finally {
        m.setEmailTransportForTests(undefined);
      }
      const view = await m.getIntegrationsView();
      expect(view.supplier.lastTestOk).toBe(false);
      expect(view.runs.some((r) => r.job === 'test-connection')).toBe(true);
      expect(
        await prisma.auditLog.count({
          where: { action: 'integration.supplier.save', adminUserId: admin },
        }),
      ).toBeGreaterThanOrEqual(1);
    });

    it('imports a stock CSV by supplier SKU (own SKU as fallback) and reports the rest', async () => {
      const m = await load();
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } });
      const q = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-BEJ' } });
      const keep = [p, q].map((x) => ({
        id: x.id,
        supplierSku: x.supplierSku,
        supplierStock: x.supplierStock,
        supplierStockSyncedAt: x.supplierStockSyncedAt,
      }));
      try {
        await prisma.product.update({ where: { id: p.id }, data: { supplierSku: `SUP-${RUN}` } });
        const r = await m.importSupplierStock(
          `sku;quantity\nSUP-${RUN};17\nCOSM1-BEJ;4\nNOPE-${RUN};3\n;5\nCOSM1-NEG;x\n`,
        );
        expect(r).toMatchObject({ ok: true, updated: 2, unknown: [`NOPE-${RUN}`] });
        if (r.ok)
          expect(r.errors).toEqual([
            { line: 5, code: 'missing_sku' },
            { line: 6, code: 'invalid_quantity' },
          ]);
        expect(await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({
          supplierStock: 17,
        });
        expect(
          (await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).supplierStockSyncedAt,
        ).not.toBeNull();
        expect(
          (await prisma.product.findUniqueOrThrow({ where: { id: q.id } })).supplierStock,
        ).toBe(4);
        expect(await m.importSupplierStock('name;price\nx;1\n')).toEqual({
          ok: false,
          code: 'no_header',
        });
        expect(await m.importSupplierStock('sku;quantity\n')).toEqual({ ok: false, code: 'empty' });
      } finally {
        for (const k of keep)
          await prisma.product.update({
            where: { id: k.id },
            data: {
              supplierSku: k.supplierSku,
              supplierStock: k.supplierStock,
              supplierStockSyncedAt: k.supplierStockSyncedAt,
            },
          });
      }
    });
  });

  describe('legal minimum', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [pages, consent, withdrawal, mail, cart, place, store] = await Promise.all([
        import('../../src/server/legal/pages'),
        import('../../src/server/legal/consent'),
        import('../../src/server/legal/withdrawal'),
        import('../../src/server/email/transport'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/store-settings'),
      ]);
      return { ...pages, ...consent, ...withdrawal, ...mail, ...cart, ...place, ...store };
    };
    const created: string[] = [];
    const subjects: string[] = [];
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: created } } });
      await prisma.consentLog.deleteMany({ where: { subject: { in: subjects } } });
    });

    it('serves every static page in three languages with the placeholder and linked slugs', async () => {
      const m = await load();
      const { STATIC_PAGE_KEYS, STATIC_PAGE_SLUGS } = await import('../../src/data/static-pages');
      for (const key of STATIC_PAGE_KEYS)
        for (const locale of ['ro', 'hu', 'en'] as const) {
          const page = await m.getStaticPage(locale, STATIC_PAGE_SLUGS[key][locale]);
          expect(page, `${key}/${locale}`).not.toBeNull();
          expect(page!.bodyHtml).toContain('[JOGÁSZ TÖLTI KI]');
          expect(page!.slugs).toEqual({
            ro: STATIC_PAGE_SLUGS[key].ro,
            hu: STATIC_PAGE_SLUGS[key].hu,
            en: STATIC_PAGE_SLUGS[key].en,
          });
        }
      // a slug of another language, an unknown slug and an unpublished page are not found
      expect(await m.getStaticPage('hu', 'termeni-si-conditii')).toBeNull();
      expect(await m.getStaticPage('ro', 'nope')).toBeNull();
      await prisma.page.update({ where: { key: 'about' }, data: { published: false } });
      try {
        expect(await m.getStaticPage('ro', 'despre-noi')).toBeNull();
      } finally {
        await prisma.page.update({ where: { key: 'about' }, data: { published: true } });
      }
    });

    it('sanitises stored page HTML before it is served', async () => {
      const m = await load();
      const tr = await prisma.pageTranslation.findFirstOrThrow({
        where: { locale: 'ro', slug: 'despre-noi' },
      });
      await prisma.pageTranslation.update({
        where: { id: tr.id },
        data: {
          body: '<p onclick="x()">ok</p><script>alert(1)</script><a href="javascript:x">l</a>',
        },
      });
      try {
        expect((await m.getStaticPage('ro', 'despre-noi'))!.bodyHtml).toBe('<p>ok</p><a>l</a>');
      } finally {
        await prisma.pageTranslation.update({ where: { id: tr.id }, data: { body: tr.body } });
      }
    });

    it('logs a cookie decision as one row per category with the banner wording and language', async () => {
      const m = await load();
      const subject = `visitor:${RUN}`;
      subjects.push(subject);
      await m.logCookieConsent({
        subject,
        choice: { statistics: true, marketing: false },
        locale: 'hu',
      });
      const rows = await prisma.consentLog.findMany({
        where: { subject },
        orderBy: { kind: 'asc' },
      });
      expect(rows.map((r) => [r.kind, r.granted, r.locale])).toEqual([
        ['COOKIES_STATISTICS', true, 'hu'],
        ['COOKIES_MARKETING', false, 'hu'],
      ]);
      expect(rows[0]!.text).toBe(m.consentTexts('hu').cookies);
      expect(rows[0]!.text).toContain('Sütiket');
    });

    it('the checkout logs the terms (and an opted-in newsletter) with their wording', async () => {
      const m = await load();
      const place = async (tag: string, newsletter: boolean) => {
        const token = m.newCartToken();
        await m.addToCart(
          token,
          'ro',
          (await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } })).id,
          1,
        );
        const email = `legal-${RUN}-${tag}@example.ro`;
        subjects.push(email);
        const r = await m.placeOrder({
          token,
          locale: 'ro',
          vatNote: '',
          data: {
            firstName: 'Ioana',
            lastName: `Legal${RUN}${tag}`,
            phone: '+40723000111',
            email,
            county: 'Cluj',
            city: 'Cluj-Napoca',
            street: 'Strada Test 1',
            details: null,
            postalCode: '400114',
            shippingMethod: 'courier',
            paymentMethod: 'COD',
            termsAccepted: true,
            newsletter,
          },
          cardEnabled: true,
        });
        if (!r.ok) throw new Error(r.code);
        created.push(
          (await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } })).id,
        );
        return email;
      };
      const plain = await place('plain', false);
      const withNews = await place('news', true);
      const kinds = async (subject: string) =>
        (await prisma.consentLog.findMany({ where: { subject }, orderBy: { kind: 'asc' } })).map(
          (r) => r.kind,
        );
      expect(await kinds(plain)).toEqual(['TERMS', 'PRIVACY']);
      expect(await kinds(withNews)).toEqual(['TERMS', 'PRIVACY', 'NEWSLETTER']);
      const row = await prisma.consentLog.findFirstOrThrow({
        where: { subject: plain, kind: 'TERMS' },
      });
      expect(row).toMatchObject({ granted: true, locale: 'ro' });
      expect(row.text).toBe(m.consentTexts('ro').terms);
      expect(row.text).not.toMatch(/<\/?terms>/);
    });

    it('a withdrawal notice reaches the shop and the customer, and marks a matching order', async () => {
      const m = await load();
      const order = await prisma.order.findFirstOrThrow({ orderBy: { number: 'asc' } });
      const sent: { to: string; subject: string; text: string }[] = [];
      m.setEmailTransportForTests({
        kind: 'mock',
        send: async (mail) => {
          sent.push(mail);
          return { messageId: 'x' };
        },
      });
      const settingsBefore = await prisma.setting.findUnique({
        where: { key: 'store.contactEmail' },
      });
      await prisma.setting.upsert({
        where: { key: 'store.contactEmail' },
        create: { key: 'store.contactEmail', value: 'shop@example.ro' },
        update: { value: 'shop@example.ro' },
      });
      // the notice may move the seeded order on: put it back afterwards
      const undo = async () => {
        await prisma.orderEvent.deleteMany({
          where: { orderId: order.id, createdAt: { gte: startedAt } },
        });
        await prisma.order.update({
          where: { id: order.id },
          data: { status: order.status, deliveredAt: order.deliveredAt },
        });
      };
      const startedAt = new Date();
      try {
        const ok = await m.submitWithdrawal(
          {
            name: 'Ana Popa',
            email: order.email.toUpperCase(),
            orderNumber: `#${order.number}`,
            items: 'Geantă',
            reason: '',
          },
          'ro',
        );
        expect(ok).toEqual({ ok: true });
        expect(sent.map((x) => x.to)).toEqual(['shop@example.ro', order.email.toUpperCase()]);
        expect(sent[0]!.subject).toContain(`#${order.number}`);
        expect(sent[0]!.text).toContain('Items: Geantă');
        expect(sent[0]!.text).not.toContain('no order with this number');
        const events = await prisma.orderEvent.findMany({
          where: { orderId: order.id, message: 'withdrawal_requested' },
        });
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ type: 'NOTE', actorType: 'customer' });
        // the confirmation e-mail is on the timeline as well
        expect(
          await prisma.orderEvent.count({
            where: {
              orderId: order.id,
              type: 'EMAIL',
              message: { startsWith: 'withdrawal_received' },
            },
          }),
        ).toBe(1);
        await undo();

        // an unknown order number looks the same to the visitor but does not touch any order
        sent.length = 0;
        expect(
          await m.submitWithdrawal(
            {
              name: 'X Y',
              email: 'nobody@example.ro',
              orderNumber: '999999',
              items: '',
              reason: '',
            },
            'en',
          ),
        ).toEqual({ ok: true });
        expect(sent[0]!.text).toContain('no order with this number');
        expect(await prisma.orderEvent.count({ where: { message: 'withdrawal_requested' } })).toBe(
          0,
        );

        // invalid input is refused before anything is sent
        sent.length = 0;
        expect(
          await m.submitWithdrawal(
            { name: '', email: 'x', orderNumber: '', items: '', reason: '' },
            'ro',
          ),
        ).toMatchObject({ ok: false, code: 'invalid' });
        expect(sent).toHaveLength(0);

        // a mail failure: an unknown order is reported (the shop never heard of it), while a matching
        // order is recorded on the order itself, so the notice is not lost
        m.setEmailTransportForTests({
          kind: 'smtp',
          send: async () => {
            throw new Error('down');
          },
        });
        expect(
          await m.submitWithdrawal(
            { name: 'X', email: 'nobody@example.ro', orderNumber: '999999', items: '', reason: '' },
            'ro',
          ),
        ).toEqual({ ok: false, code: 'send_failed' });
        expect(
          await m.submitWithdrawal(
            {
              name: 'Ana',
              email: order.email,
              orderNumber: String(order.number),
              items: '',
              reason: '',
            },
            'ro',
          ),
        ).toEqual({ ok: true });
        expect(
          await prisma.orderEvent.count({
            where: { orderId: order.id, message: 'withdrawal_requested' },
          }),
        ).toBe(1);
      } finally {
        await undo();
        m.setEmailTransportForTests(undefined);
        if (settingsBefore)
          await prisma.setting.update({
            where: { key: 'store.contactEmail' },
            data: { value: settingsBefore.value as string },
          });
        else await prisma.setting.deleteMany({ where: { key: 'store.contactEmail' } });
      }
    });

    it('reads the tracking IDs from the settings and treats unset as off', async () => {
      const m = await load();
      const keys = ['tracking.ga4Id', 'tracking.metaPixelId'];
      const before = await prisma.setting.findMany({ where: { key: { in: keys } } });
      await prisma.setting.deleteMany({ where: { key: { in: keys } } });
      try {
        expect(await m.getTrackingIds()).toEqual({ ga4Id: '', metaPixelId: '' });
        await prisma.setting.create({ data: { key: 'tracking.ga4Id', value: 'G-ABC1234XYZ' } });
        expect(await m.getTrackingIds()).toEqual({ ga4Id: 'G-ABC1234XYZ', metaPixelId: '' });
      } finally {
        await prisma.setting.deleteMany({ where: { key: { in: keys } } });
        for (const r of before)
          await prisma.setting.create({
            data: { key: r.key, value: r.value as string, encrypted: r.encrypted },
          });
      }
    });
  });
  describe('seo', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [sitemap, redirects, adminRedirects, store] = await Promise.all([
        import('../../src/server/seo/sitemap'),
        import('../../src/server/seo/redirects'),
        import('../../src/server/admin/redirects'),
        import('../../src/server/store-settings'),
      ]);
      return { ...sitemap, ...redirects, ...adminRedirects, ...store };
    };
    afterAll(async () => {
      await prisma.redirect.deleteMany({ where: { fromPath: { startsWith: `/seo-${RUN}` } } });
    });

    it('lists everything in ro and only translated products in hu/en, with hreflang alternates', async () => {
      const m = await load();
      const { siteUrl } = await m.getStoreInfo();
      const product = await prisma.product.findFirstOrThrow({
        where: { status: 'ACTIVE' },
        orderBy: { sku: 'asc' },
        include: { translations: true },
      });
      const tr = (l: string) => product.translations.find((t) => t.locale === l)!;
      const roPath = `${siteUrl}/p/${tr('ro').slug}`;
      const huPath = `${siteUrl}/hu/p/${tr('hu').slug}`;
      const enPath = `${siteUrl}/en/p/${tr('en').slug}`;

      const ro = await m.sitemapEntries('ro');
      const hu = await m.sitemapEntries('hu');
      const en = await m.sitemapEntries('en');
      expect(ro.every((e) => !/\/(hu|en)\//.test(e.loc.slice(siteUrl.length)))).toBe(true);
      expect(hu.every((e) => e.loc.startsWith(`${siteUrl}/hu`))).toBe(true);
      expect(en.every((e) => e.loc.startsWith(`${siteUrl}/en`))).toBe(true);
      expect(ro.some((e) => e.loc === siteUrl || e.loc === `${siteUrl}/`)).toBe(true);
      const roEntry = ro.find((e) => e.loc === roPath)!;
      expect(roEntry.alternates).toEqual({
        'ro-RO': roPath,
        'hu-RO': huPath,
        en: enPath,
        'x-default': roPath,
      });
      expect(hu.some((e) => e.loc === huPath)).toBe(true);
      expect(en.some((e) => e.loc === enPath)).toBe(true);

      // an English translation without a description leaves the English sitemap and the alternates
      const en0 = tr('en');
      await prisma.productTranslation.update({
        where: { id: en0.id },
        data: { descriptionShort: null, descriptionLong: null },
      });
      try {
        const en2 = await m.sitemapEntries('en');
        expect(en2.some((e) => e.loc === enPath)).toBe(false);
        const ro2 = await m.sitemapEntries('ro');
        expect(ro2.find((e) => e.loc === roPath)!.alternates).not.toHaveProperty('en');
        expect((await m.sitemapEntries('hu')).some((e) => e.loc === huPath)).toBe(true);
      } finally {
        await prisma.productTranslation.update({
          where: { id: en0.id },
          data: { descriptionShort: en0.descriptionShort, descriptionLong: en0.descriptionLong },
        });
      }
      const index = await m.sitemapIndex();
      for (const l of ['ro', 'hu', 'en']) expect(index).toContain(`${siteUrl}/sitemaps/${l}.xml`);
    });

    it('stores redirects, rejects duplicates/loops/reserved paths and follows chains counting hits', async () => {
      const m = await load();
      const admin = await prisma.adminUser.findFirstOrThrow();
      const a = `/seo-${RUN}-a`;
      const b = `/seo-${RUN}-b`;
      const c = `/seo-${RUN}-c`;
      expect(await m.createRedirect(admin.id, { from: a, to: b, status: 301 })).toEqual({
        ok: true,
      });
      expect(await m.createRedirect(admin.id, { from: b, to: c, status: 302 })).toEqual({
        ok: true,
      });
      const dup = await m.createRedirect(admin.id, { from: a, to: c, status: 301 });
      expect(dup).toEqual({ ok: false, errors: { from: 'duplicate' } });
      const loop = await m.createRedirect(admin.id, { from: c, to: a, status: 301 });
      expect(loop).toEqual({ ok: false, errors: { to: 'loop' } });
      const reserved = await m.createRedirect(admin.id, { from: '/admin/x', to: c, status: 301 });
      expect(reserved.ok).toBe(false);

      m.clearRedirectCache();
      expect(await m.findRedirect(a)).toEqual({ toPath: c, statusCode: 301 });
      expect(await m.findRedirect(`${a}/`)).toEqual({ toPath: c, statusCode: 301 });
      expect(await m.findRedirect('/seo-none')).toBeNull();
      await expect
        .poll(
          async () => (await prisma.redirect.findUniqueOrThrow({ where: { fromPath: a } })).hits,
        )
        .toBe(2);

      const row = await prisma.redirect.findUniqueOrThrow({ where: { fromPath: a } });
      expect(await m.deleteRedirect(admin.id, row.id)).toBe(true);
      expect(await m.deleteRedirect(admin.id, row.id)).toBe(false);
      expect(await m.findRedirect(a)).toBeNull();
      const audit = await prisma.auditLog.findMany({
        where: { action: { startsWith: 'redirect.' }, entityId: row.id },
      });
      expect(audit.map((x) => x.action).sort()).toEqual(['redirect.create', 'redirect.delete']);
    });
  });
  describe('backup', () => {
    const RUN = Date.now().toString(36);
    const scratch = `shop_restore_${RUN}`;
    const load = async () => {
      process.env.DATABASE_URL = url;
      return import('../../src/server/backup');
    };
    let dir = '';
    afterAll(async () => {
      const { rm } = await import('node:fs/promises');
      if (dir) await rm(dir, { recursive: true, force: true });
      await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${scratch}" WITH (FORCE)`);
    });

    it('dumps the database, a restore into an empty database has the same data, old backups are pruned', async () => {
      const { mkdtemp, writeFile, readdir } = await import('node:fs/promises');
      const { tmpdir } = await import('node:os');
      const path = await import('node:path');
      const { spawnSync } = await import('node:child_process');
      const m = await load();
      dir = await mkdtemp(path.join(tmpdir(), 'shop-backup-'));

      // a 45 day old backup and an unrelated file: the old one goes, the other stays
      const old = 'shop-20200101-000000.dump';
      await writeFile(path.join(dir, old), 'old');
      await writeFile(path.join(dir, 'notes.txt'), 'keep me');

      const now = new Date();
      const r = await m.runBackup(now, dir);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.file.bytes).toBeGreaterThan(1000);
      const names = await readdir(dir);
      expect(names).toContain(r.file.name);
      expect(names).not.toContain(old);
      expect(names).toContain('notes.txt');
      expect(names.some((n) => n.endsWith('.partial'))).toBe(false);
      expect((await m.listBackups(dir)).map((f) => f.name)).toEqual([r.file.name]);

      // restore (the README procedure) into a fresh database
      await prisma.$executeRawUnsafe(`CREATE DATABASE "${scratch}"`);
      const env = { ...process.env, ...m.pgEnv(url), PGDATABASE: scratch };
      const restore = spawnSync(
        'pg_restore',
        ['--no-owner', '--exit-on-error', `--dbname=${scratch}`, path.join(dir, r.file.name)],
        { env, encoding: 'utf8' },
      );
      expect(restore.status, restore.stderr).toBe(0);
      const { Client } = await import('pg');
      const c = new Client({ connectionString: url.replace(/\/[^/]+$/, `/${scratch}`) });
      await c.connect();
      try {
        for (const table of ['Product', 'Setting', 'Category', 'Page']) {
          const src = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
            `SELECT count(*) AS n FROM "${table}"`,
          );
          const dst = await c.query(`SELECT count(*)::bigint AS n FROM "${table}"`);
          expect(BigInt(dst.rows[0].n), table).toBe(src[0]!.n);
        }
      } finally {
        await c.end();
      }
    });

    it('leaves no partial file and reports an error when the dump fails', async () => {
      const { mkdtemp, readdir, rm } = await import('node:fs/promises');
      const { tmpdir } = await import('node:os');
      const path = await import('node:path');
      const m = await load();
      const d = await mkdtemp(path.join(tmpdir(), 'shop-backup-fail-'));
      const saved = process.env.DATABASE_URL;
      process.env.DATABASE_URL = url.replace(/\/[^/]+$/, '/does_not_exist_db');
      try {
        const r = await m.runBackup(new Date(), d);
        expect(r.ok).toBe(false);
        expect(await readdir(d)).toEqual([]);
        if (!r.ok) expect(r.error).not.toContain('shop:shop');
      } finally {
        process.env.DATABASE_URL = saved;
        await rm(d, { recursive: true, force: true });
      }
    });
  });

  describe('promotions (S2.1)', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [promo, admin, cart, order] = await Promise.all([
        import('../../src/server/promotions'),
        import('../../src/server/admin/promotions'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
      ]);
      return { ...promo, ...admin, ...cart, ...order };
    };
    const form = (over: Record<string, unknown> = {}) => ({
      nameRo: 'Test',
      nameHu: '',
      nameEn: '',
      badgeRo: 'Test',
      badgeHu: '',
      badgeEn: '',
      type: 'PERCENT' as const,
      value: '20',
      startsAt: '2030-03-04T10:00',
      endsAt: '2030-03-05T10:00',
      showCountdown: true,
      enabled: true,
      skus: 'COSM1-NEG',
      categories: [] as string[],
      groups: '',
      ...over,
    });
    const created: string[] = [];
    afterAll(async () => {
      await prisma.promotion.deleteMany({ where: { id: { in: created } } });
    });

    it('seeds one active and one scheduled demo promotion', async () => {
      const m = await load();
      const rows = await m.listPromotions(new Date());
      expect(rows.map((r) => r.status).sort()).toEqual(['active', 'scheduled']);
    });

    it('rejects unknown targets and empty target lists', async () => {
      const m = await load();
      const admin = await prisma.adminUser.findFirstOrThrow();
      const bad = await m.savePromotion(admin.id, null, form({ skus: 'NOPE-1' }));
      expect(bad).toMatchObject({ ok: false, errors: { skus: 'unknown_sku' } });
      const none = await m.savePromotion(admin.id, null, form({ skus: '' }));
      expect(none.ok).toBe(false);
    });

    it('a promotion starts and ends by time: price, cart and order follow, Omnibus uses the base price', async () => {
      const m = await load();
      const admin = await prisma.adminUser.findFirstOrThrow();
      // 2030-03-04 10:00 in Bucharest (UTC+2) = 08:00 UTC
      const saved = await m.savePromotion(admin.id, null, form());
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;
      created.push(saved.id);
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-NEG' } });
      const before = new Date('2030-03-04T07:59:00Z');
      const during = new Date('2030-03-04T12:00:00Z');
      const after = new Date('2030-03-05T08:00:00Z');

      expect((await m.resolveSalePrices([p.id], 'ro', before)).size).toBe(0);
      const sale = (await m.resolveSalePrices([p.id], 'ro', during)).get(p.id)!;
      expect(sale.priceBani).toBe(Math.round(p.priceBani * 0.8));
      expect(sale.compareAtBani).toBe(p.priceBani);
      expect(sale.badgeText).toBe('Test');
      expect(sale.countdownEndsAt?.toISOString()).toBe('2030-03-05T08:00:00.000Z');
      expect((await m.resolveSalePrices([p.id], 'ro', after)).size).toBe(0);

      const rules = await m.applicableRules(p.id, 'ro');
      expect(rules).toHaveLength(1);

      const token = m.newCartToken();
      await m.addToCart(token, 'ro', p.id, 1);
      const view = (await m.getCartView(token, 'ro', during))!;
      expect(view.lines[0]!.unitPriceBani).toBe(sale.priceBani);
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        data: {
          firstName: 'Ana',
          lastName: 'Popescu',
          phone: '+40721234567',
          email: 'promo@example.ro',
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Memorandumului 10',
          details: '',
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD' as const,
          termsAccepted: true,
          newsletter: false,
        },
        vatNote: '',
        now: during,
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const o = await prisma.order.findUniqueOrThrow({
        where: { publicId: r.publicId },
        include: { items: true },
      });
      expect(o.items[0]!.unitPriceBani).toBe(sale.priceBani);
      expect(o.subtotalBani).toBe(sale.priceBani);
    });

    it('a FIXED_PRICE promotion never raises the price and deletion cascades', async () => {
      const m = await load();
      const admin = await prisma.adminUser.findFirstOrThrow();
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'COSM1-BEJ' } });
      const high = await m.savePromotion(
        admin.id,
        null,
        form({
          skus: 'COSM1-BEJ',
          type: 'FIXED_PRICE',
          value: '9999',
          startsAt: '2030-01-01T00:00',
          endsAt: '',
        }),
      );
      expect(high.ok).toBe(true);
      if (!high.ok) return;
      expect((await m.resolveSalePrices([p.id], 'ro', new Date('2030-06-01T00:00:00Z'))).size).toBe(
        0,
      );
      expect(await m.deletePromotion(admin.id, high.id)).toBe(true);
      expect(await prisma.promotionTarget.count({ where: { promotionId: high.id } })).toBe(0);
    });
  });

  describe('coupons (S2.2)', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [admin, cart, order, orders] = await Promise.all([
        import('../../src/server/admin/coupons'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/admin/orders'),
      ]);
      return { ...admin, ...cart, ...order, ...orders };
    };
    const form = (over: Record<string, unknown> = {}) => ({
      code: 'T-PCT20',
      type: 'PERCENT' as const,
      value: '20',
      minCart: '',
      startsAt: '',
      endsAt: '',
      maxRedemptions: '',
      maxPerCustomer: '',
      combinable: true,
      enabled: true,
      descriptionRo: 'Test',
      descriptionHu: '',
      descriptionEn: '',
      skus: '',
      categories: [] as string[],
      ...over,
    });
    const checkout = (email: string) => ({
      firstName: 'Ana',
      lastName: 'Popescu',
      phone: '+40721234567',
      email,
      county: 'Cluj',
      city: 'Cluj-Napoca',
      street: 'Strada Memorandumului 10',
      details: null,
      postalCode: '400114',
      shippingMethod: 'courier',
      paymentMethod: 'COD' as const,
      termsAccepted: true,
      newsletter: false,
    });
    const sku = (s: string) => prisma.product.findFirstOrThrow({ where: { sku: s } });
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const codes: string[] = [];
    const makeCoupon = async (over: Record<string, unknown> = {}) => {
      const m = await load();
      const r = await m.saveCoupon(await adminId(), null, form(over));
      expect(r.ok).toBe(true);
      codes.push(String(over.code ?? 'T-PCT20'));
      return r.ok ? r.id : '';
    };
    const cartWith = async (skuCode: string, qty: number, couponCode: string | null) => {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(token, 'ro', (await sku(skuCode)).id, qty);
      if (couponCode) await prisma.cart.update({ where: { token }, data: { couponCode } });
      return token;
    };
    afterAll(async () => {
      await prisma.couponRedemption.deleteMany({ where: { coupon: { code: { in: codes } } } });
      await prisma.coupon.deleteMany({ where: { code: { in: codes } } });
    });

    it('seeds the demo coupons', async () => {
      const m = await load();
      const rows = await m.listCoupons();
      expect(rows.map((r) => r.code).sort()).toEqual(
        expect.arrayContaining(['LIVRARE0', 'WELCOME10']),
      );
    });

    it('rejects a duplicate code and unknown targets', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-DUP' });
      expect(await m.saveCoupon(await adminId(), null, form({ code: 't-dup' }))).toMatchObject({
        ok: false,
        errors: { code: 'code_taken' },
      });
      expect(
        await m.saveCoupon(await adminId(), null, form({ code: 'T-BAD', skus: 'NOPE' })),
      ).toMatchObject({ ok: false, errors: { skus: 'unknown_sku' } });
    });

    it('the cart view takes the coupon off the total, in the documented order', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-CART20' });
      const p = await sku('COSM1-NEG');
      const view = (await m.getCartView(await cartWith('COSM1-NEG', 2, 'T-CART20'), 'ro'))!;
      const discount = Math.round(p.priceBani * 2 * 0.2);
      expect(view.coupon).toMatchObject({ code: 'T-CART20', discountBani: discount });
      expect(view.totals.couponDiscountBani).toBe(discount);
      expect(view.totals.subtotalBani).toBe(p.priceBani * 2);
      expect(view.totals.totalBani).toBe(p.priceBani * 2 - discount + view.totals.shippingBani);
    });

    it('explains why a stored code no longer applies', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-MIN', minCart: '5000' });
      await makeCoupon({ code: 'T-OFF', enabled: false });
      const small = (await m.getCartView(await cartWith('COSM1-NEG', 1, 'T-MIN'), 'ro'))!;
      expect(small.coupon).toBeNull();
      expect(small.couponProblem).toMatchObject({
        code: 'T-MIN',
        reason: 'min_cart',
        minCartBani: 500_000,
      });
      expect(
        (await m.getCartView(await cartWith('COSM1-NEG', 1, 'T-OFF'), 'ro'))!.couponProblem?.reason,
      ).toBe('disabled');
      expect(
        (await m.getCartView(await cartWith('COSM1-NEG', 1, 'NOT-A-CODE'), 'ro'))!.couponProblem
          ?.reason,
      ).toBe('not_found');
    });

    it('a non-combinable coupon does not apply to a product that is on sale', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-NOCOMB', combinable: false });
      // WKND45 is under the seeded weekend promotion
      const view = (await m.getCartView(await cartWith('WKND45-NEG', 1, 'T-NOCOMB'), 'ro'))!;
      expect(view.coupon).toBeNull();
      expect(view.couponProblem?.reason).toBe('not_combinable');
      await makeCoupon({ code: 'T-COMB', combinable: true });
      const ok = (await m.getCartView(await cartWith('WKND45-NEG', 1, 'T-COMB'), 'ro'))!;
      expect(ok.coupon?.discountBani).toBe(Math.round(ok.totals.subtotalBani * 0.2));
    });

    it('a free-shipping coupon waives the shipping', async () => {
      const m = await load();
      const view = (await m.getCartView(await cartWith('COSM1-NEG', 1, 'LIVRARE0'), 'ro'))!;
      expect(view.coupon).toMatchObject({ freeShipping: true, discountBani: 0 });
      expect(view.totals.shippingBani).toBe(0);
    });

    it('an order snapshots the coupon and records one redemption', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-ORDER', type: 'FIXED', value: '10' });
      const p = await sku('COSM1-NEG');
      const token = await cartWith('COSM1-NEG', 2, 't-order');
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        data: checkout('Coupon@Example.ro'.toLowerCase()),
        vatNote: '',
        now: new Date('2026-12-14T08:00:00Z'),
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const o = await prisma.order.findUniqueOrThrow({
        where: { publicId: r.publicId },
        include: { items: true },
      });
      expect(o.couponCode).toBe('T-ORDER');
      expect(o.couponDiscountBani).toBe(1000);
      expect(o.subtotalBani).toBe(p.priceBani * 2);
      expect(o.totalBani).toBe(p.priceBani * 2 - 1000 + o.shippingBani + o.codFeeBani);
      const red = await prisma.couponRedemption.findMany({ where: { orderId: o.id } });
      expect(red).toHaveLength(1);
      expect(red[0]).toMatchObject({ amountBani: 1000, email: 'coupon@example.ro' });
    });

    it('the total and the per-customer limits hold at the moment the order is placed', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-ONCE', maxPerCustomer: '1' });
      const place = async (email: string) =>
        m.placeOrder({
          token: await cartWith('COSM1-BEJ', 1, 'T-ONCE'),
          locale: 'ro',
          data: checkout(email),
          vatNote: '',
        });
      expect((await place('one@example.ro')).ok).toBe(true);
      expect(await place('one@example.ro')).toEqual({ ok: false, code: 'coupon_invalid' });
      expect((await place('two@example.ro')).ok).toBe(true);

      await makeCoupon({ code: 'T-TOTAL', maxRedemptions: '1' });
      const placeTotal = async (email: string) =>
        m.placeOrder({
          token: await cartWith('COSM1-BEJ', 1, 'T-TOTAL'),
          locale: 'ro',
          data: checkout(email),
          vatNote: '',
        });
      expect((await placeTotal('a@example.ro')).ok).toBe(true);
      expect(await placeTotal('b@example.ro')).toEqual({ ok: false, code: 'coupon_invalid' });
    });

    it('two simultaneous orders cannot both use the last redemption', async () => {
      const m = await load();
      await makeCoupon({ code: 'T-RACE', maxRedemptions: '1' });
      const t1 = await cartWith('COSM1-BEJ', 1, 'T-RACE');
      const t2 = await cartWith('COSM1-BEJ', 1, 'T-RACE');
      const results = await Promise.all([
        m.placeOrder({ token: t1, locale: 'ro', data: checkout('r1@example.ro'), vatNote: '' }),
        m.placeOrder({ token: t2, locale: 'ro', data: checkout('r2@example.ro'), vatNote: '' }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    });

    it('cancelling an order gives the coupon use back; a used coupon cannot be deleted', async () => {
      const m = await load();
      const id = await makeCoupon({ code: 'T-CANCEL', maxRedemptions: '1' });
      const placed = await m.placeOrder({
        token: await cartWith('COSM1-BEJ', 1, 'T-CANCEL'),
        locale: 'ro',
        data: checkout('cancel@example.ro'),
        vatNote: '',
      });
      expect(placed.ok).toBe(true);
      if (!placed.ok) return;
      expect(await m.deleteCoupon(await adminId(), id)).toBe('has_redemptions');
      const order = await prisma.order.findUniqueOrThrow({ where: { publicId: placed.publicId } });
      expect(await m.changeOrderStatus(await adminId(), order.id, 'CANCELLED')).toMatchObject({
        ok: true,
      });
      expect(await prisma.couponRedemption.count({ where: { couponId: id } })).toBe(0);
      expect(await m.deleteCoupon(await adminId(), id)).toBe('deleted');
      codes.splice(codes.indexOf('T-CANCEL'), 1);
    });
  });

  describe('volume discount (S2.3)', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [vol, cart, order, coupons] = await Promise.all([
        import('../../src/server/admin/volume-discounts'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/admin/coupons'),
      ]);
      return { ...vol, ...cart, ...order, ...coupons };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const sku = (c: string) => prisma.product.findFirstOrThrow({ where: { sku: c } });
    const cartWith = async (code: string, qty: number, couponCode: string | null = null) => {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(token, 'ro', (await sku(code)).id, qty);
      if (couponCode) await prisma.cart.update({ where: { token }, data: { couponCode } });
      return token;
    };
    const tierRows = [
      { minCart: '300', percent: '3', enabled: true },
      { minCart: '400', percent: '4', enabled: true },
      { minCart: '500', percent: '6', enabled: true },
    ];
    beforeAll(async () => {
      const m = await load();
      expect((await m.saveVolumeTiers(await adminId(), tierRows)).ok).toBe(true);
    });
    afterAll(async () => {
      // back to the seeded state: three tiers, switched off
      const m = await load();
      await m.saveVolumeTiers(
        await adminId(),
        tierRows.map((r) => ({ ...r, enabled: false })),
      );
      await prisma.coupon.deleteMany({ where: { code: { startsWith: 'T-VOL' } } });
    });

    it('saving validates the rows and keeps the table consistent', async () => {
      const m = await load();
      const bad = await m.saveVolumeTiers(await adminId(), [
        { minCart: 'x', percent: '3', enabled: true },
      ]);
      expect(bad).toMatchObject({ ok: false, rowErrors: [{ minCart: 'invalid' }] });
      expect(await prisma.volumeDiscountTier.count()).toBe(3);
      expect(
        await prisma.auditLog.count({ where: { action: 'volumeDiscount.update' } }),
      ).toBeGreaterThan(0);
    });

    it('below the first tier there is no discount, only a hint about the next one', async () => {
      const m = await load();
      const view = (await m.getCartView(await cartWith('COSM1-NEG', 2), 'ro'))!;
      expect(view.totals.volumeDiscountBani).toBe(0);
      expect(view.volume).toEqual({
        percentBps: null,
        next: {
          percentBps: 300,
          minCartBani: 30_000,
          remainingBani: 30_000 - view.totals.subtotalBani,
        },
      });
    });

    it('the tier reached lowers the total, and the free-shipping threshold follows the goods left', async () => {
      const m = await load();
      const p = await sku('PPB088-ALB-S');
      const view = (await m.getCartView(await cartWith('PPB088-ALB-S', 1), 'ro'))!;
      const discount = Math.round(p.priceBani * 0.03);
      expect(view.volume.percentBps).toBe(300);
      expect(view.totals.volumeDiscountBani).toBe(discount);
      expect(view.totals.totalBani).toBe(p.priceBani - discount + view.totals.shippingBani);
      expect(view.volume.next).toMatchObject({ percentBps: 400, minCartBani: 40_000 });
    });

    it('a non-combinable coupon is refused while a volume discount applies; a combinable one works on what is left', async () => {
      const m = await load();
      const base = {
        type: 'PERCENT' as const,
        value: '10',
        minCart: '',
        startsAt: '',
        endsAt: '',
        maxRedemptions: '',
        maxPerCustomer: '',
        enabled: true,
        descriptionRo: 'Test',
        descriptionHu: '',
        descriptionEn: '',
        skus: '',
        categories: [] as string[],
      };
      const id = await adminId();
      expect(
        (await m.saveCoupon(id, null, { ...base, code: 'T-VOL-NO', combinable: false })).ok,
      ).toBe(true);
      expect(
        (await m.saveCoupon(id, null, { ...base, code: 'T-VOL-OK', combinable: true })).ok,
      ).toBe(true);
      const p = await sku('PPB088-ALB-S');
      const no = (await m.getCartView(await cartWith('PPB088-ALB-S', 1, 'T-VOL-NO'), 'ro'))!;
      expect(no.coupon).toBeNull();
      expect(no.couponProblem?.reason).toBe('not_combinable');
      const ok = (await m.getCartView(await cartWith('PPB088-ALB-S', 1, 'T-VOL-OK'), 'ro'))!;
      const afterVolume = p.priceBani - Math.round(p.priceBani * 0.03);
      expect(ok.coupon?.discountBani).toBe(Math.round(afterVolume * 0.1));
      expect(ok.totals.totalBani).toBe(
        afterVolume - Math.round(afterVolume * 0.1) + ok.totals.shippingBani,
      );
    });

    it('an order snapshots the volume discount', async () => {
      const m = await load();
      const p = await sku('PPB088-ALB-S');
      const r = await m.placeOrder({
        token: await cartWith('PPB088-ALB-S', 1),
        locale: 'ro',
        data: {
          firstName: 'Ana',
          lastName: 'Popescu',
          phone: '+40721234567',
          email: 'volume@example.ro',
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Memorandumului 10',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
        vatNote: '',
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const o = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      const discount = Math.round(p.priceBani * 0.03);
      expect(o.subtotalBani).toBe(p.priceBani);
      expect(o.volumeDiscountBani).toBe(discount);
      expect(o.totalBani).toBe(p.priceBani - discount + o.shippingBani + o.codFeeBani);
    });
  });

  describe('homepage editor (S2.4)', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const { mkdtempSync } = await import('node:fs');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      uploadDir ||= mkdtempSync(join(tmpdir(), 'zelia-banners-'));
      process.env.UPLOAD_DIR = uploadDir;
      const [admin, home, topbar, form, bform] = await Promise.all([
        import('../../src/server/admin/homepage'),
        import('../../src/server/home'),
        import('../../src/server/topbar'),
        import('../../src/domain/home-block-form'),
        import('../../src/domain/banner-form'),
      ]);
      return { ...admin, ...home, ...topbar, ...form, ...bform };
    };
    let uploadDir = '';
    const labels = { discount: (p: number) => `-${p}%`, isNew: 'new', limitedStock: 'few' };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const l3 = (ro: string, hu = '', en = '') => ({ ro, hu, en });
    const createdBlocks: string[] = [];
    const usp = async (m: Awaited<ReturnType<typeof load>>, titles: [string, string, string]) => {
      const id = await m.createBlock(await adminId(), 'usp');
      expect(id).not.toBeNull();
      createdBlocks.push(id!);
      const form = m.emptyBlockForm('usp');
      form.items = [{ icon: 'truck', title: l3(...titles), text: l3('Text ro', '', 'Text en') }];
      const r = await m.saveBlock(await adminId(), id!, form);
      expect(r.ok).toBe(true);
      return id!;
    };
    afterAll(async () => {
      await prisma.homepageBlock.deleteMany({ where: { id: { in: createdBlocks } } });
      await prisma.topbarMessage.deleteMany({});
      if (uploadDir) {
        const { rm } = await import('node:fs/promises');
        await rm(uploadDir, { recursive: true, force: true });
      }
    });

    it('a new block starts disabled; saving makes it appear on the homepage', async () => {
      const m = await load();
      const id = await m.createBlock(await adminId(), 'usp');
      createdBlocks.push(id!);
      const before = await m.loadHome('ro', labels);
      expect(before.some((b) => b.id === id)).toBe(false);
      const form = m.emptyBlockForm('usp');
      form.items = [{ icon: 'wallet', title: l3('Plată sigură'), text: l3('Card sau ramburs') }];
      expect((await m.saveBlock(await adminId(), id!, form)).ok).toBe(true);
      const after = await m.loadHome('ro', labels);
      const block = after.find((b) => b.id === id);
      expect(block).toMatchObject({
        type: 'usp',
        items: [{ icon: 'wallet', title: 'Plată sigură', text: 'Card sau ramburs' }],
      });
      expect(await m.createBlock(await adminId(), 'nope')).toBeNull();
    });

    it('validates before saving and reports error paths', async () => {
      const m = await load();
      const id = createdBlocks[0]!;
      const form = m.emptyBlockForm('usp');
      form.items = [{ icon: 'truck', title: l3(''), text: l3('x') }];
      const r = await m.saveBlock(await adminId(), id, form);
      expect(r).toMatchObject({ ok: false, errors: { 'items.0.title.ro': 'required' } });
      expect(await m.saveBlock(await adminId(), 'missing', form)).toMatchObject({
        ok: false,
        code: 'not_found',
      });
    });

    it('falls back to Romanian per field, not per record', async () => {
      const m = await load();
      const id = await usp(m, ['Livrare', 'Szállítás', '']);
      const hu = (await m.loadHome('hu', labels)).find((b) => b.id === id);
      const en = (await m.loadHome('en', labels)).find((b) => b.id === id);
      expect(hu).toMatchObject({ items: [{ title: 'Szállítás', text: 'Text ro' }] });
      expect(en).toMatchObject({ items: [{ title: 'Livrare', text: 'Text en' }] });
    });

    it('schedule and the enabled switch hide a block; ended blocks are reported', async () => {
      const m = await load();
      const id = createdBlocks.at(-1)!;
      const now = new Date();
      const row = async () => (await m.listBlocks(now)).find((b) => b.id === id)!;
      expect((await row()).status).toBe('active');
      await prisma.homepageBlock.update({
        where: { id },
        data: { endsAt: new Date(now.getTime() - 3600_000) },
      });
      expect((await row()).status).toBe('ended');
      expect((await m.loadHome('ro', labels, now)).some((b) => b.id === id)).toBe(false);
      await prisma.homepageBlock.update({
        where: { id },
        data: { endsAt: null, startsAt: new Date(now.getTime() + 3600_000) },
      });
      expect((await row()).status).toBe('scheduled');
      await prisma.homepageBlock.update({ where: { id }, data: { startsAt: null } });
      await m.setBlockEnabled(await adminId(), id, false);
      expect((await row()).status).toBe('disabled');
      expect((await m.loadHome('ro', labels)).some((b) => b.id === id)).toBe(false);
      await m.setBlockEnabled(await adminId(), id, true);
      expect((await m.loadHome('ro', labels)).some((b) => b.id === id)).toBe(true);
    });

    it('moves blocks up and down and the homepage follows the order', async () => {
      const m = await load();
      const [a, b] = createdBlocks.slice(-2) as [string, string];
      const order = async () => (await m.loadHome('ro', labels)).map((x) => x.id);
      const ia = (await order()).indexOf(a);
      const ib = (await order()).indexOf(b);
      expect(ia).toBeLessThan(ib);
      await m.moveBlock(await adminId(), b, 'up');
      expect((await order()).indexOf(b)).toBeLessThan((await order()).indexOf(a));
      await m.moveBlock(await adminId(), b, 'down');
      expect((await order()).indexOf(a)).toBeLessThan((await order()).indexOf(b));
      const ids = (await m.listBlocks()).map((x) => x.id);
      await m.moveBlock(await adminId(), ids[0]!, 'up'); // no-op at the top
      expect((await m.listBlocks()).map((x) => x.id)).toEqual(ids);
    });

    it('deletes a block with its translations', async () => {
      const m = await load();
      const id = createdBlocks.pop()!;
      expect(await m.deleteBlock(await adminId(), id)).toBe(true);
      expect(await prisma.homepageBlockTranslation.count({ where: { blockId: id } })).toBe(0);
      expect(await m.deleteBlock(await adminId(), id)).toBe(false);
    });

    it('banners: create with an image, reject non-images, reorder, delete', async () => {
      const m = await load();
      const hero = await prisma.homepageBlock.findFirstOrThrow({ where: { type: 'hero' } });
      const png = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0,
      ]);
      const input = m.emptyBannerForm();
      input.title = l3('Banner de test', 'Teszt banner');
      input.linkTo = 'route:/promotions';
      const bad = await m.saveBanner(
        await adminId(),
        null,
        hero.id,
        input,
        { bytes: new Uint8Array([1, 2, 3]) },
        false,
      );
      expect(bad).toMatchObject({ ok: false, errors: { image: 'not_image' } });
      const ok = await m.saveBanner(await adminId(), null, hero.id, input, { bytes: png }, false);
      expect(ok.ok).toBe(true);
      if (!ok.ok) return;
      const rows = await m.listBanners(hero.id);
      const mine = rows.find((r) => r.id === ok.id)!;
      expect(mine.imageUrl).toMatch(/banners/);
      expect(mine.title).toBe('Banner de test');
      const hu = (await m.loadHome('hu', labels)).find((b) => b.id === hero.id);
      expect(hu).toMatchObject({
        slides: expect.arrayContaining([
          expect.objectContaining({ id: ok.id, title: 'Teszt banner' }),
        ]),
      });
      const en = (await m.loadHome('en', labels)).find((b) => b.id === hero.id);
      expect(en).toMatchObject({
        slides: expect.arrayContaining([
          expect.objectContaining({ id: ok.id, title: 'Banner de test' }),
        ]),
      });
      // removing the image clears the URL
      const edit = await m.getBanner(ok.id);
      expect(edit?.form.title.hu).toBe('Teszt banner');
      await m.saveBanner(await adminId(), ok.id, hero.id, edit!.form, null, true);
      expect((await m.getBanner(ok.id))?.imageUrl).toBeNull();
      const before = (await m.listBanners(hero.id)).map((r) => r.id);
      await m.moveBanner(await adminId(), ok.id, 'up');
      const after = (await m.listBanners(hero.id)).map((r) => r.id);
      expect(after.length).toBe(before.length);
      expect(await m.deleteBanner(await adminId(), ok.id)).toBe(hero.id);
      expect((await m.listBanners(hero.id)).some((r) => r.id === ok.id)).toBe(false);
    });

    it('topbar: shows the admin lines (per language), honours the schedule, falls back to defaults', async () => {
      const m = await load();
      await prisma.topbarMessage.deleteMany({});
      expect(await m.loadTopbarTexts('ro')).toEqual([]);
      const base = m.emptyTopbarForm();
      const a = await m.saveTopbar(await adminId(), null, { ...base, text: l3('Salut', 'Szia') });
      expect(a.ok).toBe(true);
      const future = await m.saveTopbar(await adminId(), null, {
        ...base,
        text: l3('Mai târziu'),
        startsAt: '2099-01-01T10:00',
      });
      expect(future.ok).toBe(true);
      const off = await m.saveTopbar(await adminId(), null, {
        ...base,
        text: l3('Oprit'),
        enabled: false,
      });
      expect(off.ok).toBe(true);
      expect(await m.loadTopbarTexts('ro')).toEqual(['Salut']);
      expect(await m.loadTopbarTexts('hu')).toEqual(['Szia']);
      expect(await m.loadTopbarTexts('en')).toEqual(['Salut']);
      expect(await m.saveTopbar(await adminId(), null, { ...base, text: l3('') })).toMatchObject({
        ok: false,
        errors: { 'text.ro': 'required' },
      });
      const rows = await m.listTopbar();
      expect(rows.map((r) => r.status)).toEqual(['active', 'scheduled', 'disabled']);
      if (a.ok) {
        await m.moveTopbar(await adminId(), a.id, 'down');
        expect((await m.listTopbar())[0]!.id).not.toBe(a.id);
        expect(await m.deleteTopbar(await adminId(), a.id)).toBe(true);
      }
      expect(await m.loadTopbarTexts('ro')).toEqual([]);
    });
  });

  describe('loyalty program (S2.5)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [acc, cart, order, loyalty, orders, admin, sched] = await Promise.all([
        import('../../src/server/account/customer'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/loyalty'),
        import('../../src/server/admin/orders'),
        import('../../src/server/admin/loyalty'),
        import('../../src/domain/loyalty'),
      ]);
      return { ...acc, ...cart, ...order, ...loyalty, ...orders, ...admin, ...sched };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const customers: string[] = [];
    const newCustomer = async (tag: string) => {
      const m = await load();
      const r = await m.registerCustomer({
        data: {
          email: `loy-${RUN}-${tag}@example.ro`,
          password: 'correct horse battery',
          firstName: 'Lia',
          lastName: 'Pop',
        },
        locale: 'ro',
        consentText: 'x',
      });
      if (!r.ok) throw new Error(r.code);
      customers.push(r.id);
      return r.id;
    };
    const ledger = (customerId: string) =>
      prisma.loyaltyLedgerEntry.findMany({
        where: { account: { customerId } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    const cartFor = async (customerId: string | null, skuCode: string, qty: number, points = 0) => {
      const m = await load();
      const token = m.newCartToken();
      const p = await prisma.product.findFirstOrThrow({ where: { sku: skuCode } });
      await m.addToCart(token, 'ro', p.id, qty);
      await prisma.cart.update({ where: { token }, data: { customerId, pointsToRedeem: points } });
      return token;
    };
    const place = async (customerId: string | null, token: string) => {
      const m = await load();
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        data: {
          firstName: 'Lia',
          lastName: 'Pop',
          phone: '+40721234567',
          email: `loy-${RUN}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Memorandumului 10',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
        vatNote: '',
        customerId,
      });
      if (!r.ok) throw new Error(r.code);
      return prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
    };
    /** Gives a customer spendable points the way a delivered order would (released long ago). */
    const grant = async (customerId: string, points: number, daysAgo = 30) => {
      const account = await prisma.loyaltyAccount.upsert({
        where: { customerId },
        update: {},
        create: { customerId },
      });
      await prisma.loyaltyLedgerEntry.create({
        data: {
          accountId: account.id,
          type: 'EARN_AVAILABLE',
          points,
          availableAt: new Date(Date.now() - daysAgo * 86_400_000),
          createdAt: new Date(Date.now() - (daysAgo + 14) * 86_400_000),
        },
      });
    };
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { customerId: { in: customers } } });
      await prisma.customer.deleteMany({ where: { id: { in: customers } } });
      await prisma.setting.upsert({
        where: { key: 'loyalty.registrationBonus' },
        update: { value: 0 },
        create: { key: 'loyalty.registrationBonus', value: 0 },
      });
    });

    it('an order of a signed-in customer earns pending points; a guest order earns none', async () => {
      const m = await load();
      const id = await newCustomer('earn');
      const order = await place(id, await cartFor(id, 'PPB088-ALB-S', 1));
      expect(order.pointsEarned).toBe(Math.floor((order.totalBani * 200) / 100_000));
      const rows = await ledger(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        type: 'EARN_PENDING',
        points: order.pointsEarned,
        orderId: order.id,
      });
      expect((await m.getBalance(id)).state).toMatchObject({
        pending: order.pointsEarned,
        available: 0,
      });
      const guest = await place(null, await cartFor(null, 'PPB088-ALB-S', 1));
      expect(guest.pointsEarned).toBe(0);
    });

    it('points become available only 14 days after delivery', async () => {
      const m = await load();
      const id = await newCustomer('release');
      const order = await place(id, await cartFor(id, 'PPB088-ALB-S', 1));
      const now = new Date();
      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'DELIVERED', deliveredAt: now },
      });
      await prisma.$transaction((tx) => m.onOrderDelivered(tx, order.id, now));
      const [entry] = await ledger(id);
      expect(entry!.availableAt!.getTime() - now.getTime()).toBe(14 * 86_400_000);
      expect((await m.getBalance(id, now)).state).toMatchObject({
        available: 0,
        pending: order.pointsEarned,
      });
      const later = new Date(now.getTime() + 15 * 86_400_000);
      expect((await m.getBalance(id, later)).state).toMatchObject({
        available: order.pointsEarned,
        pending: 0,
      });
      expect(await m.releaseDueEarnings(later)).toBeGreaterThanOrEqual(1);
      expect((await ledger(id))[0]!.type).toBe('EARN_AVAILABLE');
      expect((await m.getBalance(id, later)).state.available).toBe(order.pointsEarned);
    });

    it('redeeming points lowers the total, snapshots the order and spends the points', async () => {
      const m = await load();
      const id = await newCustomer('redeem');
      await grant(id, 500);
      const view = await m.getCartView(await cartFor(id, 'PPB088-ALB-S', 1, 300), 'ro');
      expect(view?.loyalty).toMatchObject({
        availablePoints: 500,
        appliedPoints: 300,
        signedIn: true,
      });
      expect(view?.totals.pointsDiscountBani).toBe(3000);
      const order = await place(id, await cartFor(id, 'PPB088-ALB-S', 1, 300));
      expect(order).toMatchObject({ pointsRedeemed: 300, pointsDiscountBani: 3000 });
      expect(order.totalBani).toBe(
        order.subtotalBani - 3000 + order.shippingBani + order.codFeeBani,
      );
      const rows = await ledger(id);
      expect(rows.find((r) => r.type === 'REDEEM')).toMatchObject({
        points: -300,
        orderId: order.id,
      });
      expect((await m.getBalance(id)).state.available).toBe(200);
    });

    it('a request above the balance or the cart share is limited, never over-spent', async () => {
      const m = await load();
      const id = await newCustomer('limit');
      await grant(id, 40); // below the 100-point minimum
      const view = await m.getCartView(await cartFor(id, 'PPB088-ALB-S', 1, 40), 'ro');
      expect(view?.loyalty).toMatchObject({ appliedPoints: 0, maxPoints: 0 });
      const order = await place(id, await cartFor(id, 'PPB088-ALB-S', 1, 40));
      expect(order.pointsRedeemed).toBe(0);
      const rich = await newCustomer('limit2');
      await grant(rich, 100_000);
      const big = await place(rich, await cartFor(rich, 'PPB088-ALB-S', 1, 100_000));
      // at most half of the goods: 349,99 lei -> 174,99 lei -> 1749 points
      expect(big.pointsRedeemed).toBe(Math.floor((big.subtotalBani * 0.5) / 10));
      expect(big.pointsDiscountBani).toBe(big.pointsRedeemed * 10);
    });

    it('two orders racing for the same points cannot both spend them', async () => {
      const m = await load();
      const id = await newCustomer('race');
      await grant(id, 1000);
      const tokens = await Promise.all([
        cartFor(id, 'PPB088-ALB-S', 1, 1000),
        cartFor(id, 'PPB088-ALB-S', 1, 1000),
      ]);
      const orders = await Promise.all(tokens.map((t) => place(id, t)));
      const spent = orders.reduce((s, o) => s + o.pointsRedeemed, 0);
      expect(spent).toBeLessThanOrEqual(1000);
      expect((await m.getBalance(id)).state.available).toBe(1000 - spent);
    });

    it('cancelling an order revokes what it earned and gives back what it spent', async () => {
      const m = await load();
      const id = await newCustomer('cancel');
      await grant(id, 500);
      const order = await place(id, await cartFor(id, 'PPB088-ALB-S', 1, 400));
      expect((await m.getBalance(id)).state).toMatchObject({
        available: 100,
        pending: order.pointsEarned,
      });
      expect(await m.changeOrderStatus(await adminId(), order.id, 'CANCELLED')).toMatchObject({
        ok: true,
      });
      expect((await m.getBalance(id)).state).toMatchObject({ available: 500, pending: 0 });
      const types = (await ledger(id)).map((r) => r.type);
      expect(types).toEqual(expect.arrayContaining(['REVERT', 'ADJUST', 'REDEEM']));
      // a second reversal changes nothing
      await prisma.$transaction((tx) => m.reverseOrderPoints(tx, order.id, 'again'));
      expect((await m.getBalance(id)).state.available).toBe(500);
    });

    it('points expire after their validity, once', async () => {
      const m = await load();
      const id = await newCustomer('expire');
      const account = await prisma.loyaltyAccount.create({ data: { customerId: id } });
      const now = new Date();
      await prisma.loyaltyLedgerEntry.createMany({
        data: [
          {
            accountId: account.id,
            type: 'EARN_AVAILABLE',
            points: 120,
            availableAt: new Date(now.getTime() - 400 * 86_400_000),
            expiresAt: new Date(now.getTime() - 35 * 86_400_000),
            createdAt: new Date(now.getTime() - 410 * 86_400_000),
          },
          {
            accountId: account.id,
            type: 'EARN_AVAILABLE',
            points: 80,
            availableAt: new Date(now.getTime() - 10 * 86_400_000),
            expiresAt: new Date(now.getTime() + 355 * 86_400_000),
            createdAt: new Date(now.getTime() - 20 * 86_400_000),
          },
        ],
      });
      expect((await m.getBalance(id, now)).state).toMatchObject({
        available: 80,
        expiredUnrecorded: 120,
      });
      const r = await m.expireDuePoints(now);
      expect(r.points).toBeGreaterThanOrEqual(120);
      const exp = (await ledger(id)).filter((e) => e.type === 'EXPIRE');
      expect(exp).toHaveLength(1);
      expect(exp[0]!.points).toBe(-120);
      expect((await m.getBalance(id, now)).state).toMatchObject({
        available: 80,
        expiredUnrecorded: 0,
      });
      await m.expireDuePoints(now);
      expect((await ledger(id)).filter((e) => e.type === 'EXPIRE')).toHaveLength(1);
    });

    it('manual adjustments need a reason, cannot overdraw and are audited', async () => {
      const m = await load();
      const id = await newCustomer('adjust');
      const admin = await adminId();
      expect(await m.adjustPoints(admin, id, 50, '')).toMatchObject({
        ok: false,
        code: 'reason_required',
      });
      expect(await m.adjustPoints(admin, id, 0, 'nothing')).toMatchObject({
        ok: false,
        code: 'invalid_points',
      });
      expect(await m.adjustPoints(admin, id, -10, 'too much')).toMatchObject({
        ok: false,
        code: 'exceeds_balance',
      });
      expect(await m.adjustPoints(admin, 'missing', 10, 'goodwill')).toMatchObject({
        ok: false,
        code: 'not_found',
      });
      expect(await m.adjustPoints(admin, id, 120, 'Goodwill gesture')).toEqual({ ok: true });
      expect(await m.adjustPoints(admin, id, -20, 'Correction')).toEqual({ ok: true });
      const rows = await ledger(id);
      expect(rows.map((r) => [r.type, r.points, r.reason, r.adminUserId])).toEqual([
        ['ADJUST', 120, 'Goodwill gesture', admin],
        ['ADJUST', -20, 'Correction', admin],
      ]);
      expect((await m.getBalance(id)).state.available).toBe(100);
      expect(
        await prisma.auditLog.count({ where: { action: 'loyalty.adjust', entityId: id } }),
      ).toBe(2);
    });

    it('the overview reports the open liability in RON and filters by name', async () => {
      const m = await load();
      const id = await newCustomer('overview');
      await grant(id, 250);
      const o = await m.loadOverview(`loy-${RUN}-overview`);
      expect(o.accounts).toHaveLength(1);
      expect(o.accounts[0]).toMatchObject({ customerId: id, available: 250 });
      const all = await m.loadOverview();
      expect(all.liability.valueBani).toBe(
        (all.liability.availablePoints + all.liability.pendingPoints) * 10,
      );
      expect(all.liability.availablePoints).toBeGreaterThanOrEqual(250);
    });

    it('a configured welcome bonus is granted once at registration', async () => {
      await prisma.setting.upsert({
        where: { key: 'loyalty.registrationBonus' },
        update: { value: 50 },
        create: { key: 'loyalty.registrationBonus', value: 50 },
      });
      const id = await newCustomer('bonus');
      const rows = await ledger(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ type: 'ADJUST', points: 50, reason: 'registration_bonus' });
      const m = await load();
      expect((await m.getBalance(id)).state.available).toBe(50);
    });

    it('the program switched off earns and offers nothing', async () => {
      const m = await load();
      await prisma.setting.update({ where: { key: 'loyalty.enabled' }, data: { value: false } });
      try {
        const id = await newCustomer('off');
        await grant(id, 500);
        const order = await place(id, await cartFor(id, 'PPB088-ALB-S', 1, 300));
        expect(order).toMatchObject({ pointsEarned: 0, pointsRedeemed: 0, pointsDiscountBani: 0 });
        expect(
          (await m.getCartView(await cartFor(id, 'PPB088-ALB-S', 1), 'ro'))?.loyalty,
        ).toBeNull();
      } finally {
        await prisma.setting.update({ where: { key: 'loyalty.enabled' }, data: { value: true } });
      }
    });
  });
  describe('newsletter (S2.6)', () => {
    const RUN = Date.now().toString(36);
    type Mail = { to: string; subject: string; text: string; html: string };
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [nl, mail, acc, cart, admin, dom] = await Promise.all([
        import('../../src/server/newsletter'),
        import('../../src/server/email/transport'),
        import('../../src/server/account/customer'),
        import('../../src/server/cart/cart'),
        import('../../src/server/admin/newsletter'),
        import('../../src/domain/newsletter'),
      ]);
      return { ...nl, ...mail, ...acc, ...cart, ...admin, ...dom };
    };
    const inbox = async () => {
      const m = await load();
      const sent: Mail[] = [];
      m.setEmailTransportForTests({
        kind: 'mock',
        send: async (mail) => {
          sent.push(mail as unknown as Mail);
          return { messageId: 'x' };
        },
      });
      return sent;
    };
    const mailFor = (sent: Mail[], to: string) => sent.filter((x) => x.to === to);
    const tokenOf = (mail: Mail) => /token=([\w%.-]+)/.exec(mail.text)![1]!;
    const addr = (tag: string) => `nl-${RUN}-${tag}@example.ro`;
    const subscribe = async (email: string) => {
      const m = await load();
      return m.requestSubscription({ email, locale: 'ro', source: 'footer' });
    };

    it('double opt-in: the request stays pending until the link is opened, then the consent is logged', async () => {
      const sent = await inbox();
      const m = await load();
      const email = addr('doi');
      expect(await subscribe(email)).toBe('sent');
      let row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
      expect(row).toMatchObject({ status: 'PENDING', source: 'footer', confirmedAt: null });
      const [mail] = mailFor(sent, email);
      expect(mail!.subject).toContain('Confirmă');
      const token = tokenOf(mail!);
      // the stored value is a hash, never the token itself
      expect(row.doubleOptInToken).not.toBe(token);
      expect(await m.confirmSubscription('definitely-not-a-valid-token-0000')).toBe('invalid');
      expect(await m.confirmSubscription(token)).toBe('ok');
      row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
      expect(row.status).toBe('ACTIVE');
      expect(row.confirmedAt).not.toBeNull();
      const log = await prisma.consentLog.findMany({
        where: { subject: email, kind: 'NEWSLETTER' },
      });
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ granted: true, locale: 'ro' });
      // opening the link again changes nothing
      expect(await m.confirmSubscription(token)).toBe('ok');
      expect(await prisma.consentLog.count({ where: { subject: email, kind: 'NEWSLETTER' } })).toBe(
        1,
      );
    });

    it('repeated requests send one mail; an active subscriber is told nothing new', async () => {
      const sent = await inbox();
      const m = await load();
      const email = addr('repeat');
      expect(await subscribe(email)).toBe('sent');
      expect(await subscribe(email)).toBe('skipped'); // throttled while pending
      expect(mailFor(sent, email)).toHaveLength(1);
      expect(await m.confirmSubscription(tokenOf(mailFor(sent, email)[0]!))).toBe('ok');
      expect(await subscribe(email)).toBe('skipped'); // already active
      expect(mailFor(sent, email)).toHaveLength(1);
      expect(await subscribe('not an address')).toBe('invalid');
    });

    it('an unconfirmed request expires after a week', async () => {
      const sent = await inbox();
      const m = await load();
      const email = addr('expired');
      await subscribe(email);
      const token = tokenOf(mailFor(sent, email)[0]!);
      expect(await m.confirmSubscription(token, new Date(Date.now() + 8 * 24 * 3600_000))).toBe(
        'expired',
      );
      expect(
        (await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status,
      ).toBe('PENDING');
    });

    it('the unsubscribe link works once or many times, rejects forgeries, and a new request restarts the flow', async () => {
      const sent = await inbox();
      const m = await load();
      const email = addr('unsub');
      await subscribe(email);
      await m.confirmSubscription(tokenOf(mailFor(sent, email)[0]!));
      const sub = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
      const good = m.unsubscribeToken(sub.id);
      expect(await m.unsubscribeByToken(`${sub.id}.forged`)).toBe('invalid');
      expect(await m.unsubscribeByToken('nonsense')).toBe('invalid');
      expect(await m.unsubscribeByToken(good)).toBe('ok');
      expect(await m.unsubscribeByToken(good)).toBe('ok');
      const after = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
      expect(after.status).toBe('UNSUBSCRIBED');
      expect(after.unsubscribedAt).not.toBeNull();
      const log = await prisma.consentLog.findMany({
        where: { subject: email, kind: 'NEWSLETTER' },
        orderBy: { createdAt: 'asc' },
      });
      expect(log.map((l) => l.granted)).toEqual([true, false]);
      expect(await subscribe(email)).toBe('sent');
      expect(mailFor(sent, email)).toHaveLength(2);
      expect(
        (await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status,
      ).toBe('PENDING');
    });

    it('the account setting follows the list in both directions', async () => {
      const sent = await inbox();
      const m = await load();
      const email = addr('account');
      const r = await m.registerCustomer({
        data: { email, password: 'correct horse battery', firstName: 'Lia', lastName: 'Pop' },
        locale: 'ro',
        consentText: 'x',
      });
      if (!r.ok) throw new Error(r.code);
      const profile = {
        firstName: 'Lia',
        lastName: 'Pop',
        phone: null,
        locale: 'ro' as const,
      };
      await m.updateProfile(r.id, { ...profile, newsletter: true });
      expect(mailFor(sent, email)).toHaveLength(1);
      await m.confirmSubscription(tokenOf(mailFor(sent, email)[0]!));
      expect(
        (await prisma.customer.findUniqueOrThrow({ where: { id: r.id } })).newsletterOptIn,
      ).toBe(true);
      await m.updateProfile(r.id, { ...profile, newsletter: false });
      expect(
        (await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status,
      ).toBe('UNSUBSCRIBED');
    });

    describe('abandoned cart reminder', () => {
      const cartFor = async (email: string, hoursIdle: number) => {
        const m = await load();
        const reg = await m.registerCustomer({
          data: { email, password: 'correct horse battery', firstName: 'Lia', lastName: 'Pop' },
          locale: 'ro',
          consentText: 'x',
        });
        if (!reg.ok) throw new Error(reg.code);
        const token = m.newCartToken();
        const p = await prisma.product.findFirstOrThrow({ where: { sku: 'PPB088-ALB-S' } });
        await m.addToCart(token, 'ro', p.id, 2);
        await prisma.cart.update({
          where: { token },
          data: { customerId: reg.id, updatedAt: new Date(Date.now() - hoursIdle * 3600_000) },
        });
        return { token, customerId: reg.id };
      };
      const activate = async (email: string, sent: Mail[]) => {
        const m = await load();
        await subscribe(email);
        await m.confirmSubscription(tokenOf(mailFor(sent, email)[0]!));
      };

      it('reminds a confirmed subscriber once, with the products and an unsubscribe link', async () => {
        const sent = await inbox();
        const m = await load();
        const email = addr('cart');
        const { token } = await cartFor(email, 30);
        await activate(email, sent);
        const before = (await prisma.cart.findUniqueOrThrow({ where: { token } })).updatedAt;
        expect((await m.runAbandonedCartPass()).sent).toBeGreaterThanOrEqual(1);
        const mails = mailFor(sent, email).filter((x) => x.subject.includes('coș'));
        expect(mails).toHaveLength(1);
        const mail = mails[0]!;
        expect(mail.text).toContain('× 2');
        expect(mail.text).toContain('/newsletter/dezabonare?token=');
        expect(mail.html).toContain('/cos');
        const cart = await prisma.cart.findUniqueOrThrow({ where: { token } });
        expect(cart.abandonedEmailSentAt).not.toBeNull();
        // sending the reminder is not a change of the cart
        expect(cart.updatedAt.getTime()).toBe(before.getTime());
        await m.runAbandonedCartPass();
        expect(mailFor(sent, email).filter((x) => x.subject.includes('coș'))).toHaveLength(1);
      });

      it('never reminds an unconfirmed address, a fresh cart, or when the reminder is off', async () => {
        const sent = await inbox();
        const m = await load();
        const pending = addr('cart-pending');
        await cartFor(pending, 30);
        await subscribe(pending); // not confirmed
        const fresh = addr('cart-fresh');
        await cartFor(fresh, 2);
        await activate(fresh, sent);
        await m.runAbandonedCartPass();
        expect(mailFor(sent, pending).filter((x) => x.subject.includes('coș'))).toHaveLength(0);
        expect(mailFor(sent, fresh).filter((x) => x.subject.includes('coș'))).toHaveLength(0);

        const off = addr('cart-off');
        await cartFor(off, 30);
        await activate(off, sent);
        await prisma.setting.upsert({
          where: { key: 'newsletter.abandonedCartHours' },
          update: { value: 0 },
          create: { key: 'newsletter.abandonedCartHours', value: 0 },
        });
        try {
          expect(await m.runAbandonedCartPass()).toEqual({ sent: 0 });
          expect(mailFor(sent, off).filter((x) => x.subject.includes('coș'))).toHaveLength(0);
        } finally {
          await prisma.setting.delete({ where: { key: 'newsletter.abandonedCartHours' } });
        }
      });

      it('two passes at once send the reminder once', async () => {
        const sent = await inbox();
        const m = await load();
        const email = addr('cart-race');
        await cartFor(email, 30);
        await activate(email, sent);
        await Promise.all([m.runAbandonedCartPass(), m.runAbandonedCartPass()]);
        expect(mailFor(sent, email).filter((x) => x.subject.includes('coș'))).toHaveLength(1);
      });
    });

    it('the admin list counts by status and exports a CSV (one status or all)', async () => {
      const sent = await inbox();
      const m = await load();
      const active = addr('export-active');
      await subscribe(active);
      await m.confirmSubscription(tokenOf(mailFor(sent, active)[0]!));
      await subscribe(addr('export-pending'));
      const list = await m.loadSubscribers(null, `nl-${RUN}-export`);
      expect(list.total).toBe(2);
      expect(list.counts.ACTIVE).toBeGreaterThanOrEqual(1);
      expect(
        (await m.loadSubscribers('ACTIVE', `nl-${RUN}-export`)).rows.map((r) => r.email),
      ).toEqual([active]);
      const csv = await m.exportSubscribersCsv('ACTIVE');
      expect(csv).toContain('email;status;locale;source;consent_at;confirmed_at;unsubscribed_at');
      expect(csv).toContain(`${active};ACTIVE;ro;footer;`);
      expect(csv).not.toContain(addr('export-pending'));
      expect(await m.exportSubscribersCsv(null)).toContain(addr('export-pending'));
    });

    it('saving the settings is audited and read back', async () => {
      const m = await load();
      const admin = await prisma.adminUser.findFirstOrThrow();
      try {
        await m.saveNewsletterSettings(admin.id, { abandonedCartHours: 48 });
        expect((await m.loadNewsletterConfig()).abandonedCartHours).toBe(48);
        expect(
          await prisma.auditLog.count({ where: { action: 'newsletter.settings' } }),
        ).toBeGreaterThan(0);
      } finally {
        await prisma.setting.deleteMany({ where: { key: 'newsletter.abandonedCartHours' } });
      }
    });
  });
  describe('reviews (S2.7)', () => {
    const RUN = Date.now().toString(36);
    type Mail = { to: string; subject: string; text: string; html: string };
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [rv, acc, cart, order, mail, loyalty, dom] = await Promise.all([
        import('../../src/server/reviews'),
        import('../../src/server/account/customer'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/email/transport'),
        import('../../src/server/loyalty'),
        import('../../src/domain/review'),
      ]);
      return { ...rv, ...acc, ...cart, ...order, ...mail, ...loyalty, ...dom };
    };
    const inbox = async () => {
      const m = await load();
      const sent: Mail[] = [];
      m.setEmailTransportForTests({
        kind: 'mock',
        send: async (mail) => {
          sent.push(mail as unknown as Mail);
          return { messageId: 'x' };
        },
      });
      return sent;
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const customers: string[] = [];
    const orders: string[] = [];
    const newCustomer = async (tag: string) => {
      const m = await load();
      const r = await m.registerCustomer({
        data: {
          email: `rev-${RUN}-${tag}@example.ro`,
          password: 'correct horse battery',
          firstName: 'Lia',
          lastName: 'Pop',
        },
        locale: 'ro',
        consentText: 'x',
      });
      if (!r.ok) throw new Error(r.code);
      customers.push(r.id);
      return r.id;
    };
    /** An order of one trolley, optionally of a customer, left in the given state. */
    const orderWith = async (
      tag: string,
      customerId: string | null,
      status: 'COD_PENDING' | 'DELIVERED',
      deliveredDaysAgo = 8,
    ) => {
      const m = await load();
      const token = m.newCartToken();
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'PPB088-ALB-S' } });
      await m.addToCart(token, 'ro', p.id, 1);
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        data: {
          firstName: 'Lia',
          lastName: 'Pop',
          phone: '+40721234567',
          email: `rev-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Memorandumului 10',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
        vatNote: '',
        customerId,
      });
      if (!r.ok) throw new Error(r.code);
      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId: r.publicId },
        include: { items: true },
      });
      orders.push(order.id);
      if (status === 'DELIVERED')
        await prisma.order.update({
          where: { id: order.id },
          data: {
            status: 'DELIVERED',
            deliveredAt: new Date(Date.now() - deliveredDaysAgo * 86_400_000),
          },
        });
      return { order, item: order.items[0]! };
    };
    const input = (over: Partial<{ rating: number; body: string }> = {}) => ({
      rating: 5,
      title: 'Great',
      body: 'Sturdy, light and lovely colour.',
      authorName: 'Lia Pop',
      ...over,
    });
    afterAll(async () => {
      await prisma.review.deleteMany({ where: { orderItem: { orderId: { in: orders } } } });
      await prisma.order.deleteMany({ where: { id: { in: orders } } });
      await prisma.customer.deleteMany({ where: { id: { in: customers } } });
      await prisma.setting.deleteMany({
        where: { key: { in: ['reviews.bonusPoints', 'reviews.requestDelayDays'] } },
      });
    });

    it('only a delivered purchase can be reviewed, with a genuine link, once per line', async () => {
      const m = await load();
      const { item } = await orderWith('once', null, 'DELIVERED');
      const token = m.reviewToken(item.id);
      expect(
        await m.submitReview({ token: `${item.id}.forged`, input: input(), locale: 'ro' }),
      ).toEqual({
        ok: false,
        code: 'invalid_token',
      });
      expect(await m.submitReview({ token: 'nope', input: input(), locale: 'ro' })).toMatchObject({
        code: 'invalid_token',
      });
      const bad = await m.submitReview({ token, input: input({ rating: 9 }), locale: 'ro' });
      expect(bad).toMatchObject({ ok: false, code: 'validation', errors: { rating: 'invalid' } });
      expect(await m.submitReview({ token, input: input(), locale: 'ro' })).toEqual({ ok: true });
      expect(await m.submitReview({ token, input: input(), locale: 'ro' })).toEqual({
        ok: false,
        code: 'already_reviewed',
      });
      const row = await prisma.review.findFirstOrThrow({ where: { orderItemId: item.id } });
      // pending until a moderator decides, and bound to the purchase and product
      expect(row).toMatchObject({ status: 'PENDING', rating: 5, customerId: null });
      expect(row.productId).toBe(item.productId);
      expect(await m.loadReviewTarget(token)).toMatchObject({
        ok: false,
        code: 'already_reviewed',
      });
    });

    it('an order that has not arrived cannot be reviewed', async () => {
      const m = await load();
      const { item } = await orderWith('early', null, 'COD_PENDING');
      expect(await m.loadReviewTarget(m.reviewToken(item.id))).toEqual({
        ok: false,
        code: 'not_delivered',
      });
      expect(
        await m.submitReview({ token: m.reviewToken(item.id), input: input(), locale: 'ro' }),
      ).toMatchObject({
        code: 'not_delivered',
      });
    });

    it('moderation decides what the shop shows; the summary counts approved reviews only', async () => {
      const m = await load();
      const { item } = await orderWith('mod', null, 'DELIVERED');
      await m.submitReview({
        token: m.reviewToken(item.id),
        input: input({ rating: 4 }),
        locale: 'ro',
      });
      const review = await prisma.review.findFirstOrThrow({ where: { orderItemId: item.id } });
      const before = await m.loadProductReviews(item.productId!);
      expect(before.reviews.find((r) => r.id === review.id)).toBeUndefined();
      expect(await m.moderateReview(await adminId(), review.id, 'PENDING')).toEqual({
        ok: false,
        code: 'no_change',
      });
      expect(await m.moderateReview(await adminId(), review.id, 'APPROVED')).toEqual({
        ok: true,
        bonus: 0,
      });
      const after = await m.loadProductReviews(item.productId!);
      const shown = after.reviews.find((r) => r.id === review.id)!;
      expect(shown.author).toBe('Lia P.');
      expect(after.summary.count).toBe(before.summary.count + 1);
      expect((await m.loadCardRatings([item.productId!])).get(item.productId!)!.count).toBe(
        after.summary.count,
      );
      expect(await m.replyToReview(await adminId(), review.id, 'Thank you!')).toEqual({ ok: true });
      expect(
        (await m.loadProductReviews(item.productId!)).reviews.find((r) => r.id === review.id)!
          .reply,
      ).toBe('Thank you!');
      expect(await m.moderateReview(await adminId(), review.id, 'REJECTED')).toMatchObject({
        ok: true,
      });
      expect(
        (await m.loadProductReviews(item.productId!)).reviews.find((r) => r.id === review.id),
      ).toBeUndefined();
      const actions = (
        await prisma.auditLog.findMany({ where: { entityId: review.id }, select: { action: true } })
      ).map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining(['review.approve', 'review.reject', 'review.reply']),
      );
      expect(await m.replyToReview(await adminId(), review.id, 'x'.repeat(1001))).toEqual({
        ok: false,
        code: 'too_long',
      });
    });

    it('the loyalty bonus is granted once, on the first approval, to a signed-in customer only', async () => {
      const m = await load();
      await prisma.setting.upsert({
        where: { key: 'reviews.bonusPoints' },
        update: { value: 30 },
        create: { key: 'reviews.bonusPoints', value: 30 },
      });
      const customerId = await newCustomer('bonus');
      const { item } = await orderWith('bonus', customerId, 'DELIVERED');
      await m.submitReview({ token: m.reviewToken(item.id), input: input(), locale: 'ro' });
      const review = await prisma.review.findFirstOrThrow({ where: { orderItemId: item.id } });
      expect(review.customerId).toBe(customerId);
      const admin = await adminId();
      expect(await m.moderateReview(admin, review.id, 'APPROVED')).toEqual({ ok: true, bonus: 30 });
      await m.moderateReview(admin, review.id, 'REJECTED');
      expect(await m.moderateReview(admin, review.id, 'APPROVED')).toEqual({ ok: true, bonus: 0 });
      const entries = await prisma.loyaltyLedgerEntry.findMany({
        where: { account: { customerId }, reason: 'review_bonus' },
      });
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ type: 'ADJUST', points: 30 });
      // a guest's review earns nothing
      const guest = await orderWith('bonus-guest', null, 'DELIVERED');
      await m.submitReview({ token: m.reviewToken(guest.item.id), input: input(), locale: 'ro' });
      const g = await prisma.review.findFirstOrThrow({ where: { orderItemId: guest.item.id } });
      expect(await m.moderateReview(admin, g.id, 'APPROVED')).toEqual({ ok: true, bonus: 0 });
    });

    it('the request mail goes out once, 7 days after delivery, with a link per unreviewed product', async () => {
      const sent = await inbox();
      const m = await load();
      await orderWith('req-fresh', null, 'DELIVERED', 3);
      const due = await orderWith('req-due', null, 'DELIVERED', 8);
      await orderWith('req-old', null, 'DELIVERED', 70);
      const r = await m.runReviewRequestPass();
      expect(r.sent).toBeGreaterThanOrEqual(1);
      const mails = (e: string) => sent.filter((x) => x.to === `rev-${RUN}-${e}@example.ro`);
      expect(mails('req-due')).toHaveLength(1);
      expect(mails('req-fresh')).toHaveLength(0);
      expect(mails('req-old')).toHaveLength(0);
      const mail = mails('req-due')[0]!;
      expect(mail.subject).toContain('recenzie');
      const link = /(https?:\/\/\S+\/recenzie\?token=\S+)/.exec(mail.text)![1]!;
      const token = decodeURIComponent(link.split('token=')[1]!);
      expect(token.startsWith(due.item.id)).toBe(true);
      expect(await m.loadReviewTarget(token)).toMatchObject({ ok: true, name: due.item.name });
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: due.order.id } })).reviewRequestSentAt,
      ).not.toBeNull();
      await Promise.all([m.runReviewRequestPass(), m.runReviewRequestPass()]);
      expect(mails('req-due')).toHaveLength(1);
      // the fresh order becomes due later
      expect(
        (await m.runReviewRequestPass(new Date(Date.now() + 5 * 86_400_000))).sent,
      ).toBeGreaterThanOrEqual(1);
      expect(mails('req-fresh')).toHaveLength(1);
    });

    it('a request is not sent when switched off or when everything is reviewed already', async () => {
      const sent = await inbox();
      const m = await load();
      const reviewed = await orderWith('req-done', null, 'DELIVERED', 9);
      await m.submitReview({
        token: m.reviewToken(reviewed.item.id),
        input: input(),
        locale: 'ro',
      });
      await m.runReviewRequestPass();
      expect(sent.filter((x) => x.to === `rev-${RUN}-req-done@example.ro`)).toHaveLength(0);
      await prisma.setting.upsert({
        where: { key: 'reviews.requestDelayDays' },
        update: { value: 0 },
        create: { key: 'reviews.requestDelayDays', value: 0 },
      });
      try {
        const off = await orderWith('req-off', null, 'DELIVERED', 9);
        expect(await m.runReviewRequestPass()).toEqual({ sent: 0 });
        expect(
          (await prisma.order.findUniqueOrThrow({ where: { id: off.order.id } }))
            .reviewRequestSentAt,
        ).toBeNull();
      } finally {
        await prisma.setting.delete({ where: { key: 'reviews.requestDelayDays' } });
      }
    });

    it('the settings are saved, audited and read back', async () => {
      const m = await load();
      await m.saveReviewSettings(await adminId(), { requestDelayDays: 3, bonusPoints: 15 });
      expect(await m.loadReviewConfig()).toEqual({ requestDelayDays: 3, bonusPoints: 15 });
      expect(await prisma.auditLog.count({ where: { action: 'review.settings' } })).toBeGreaterThan(
        0,
      );
      await prisma.setting.deleteMany({
        where: { key: { in: ['reviews.bonusPoints', 'reviews.requestDelayDays'] } },
      });
    });
  });

  describe('product feeds (S2.8)', () => {
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [feeds, dom, xml] = await Promise.all([
        import('../../src/server/feeds'),
        import('../../src/domain/feeds'),
        import('fast-xml-parser'),
      ]);
      return { ...feeds, ...dom, ...xml };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;

    it('the key is created once, checked in constant time and regenerated with an audit entry', async () => {
      const m = await load();
      const token = await m.getFeedToken();
      expect(token.length).toBeGreaterThanOrEqual(32);
      expect(await m.getFeedToken()).toBe(token);
      expect(await m.isValidFeedToken(token)).toBe(true);
      expect(await m.isValidFeedToken(token.slice(0, -1))).toBe(false);
      expect(await m.isValidFeedToken('')).toBe(false);
      expect(await m.isValidFeedToken(null)).toBe(false);
      await m.regenerateFeedToken(await adminId());
      const next = await m.getFeedToken();
      expect(next).not.toBe(token);
      expect(await m.isValidFeedToken(token)).toBe(false);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'feeds.token.regenerate' },
        orderBy: { createdAt: 'desc' },
      });
      expect(JSON.stringify(audit)).not.toContain(next);
    });

    it('lists active products with absolute links and images', async () => {
      const m = await load();
      const ro = await m.loadFeedProducts('ro');
      expect(ro.length).toBeGreaterThan(5);
      const active = await prisma.product.count({ where: { status: 'ACTIVE' } });
      expect(ro.length).toBeLessThanOrEqual(active);
      for (const p of ro) {
        expect(p.url).toMatch(/^https?:\/\//);
        expect(p.imageUrls.every((u) => /^https?:\/\//.test(u))).toBe(true);
        expect(Number.isInteger(p.priceBani)).toBe(true);
        expect(p.categories.length).toBeGreaterThan(0);
      }
      // another language lists only products with their own text
      const hu = await m.loadFeedProducts('hu');
      expect(hu.length).toBeLessThanOrEqual(ro.length);
      const translated = new Set(
        (
          await prisma.productTranslation.findMany({
            where: { locale: 'hu', name: { not: '' } },
            select: { productId: true },
          })
        ).map((t) => t.productId),
      );
      expect(hu.every((p) => translated.has(p.id))).toBe(true);
    });

    it('shows the promotion price next to the regular one, and stock decides the availability', async () => {
      const m = await load();
      const product = (await prisma.product.findMany({ where: { status: 'ACTIVE' } })).find(
        (p) => p.supplierStock - p.stockBuffer > 0,
      )!;
      expect(product).toBeDefined();
      const promo = await prisma.promotion.create({
        data: {
          type: 'PERCENT',
          value: 2000,
          startsAt: new Date(Date.now() - 3_600_000),
          targets: { create: { productId: product.id } },
          translations: { create: { locale: 'ro', name: 'Feed test' } },
        },
      });
      try {
        const found = (await m.loadFeedProducts('ro')).find((p) => p.id === product.id)!;
        expect(found.priceBani).toBe(product.priceBani);
        expect(found.salePriceBani).toBe(Math.round(product.priceBani * 0.8));
        expect(found.availability).toBe('in_stock');
      } finally {
        await prisma.promotion.delete({ where: { id: promo.id } });
      }
      await prisma.product.update({ where: { id: product.id }, data: { supplierStock: 0 } });
      try {
        const found = (await m.loadFeedProducts('ro')).find((p) => p.id === product.id);
        // sold-out products stay listed as out of stock unless the product is set to hide
        if (product.outOfStockBehavior === 'HIDE') expect(found).toBeUndefined();
        else expect(found?.availability).toBe('out_of_stock');
      } finally {
        await prisma.product.update({
          where: { id: product.id },
          data: { supplierStock: product.supplierStock },
        });
      }
    });

    it('renders well-formed feeds, skips incomplete products and records the fetch', async () => {
      const m = await load();
      const product = await prisma.product.findFirstOrThrow({ where: { status: 'ACTIVE' } });
      const images = await prisma.productImage.findMany({ where: { productId: product.id } });
      const published = async () => {
        const xml = await m.renderFeedFor('google', 'ro');
        expect(m.XMLValidator.validate(xml)).toBe(true);
        return xml;
      };
      expect(await published()).toContain(`<g:id>${product.sku}</g:id>`);
      await prisma.productImage.deleteMany({ where: { productId: product.id } });
      try {
        expect(await published()).not.toContain(`<g:id>${product.sku}</g:id>`);
        const overview = await m.loadFeedOverview();
        const entry = overview.languages.ro.problems.find((p) => p.sku === product.sku);
        expect(entry?.issues).toContain('no_image');
      } finally {
        await prisma.productImage.createMany({
          data: images.map(({ id, productId, url: u, position, isOgImage }) => ({
            id,
            productId,
            url: u,
            position,
            isOgImage,
          })),
        });
      }
      const csv = await m.renderFeedFor('meta', 'ro');
      expect(csv.split(/\r?\n/)[0]).toBe([...m.META_COLUMNS].join(','));
      expect((await m.loadLastFetches()).google.ro).toBeInstanceOf(Date);
    });

    it('a feed can be switched off and on again, with an audit entry', async () => {
      const m = await load();
      expect((await m.loadFeedSwitches()).compari).toBe(true);
      await m.setFeedEnabled(await adminId(), 'compari', false);
      expect((await m.loadFeedSwitches()).compari).toBe(false);
      await m.setFeedEnabled(await adminId(), 'compari', true);
      expect((await m.loadFeedSwitches()).compari).toBe(true);
      expect(
        await prisma.auditLog.count({ where: { action: 'feeds.toggle' } }),
      ).toBeGreaterThanOrEqual(2);
    });
  });

  describe('returns and customers (S2.9)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      const [rm, cu, acc, cart, order, loyalty] = await Promise.all([
        import('../../src/server/admin/returns'),
        import('../../src/server/admin/customers'),
        import('../../src/server/account/customer'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/loyalty'),
      ]);
      return { ...rm, ...cu, ...acc, ...cart, ...order, ...loyalty };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const customers: string[] = [];
    const orders: string[] = [];
    const newCustomer = async (tag: string) => {
      const m = await load();
      const r = await m.registerCustomer({
        data: {
          email: `rma-${RUN}-${tag}@example.ro`,
          password: 'correct horse battery',
          firstName: 'Ana',
          lastName: 'Rma',
        },
        locale: 'ro',
        consentText: 'x',
      });
      if (!r.ok) throw new Error(r.code);
      customers.push(r.id);
      return r.id;
    };
    /** A delivered order of `qty` trolleys, of a customer, paid by card or on delivery. */
    const delivered = async (
      tag: string,
      customerId: string | null,
      method: 'COD' | 'CARD',
      qty = 2,
    ) => {
      const m = await load();
      const token = m.newCartToken();
      const p = await prisma.product.findFirstOrThrow({ where: { sku: 'PPB088-ALB-S' } });
      await m.addToCart(token, 'ro', p.id, qty);
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        data: {
          firstName: 'Ana',
          lastName: 'Rma',
          phone: '+40721234567',
          email: `rma-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Memorandumului 10',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: method,
          termsAccepted: true,
          newsletter: false,
        },
        vatNote: '',
        customerId,
        cardEnabled: method === 'CARD',
      });
      if (!r.ok) throw new Error(r.code);
      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId: r.publicId },
        include: { items: true },
      });
      orders.push(order.id);
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: 'DELIVERED',
          deliveredAt: new Date(),
          ...(method === 'CARD'
            ? { paymentStatus: 'PAID', stripePaymentIntentId: `pi_mock_${order.id}` }
            : {}),
        },
      });
      // card points are earned when the payment arrives
      if (method === 'CARD') await m.accrueOrderPoints(prisma, order.id);
      return { order, item: order.items[0]! };
    };
    const earned = async (orderId: string) =>
      (
        await prisma.loyaltyLedgerEntry.findMany({
          where: { orderId, type: { in: ['EARN_PENDING', 'EARN_AVAILABLE'] } },
        })
      ).reduce((s, e) => s + e.points, 0);
    const reverted = async (orderId: string) =>
      -(await prisma.loyaltyLedgerEntry.findMany({ where: { orderId, type: 'REVERT' } })).reduce(
        (s, e) => s + e.points,
        0,
      );
    const status = async (id: string) =>
      (await prisma.order.findUniqueOrThrow({ where: { id } })).status;

    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: orders } } });
      await prisma.customer.deleteMany({ where: { id: { in: customers } } });
      await prisma.newsletterSubscriber.deleteMany({
        where: { email: { startsWith: `rma-${RUN}` } },
      });
    });

    it('a card return runs through: request → approve → received → refund → points taken back', async () => {
      const m = await load();
      const admin = await adminId();
      const customerId = await newCustomer('chain');
      const { order, item } = await delivered('chain', customerId, 'CARD', 2);
      const pointsEarned = await earned(order.id);
      expect(pointsEarned).toBeGreaterThan(0);

      const created = await m.createReturn(admin, order.id, {
        reason: 'Prea mare',
        note: '',
        quantities: { [item.id]: 2 },
      });
      expect(created.ok).toBe(true);
      const id = (created as { id: string }).id;
      expect(await status(order.id)).toBe('RETURN_IN_PROGRESS');

      // nothing can be refunded before the parcel is back
      expect(await m.refundReturn(admin, id, 100)).toEqual({ ok: false, code: 'wrong_status' });
      expect(await m.changeReturnStatus(admin, id, 'RECEIVED')).toEqual({
        ok: false,
        code: 'transition_not_allowed',
      });
      expect(await m.changeReturnStatus(admin, id, 'APPROVED')).toEqual({ ok: true });
      expect(await m.changeReturnStatus(admin, id, 'RECEIVED')).toEqual({ ok: true });

      const detail = (await m.getReturnDetail(id))!;
      expect(detail.suggestedBani).toBe(item.lineTotalBani);
      expect(detail.remainingBani).toBe(order.totalBani);

      expect(await m.refundReturn(admin, id, order.totalBani + 1)).toEqual({
        ok: false,
        code: 'refund_invalid',
        reason: 'exceeds',
      });
      const done = await m.refundReturn(admin, id, order.totalBani);
      expect(done).toEqual({ ok: true, pointsReverted: pointsEarned });

      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.status).toBe('REFUNDED');
      expect(after.refundedBani).toBe(order.totalBani);
      expect(await reverted(order.id)).toBe(pointsEarned);
      const ret = await prisma.returnRequest.findUniqueOrThrow({ where: { id } });
      expect(ret).toMatchObject({ status: 'REFUNDED', refundBani: order.totalBani });
      expect(ret.refundedAt).not.toBeNull();
      // the points balance of the customer is back to what it was before the order
      expect((await m.getBalance(customerId)).state.lifetimeEarned).toBeGreaterThanOrEqual(0);

      const messages = (
        await prisma.orderEvent.findMany({
          where: { orderId: order.id },
          orderBy: { createdAt: 'asc' },
        })
      ).map((e) => e.message);
      expect(messages).toEqual(
        expect.arrayContaining([
          'return_requested',
          'return_approved',
          'return_received',
          'return_refunded',
        ]),
      );
      // doing it again changes nothing
      expect(await m.refundReturn(admin, id, 100)).toEqual({ ok: false, code: 'wrong_status' });
      expect(await reverted(order.id)).toBe(pointsEarned);
      for (const action of ['return.create', 'return.status', 'return.refund'])
        expect(await prisma.auditLog.count({ where: { action, entityId: id } })).toBeGreaterThan(0);
    });

    it('a partial return on cash on delivery takes back a share of the points; the order goes back to delivered', async () => {
      const m = await load();
      const admin = await adminId();
      const customerId = await newCustomer('partial');
      const { order, item } = await delivered('partial', customerId, 'COD', 2);
      const pointsEarned = await earned(order.id);
      expect(pointsEarned).toBeGreaterThan(1);

      const created = await m.createReturn(admin, order.id, {
        reason: 'Un colet de prisos',
        note: 'x',
        quantities: { [item.id]: 1 },
      });
      const id = (created as { id: string }).id;
      await m.changeReturnStatus(admin, id, 'APPROVED');
      await m.changeReturnStatus(admin, id, 'RECEIVED');
      const half = item.lineTotalBani / 2;
      const r = await m.refundReturn(admin, id, half);
      const expected = Math.floor((pointsEarned * half) / order.totalBani);
      expect(r).toEqual({ ok: true, pointsReverted: expected });
      expect(await reverted(order.id)).toBe(expected);

      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.refundedBani).toBe(half);
      expect(after.status).toBe('DELIVERED');
      const events = await prisma.orderEvent.findMany({ where: { orderId: order.id } });
      expect(events.some((e) => e.message === 'refunded_manual')).toBe(true);

      // the second unit can still be returned, a third cannot
      const form = (await m.returnFormData(order.id))!;
      expect(form.lines[0]?.returnable).toBe(1);
      const again = await m.createReturn(admin, order.id, {
        reason: 'Și al doilea',
        note: '',
        quantities: { [item.id]: 2 },
      });
      expect(again).toMatchObject({ ok: false, code: 'invalid', errors: { items: 'exceeds' } });
    });

    it('rejects returns for orders that are not delivered, empty or unreasoned forms and rejected ones free the units', async () => {
      const m = await load();
      const admin = await adminId();
      const { order, item } = await delivered('rules', null, 'COD', 1);
      expect(
        await m.createReturn(admin, 'nope', { reason: 'abc', note: '', quantities: {} }),
      ).toEqual({
        ok: false,
        code: 'not_found',
      });
      expect(
        await m.createReturn(admin, order.id, {
          reason: '',
          note: '',
          quantities: { [item.id]: 1 },
        }),
      ).toMatchObject({ ok: false, code: 'invalid', errors: { reason: 'required' } });
      expect(
        await m.createReturn(admin, order.id, { reason: 'abc', note: '', quantities: {} }),
      ).toMatchObject({ ok: false, code: 'invalid', errors: { items: 'none' } });

      const first = await m.createReturn(admin, order.id, {
        reason: 'Defect',
        note: '',
        quantities: { [item.id]: 1 },
      });
      const id = (first as { id: string }).id;
      expect((await m.returnFormData(order.id))!.lines[0]?.returnable).toBe(0);
      // rejecting the only open return puts the order back to delivered and frees the unit
      expect(await m.changeReturnStatus(admin, id, 'REJECTED')).toEqual({ ok: true });
      expect(await status(order.id)).toBe('DELIVERED');
      expect((await m.returnFormData(order.id))!.lines[0]?.returnable).toBe(1);
      expect(await m.changeReturnStatus(admin, id, 'APPROVED')).toEqual({
        ok: false,
        code: 'transition_not_allowed',
      });

      await prisma.order.update({ where: { id: order.id }, data: { status: 'SHIPPED' } });
      expect(
        await m.createReturn(admin, order.id, {
          reason: 'Defect',
          note: '',
          quantities: { [item.id]: 1 },
        }),
      ).toEqual({ ok: false, code: 'order_not_returnable' });
    });

    it('two refunds of the same return at once pay out once', async () => {
      const m = await load();
      const admin = await adminId();
      const { order, item } = await delivered('race', null, 'COD', 1);
      const created = await m.createReturn(admin, order.id, {
        reason: 'Defect',
        note: '',
        quantities: { [item.id]: 1 },
      });
      const id = (created as { id: string }).id;
      await m.changeReturnStatus(admin, id, 'APPROVED');
      await m.changeReturnStatus(admin, id, 'RECEIVED');
      const results = await Promise.all([
        m.refundReturn(admin, id, order.totalBani),
        m.refundReturn(admin, id, order.totalBani),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).refundedBani).toBe(
        order.totalBani,
      );
    });

    it('lists returns with filters and counts', async () => {
      const m = await load();
      const admin = await adminId();
      const { order, item } = await delivered('list', null, 'COD', 1);
      await m.createReturn(admin, order.id, {
        reason: 'Defect',
        note: '',
        quantities: { [item.id]: 1 },
      });
      const found = await m.listReturns({ status: 'REQUESTED', q: `#${order.number}`, page: 1 });
      expect(found.rows.map((r) => r.order.number)).toEqual([order.number]);
      expect(found.counts.REQUESTED).toBeGreaterThanOrEqual(1);
      const byMail = await m.listReturns({ status: null, q: `rma-${RUN}-list`, page: 1 });
      expect(byMail.total).toBe(1);
      expect(
        (await m.listReturns({ status: 'REFUNDED', q: `#${order.number}`, page: 1 })).total,
      ).toBe(0);
      expect(await m.returnsForOrder(order.id)).toHaveLength(1);
    });

    it('the customer list shows spend and points, filters, and the detail page has the history', async () => {
      const m = await load();
      const customerId = await newCustomer('list');
      const { order } = await delivered('custlist', customerId, 'COD', 1);
      const { parseCustomerFilters } = await import('../../src/domain/customer-admin');
      const f = (sp: Record<string, string>) =>
        parseCustomerFilters({ q: `rma-${RUN}-list`, ...sp });
      const list = await m.listCustomers(f({}));
      expect(list.rows.map((r) => r.id)).toEqual([customerId]);
      expect(list.rows[0]?.spend.spentBani).toBe(order.totalBani);
      expect(list.rows[0]?.pointsAvailable).toBeGreaterThanOrEqual(0);
      expect(
        (await m.listCustomers(f({ newsletter: 'subscribed' }))).rows.map((r) => r.id),
      ).toEqual([]);

      const admin = await adminId();
      expect(await m.saveCustomerTags(admin, customerId, ' VIP, vip, cadou ')).toEqual({
        ok: true,
        tags: ['vip', 'cadou'],
      });
      expect((await m.listCustomers(f({ tag: 'vip' }))).rows).toHaveLength(1);
      expect((await m.listCustomers(f({ tag: 'altceva' }))).rows).toHaveLength(0);
      expect(await m.saveCustomerTags(admin, customerId, 'x'.repeat(40))).toEqual({
        ok: false,
        code: 'tags_too_long',
      });
      expect(await m.saveCustomerTags(admin, 'nope', 'a')).toEqual({
        ok: false,
        code: 'not_found',
      });

      const detail = (await m.getCustomerDetail(customerId))!;
      expect(detail.customer.tags).toEqual(['vip', 'cadou']);
      expect(detail.customer.orders.map((o) => o.number)).toEqual([order.number]);
      expect(detail.spend.spentBani).toBe(order.totalBani);
      expect(await m.getCustomerDetail('nope')).toBeNull();
    });

    it('exports and anonymises an account, keeps the orders and removes the newsletter row', async () => {
      const m = await load();
      const admin = await adminId();
      const customerId = await newCustomer('gdpr');
      const email = `rma-${RUN}-gdpr@example.ro`;
      await prisma.newsletterSubscriber.create({
        data: { email, status: 'ACTIVE', consentAt: new Date(), confirmedAt: new Date() },
      });
      const { order } = await delivered('gdpr-o', customerId, 'COD', 1);

      const data = (await m.exportCustomerForAdmin(admin, customerId)) as {
        account: { email: string };
        orders: unknown[];
      };
      expect(data.account.email).toBe(email);
      expect(data.orders).toHaveLength(1);
      expect(await m.exportCustomerForAdmin(admin, 'nope')).toBeNull();

      expect(await m.anonymizeCustomerForAdmin(admin, customerId)).toEqual({ ok: true });
      const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
      expect(c.email).toContain('anonymized.invalid');
      expect(c.anonymizedAt).not.toBeNull();
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).customerId,
      ).toBeNull();
      expect(await prisma.newsletterSubscriber.count({ where: { email } })).toBe(0);
      expect(await m.anonymizeCustomerForAdmin(admin, customerId)).toEqual({
        ok: false,
        code: 'already_anonymized',
      });
      expect(await m.exportCustomerForAdmin(admin, customerId)).toBeNull();
      // gone from the list; the audit trail has no e-mail address
      expect(
        (
          await m.listCustomers({
            q: `rma-${RUN}-gdpr`,
            newsletter: null,
            tag: '',
            view: 'all' as const,
            page: 1,
          })
        ).rows,
      ).toHaveLength(0);
      const audits = await prisma.auditLog.findMany({
        where: { entityId: customerId, action: { startsWith: 'customer.' } },
      });
      expect(audits.length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(audits)).not.toContain(email);
    });
  });

  describe('supplier feed (S3.1)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      const [adm, sync, idx, http] = await Promise.all([
        import('../../src/server/admin/integrations'),
        import('../../src/server/suppliers/feed-sync'),
        import('../../src/server/suppliers'),
        import('node:http'),
      ]);
      return { ...adm, ...sync, ...idx, http };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    let body = '';
    let status = 200;
    let seenHeader: string | undefined;
    let server: import('node:http').Server;
    let port = 0;
    let originals: { id: string; supplierSku: string | null; supplierStock: number }[] = [];
    const csvForm = {
      format: 'csv',
      delimiter: ';',
      itemPath: '',
      skuField: 'sku',
      quantityField: 'qty',
      priceField: 'price',
      priceKind: 'net',
      intervalMinutes: '60',
      missingAsZero: false,
      headerName: '',
      headerValue: '',
      clearHeader: false,
    };
    const save = async (patch: Partial<typeof csvForm & { url: string }> = {}) => {
      const m = await load();
      return m.saveSupplierConnection(
        await adminId(),
        { adapterId: 'feed', email: '', autoForward: false },
        {
          feed: {
            ...csvForm,
            url: `http://127.0.0.1:${port}/feed.csv?token=secret-${RUN}`,
            ...patch,
          },
        },
      );
    };

    beforeAll(async () => {
      const m = await load();
      server = m.http.createServer((req, res) => {
        seenHeader = req.headers['x-feed-key'] as string | undefined;
        res.statusCode = status;
        res.setHeader('content-type', 'text/plain');
        res.end(body);
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      port = (server.address() as import('node:net').AddressInfo).port;
      const products = await prisma.product.findMany({
        take: 4,
        orderBy: { sku: 'asc' },
        select: { id: true, supplierSku: true, supplierStock: true },
      });
      originals = products;
      // Fresh supplier SKUs so the test does not depend on the seed's mapping.
      await Promise.all(
        products.map((p, i) =>
          prisma.product.update({
            where: { id: p.id },
            data: { supplierSku: `FT-${RUN}-${i}`, supplierStock: 1 },
          }),
        ),
      );
    });
    afterAll(async () => {
      await new Promise((r) => server.close(r));
      for (const p of originals)
        await prisma.product.update({
          where: { id: p.id },
          data: { supplierSku: p.supplierSku, supplierStock: p.supplierStock },
        });
      await prisma.integrationConnection.updateMany({
        where: { type: 'SUPPLIER' },
        data: { adapterId: 'manual', encryptedCredentials: null },
      });
    });

    it('rejects bad input and stores the address and header sealed, never in clear', async () => {
      expect(await save({ url: 'ftp://example.com/x.csv' })).toMatchObject({
        ok: false,
        errors: { feedUrl: 'protocol' },
      });
      expect(await save({ url: 'http://user:pw@example.com/x.csv' })).toMatchObject({
        ok: false,
        errors: { feedUrl: 'credentials' },
      });
      expect(await save({ skuField: '', intervalMinutes: '5' })).toMatchObject({
        ok: false,
        errors: { feedSkuField: 'required', feedIntervalMinutes: 'out_of_range' },
      });
      expect(await save({ headerName: 'X-Feed-Key' })).toMatchObject({
        ok: false,
        errors: { feedHeaderValue: 'required' },
      });
      expect(await save({ headerName: 'X-Feed-Key', headerValue: `k-${RUN}` })).toEqual({
        ok: true,
      });
      const row = await prisma.integrationConnection.findUniqueOrThrow({
        where: { type: 'SUPPLIER' },
      });
      expect(row.adapterId).toBe('feed');
      expect(row.encryptedCredentials).toBeTruthy();
      const dump = JSON.stringify(row);
      expect(dump).not.toContain(`secret-${RUN}`);
      expect(dump).not.toContain(`k-${RUN}`);
      const m = await load();
      const view = await m.getIntegrationsView();
      expect(view.feed.host).toBe(`127.0.0.1:${port}`);
      expect(view.feed.hasHeader).toBe(true);
      expect(JSON.stringify(view)).not.toContain(`secret-${RUN}`);
      expect(
        JSON.stringify(
          await prisma.auditLog.findMany({ where: { action: 'integration.supplier.save' } }),
        ),
      ).not.toContain(`secret-${RUN}`);
      // Saving again with empty fields keeps the stored address and header.
      expect(await save({ url: '' })).toEqual({ ok: true });
      expect((await m.getFeedSetup()).creds).toMatchObject({
        headerName: 'X-Feed-Key',
        headerValue: `k-${RUN}`,
      });
    });

    it('syncs stock and prices, lists unmatched and missing SKUs, sends the header', async () => {
      const m = await load();
      body = [
        'sku;qty;price',
        `FT-${RUN}-0;12;1 000`,
        `FT-${RUN}-1;0;2500`,
        `FT-${RUN}-3;7;`,
        `NOPE-${RUN}-1;4;100`,
      ].join('\r\n');
      const r = await m.runFeedSync();
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(seenHeader).toBe(`k-${RUN}`);
      expect(r.unmatched).toEqual([`NOPE-${RUN}-1`]);
      expect(r.missing).toContain(`FT-${RUN}-2`);
      expect(r.stats.stockUpdated).toBe(3);
      const prod = (i: number) =>
        prisma.product.findFirstOrThrow({ where: { supplierSku: `FT-${RUN}-${i}` } });
      const [a, b, c, d] = [await prod(0), await prod(1), await prod(2), await prod(3)];
      expect([a.supplierStock, b.supplierStock, c.supplierStock, d.supplierStock]).toEqual([
        12, 0, 1, 7,
      ]);
      expect(a.supplierPriceNetHuf).toBe(1000);
      expect(b.supplierPriceNetHuf).toBe(2500);
      expect(a.supplierStockSyncedAt).not.toBeNull();
      const report = await m.latestFeedReport();
      expect(report?.ok).toBe(true);
      expect(report?.unmatched).toEqual([`NOPE-${RUN}-1`]);
      expect(report?.missing).toContain(`FT-${RUN}-2`);
      // Second identical run: nothing changes.
      const again = await m.runFeedSync();
      expect(again.ok && again.stats.stockUpdated).toBe(0);
      expect(again.ok && again.stats.priceUpdated).toBe(0);
    });

    it('zeroes products missing from the feed only when asked', async () => {
      const m = await load();
      expect(await save({ missingAsZero: true })).toEqual({ ok: true });
      const r = await m.runFeedSync();
      expect(r.ok && r.stats.zeroed).toBeGreaterThanOrEqual(1);
      const c = await prisma.product.findFirstOrThrow({ where: { supplierSku: `FT-${RUN}-2` } });
      expect(c.supplierStock).toBe(0);
      expect(await save({ missingAsZero: false })).toEqual({ ok: true });
    });

    it('a broken, empty or failing feed never changes stock and is recorded as an error run', async () => {
      const m = await load();
      const before = await prisma.product.findFirstOrThrow({
        where: { supplierSku: `FT-${RUN}-0` },
      });
      status = 200;
      body = 'sku;qty;price';
      expect(await m.runFeedSync()).toEqual({ ok: false, code: 'empty_feed' });
      body = 'foo;bar\n1;2';
      expect(await m.runFeedSync()).toEqual({ ok: false, code: 'missing_columns' });
      status = 500;
      body = 'oops';
      expect(await m.runFeedSync()).toEqual({ ok: false, code: 'http_500' });
      const after = await prisma.product.findFirstOrThrow({
        where: { supplierSku: `FT-${RUN}-0` },
      });
      expect(after.supplierStock).toBe(before.supplierStock);
      const report = await m.latestFeedReport();
      expect(report?.ok).toBe(false);
      expect(report?.error).toBe('http_500');
      status = 200;
    });

    it('the worker runs the sync only when the interval has passed', async () => {
      const m = await load();
      body = `sku;qty;price\nFT-${RUN}-0;20;`;
      // The earlier tests just ran the feed, and the interval is 60 minutes.
      expect(await m.runFeedSyncIfDue()).toBeNull();
      const later = new Date(Date.now() + 61 * 60_000);
      expect((await m.runFeedSyncIfDue(later))?.ok).toBe(true);
      await prisma.integrationConnection.update({
        where: { type: 'SUPPLIER' },
        data: { adapterId: 'manual' },
      });
      expect(await m.runFeedSyncIfDue(new Date(Date.now() + 5 * 3600_000))).toBeNull();
    });

    it('reads XML feeds through the item path', async () => {
      const m = await load();
      body = `<?xml version="1.0"?><root><products><product><code>FT-${RUN}-1</code><stock>9</stock><gross>1 270</gross></product></products></root>`;
      expect(
        await save({
          format: 'xml',
          delimiter: '',
          itemPath: 'root.products.product',
          skuField: 'code',
          quantityField: 'stock',
          priceField: 'gross',
          priceKind: 'gross',
        }),
      ).toEqual({ ok: true });
      const r = await m.runFeedSync();
      expect(r.ok).toBe(true);
      const b = await prisma.product.findFirstOrThrow({ where: { supplierSku: `FT-${RUN}-1` } });
      expect(b.supplierStock).toBe(9);
      expect(b.supplierPriceGrossHuf).toBe(1270);
    });
  });

  describe('Shoprenter supplier adapter (S3.2)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      const [intg, sync, idx, fwd, cart, place, sr, mockMod, feedSync] = await Promise.all([
        import('../../src/server/admin/integrations'),
        import('../../src/server/suppliers/shoprenter-sync'),
        import('../../src/server/suppliers'),
        import('../../src/server/suppliers/forward'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/suppliers/shoprenter'),
        import('../mocks/shoprenter/server'),
        import('../../src/server/suppliers/feed-sync'),
      ]);
      return {
        ...intg,
        ...sync,
        ...idx,
        ...fwd,
        ...cart,
        ...place,
        ...sr,
        ...mockMod,
        ...feedSync,
      };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    let mock: Awaited<ReturnType<Awaited<ReturnType<typeof load>>['startShoprenterMock']>>;
    const created: string[] = [];
    let original: {
      adapterId: string;
      config: unknown;
      encryptedCredentials: string | null;
    } | null = null;
    let products: { id: string; supplierSku: string | null; supplierStock: number }[] = [];
    const form = (over: Record<string, string | boolean> = {}) => ({
      shopName: 'zelia-test',
      clientId: 'client-test',
      clientSecret: 'secret-test',
      regenerateKey: false,
      intervalMinutes: '30',
      priceKind: 'net',
      stockField: '',
      priceField: '',
      shippedStatuses: 'shipped',
      cancelledStatuses: 'cancelled',
      ...over,
    });
    const save = async (over: Record<string, string | boolean> = {}) => {
      const m = await load();
      return m.saveSupplierConnection(
        await adminId(),
        { adapterId: 'shoprenter', email: '', autoForward: false },
        { shoprenter: form(over) as never },
      );
    };
    /** The mock lives on 127.0.0.1; the form cannot set the test address, only the harness can. */
    const pointAtMock = async () => {
      const row = await prisma.integrationConnection.findUniqueOrThrow({
        where: { type: 'SUPPLIER' },
      });
      const config = row.config as { shoprenter?: object };
      await prisma.integrationConnection.update({
        where: { type: 'SUPPLIER' },
        data: {
          config: { ...config, shoprenter: { ...config.shoprenter, testBaseUrl: mock.baseUrl } },
        },
      });
    };

    beforeAll(async () => {
      const m = await load();
      mock = await m.startShoprenterMock({ rateLimitPerSec: 10_000 });
      const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
      original = row
        ? {
            adapterId: row.adapterId,
            config: row.config,
            encryptedCredentials: row.encryptedCredentials,
          }
        : null;
      products = await prisma.product.findMany({
        take: 4,
        orderBy: { sku: 'asc' },
        select: { id: true, supplierSku: true, supplierStock: true },
      });
      await Promise.all(
        products.map((p, i) =>
          prisma.product.update({
            where: { id: p.id },
            // The fourth product is the one the test orders buy, so it has plenty of stock.
            data: { supplierSku: `SR-${RUN}-${i}`, supplierStock: i === 3 ? 50 : 1 },
          }),
        ),
      );
    });
    afterAll(async () => {
      await mock.close();
      await prisma.order.deleteMany({ where: { id: { in: created } } });
      for (const p of products)
        await prisma.product.update({
          where: { id: p.id },
          data: { supplierSku: p.supplierSku, supplierStock: p.supplierStock },
        });
      if (original)
        await prisma.integrationConnection.update({
          where: { type: 'SUPPLIER' },
          data: {
            adapterId: original.adapterId,
            config: original.config as object,
            encryptedCredentials: original.encryptedCredentials,
          },
        });
      else await prisma.integrationConnection.deleteMany({ where: { type: 'SUPPLIER' } });
    });
    beforeEach(async () => {
      const m = await load();
      m.resetShoprenterState();
    });

    async function placeAndForward(tag: string) {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(token, 'ro', products[3]!.id, 1);
      const r = await m.placeOrder({
        token,
        locale: 'ro',
        vatNote: '',
        data: {
          firstName: 'Ioana',
          lastName: `Sr${RUN}${tag}`,
          phone: '+40723000111',
          email: `sr-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Test 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod: 'COD',
          termsAccepted: true,
          newsletter: false,
        },
        cardEnabled: true,
      });
      if (!r.ok) throw new Error(r.code);
      const order = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      created.push(order.id);
      const f = await m.forwardOrderToSupplier(order.id, { actorId: await adminId() });
      return { m, order, forwarded: f };
    }

    it('saves the credentials sealed, validates the form and shows the webhook address to the owner', async () => {
      const m = await load();
      expect(await save({ clientId: '', clientSecret: '' })).toMatchObject({
        ok: false,
        errors: { shoprenterClientId: 'required', shoprenterClientSecret: 'required' },
      });
      expect(await save({ shopName: 'evil.example.com/x' })).toMatchObject({
        ok: false,
        errors: { shoprenterShopName: 'invalid' },
      });
      expect(await save({ intervalMinutes: '3' })).toMatchObject({
        ok: false,
        errors: { shoprenterIntervalMinutes: 'out_of_range' },
      });
      expect(await save()).toEqual({ ok: true });
      await pointAtMock();
      const row = await prisma.integrationConnection.findUniqueOrThrow({
        where: { type: 'SUPPLIER' },
      });
      expect(row.adapterId).toBe('shoprenter');
      expect(JSON.stringify(row)).not.toContain('secret-test');
      expect(JSON.stringify(row)).not.toContain('client-test');
      const view = await m.getIntegrationsView();
      expect(view.shoprenter.hasCredentials).toBe(true);
      expect(JSON.stringify(view)).not.toContain('secret-test');
      const key = (await m.getShoprenterSetup()).creds!.webhookSecret;
      expect(key.length).toBeGreaterThanOrEqual(30);
      expect(view.shoprenter.webhookUrl).toContain(`/api/webhooks/shoprenter?key=${key}`);
      // blank credentials on a later save keep the stored ones and the key
      expect(await save({ clientId: '', clientSecret: '', shippedStatuses: 'shipped, 7' })).toEqual(
        { ok: true },
      );
      const kept = await m.getShoprenterSetup();
      expect(kept.creds).toMatchObject({ clientId: 'client-test', webhookSecret: key });
      expect(kept.config.testBaseUrl).toBe(mock.baseUrl);
      expect(kept.config.shippedStatuses).toEqual(['shipped', '7']);
      expect(await save({ clientId: '', clientSecret: '', regenerateKey: true })).toEqual({
        ok: true,
      });
      expect((await m.getShoprenterSetup()).creds!.webhookSecret).not.toBe(key);
      const audits = JSON.stringify(
        await prisma.auditLog.findMany({ where: { action: 'integration.supplier.save' } }),
      );
      expect(audits).not.toContain('secret-test');
    });

    it('tests the connection and reports wrong credentials by code', async () => {
      const m = await load();
      expect((await m.testSupplierConnection(await adminId())).ok).toBe(true);
      expect(await save({ clientId: 'client-test', clientSecret: 'wrong' })).toEqual({ ok: true });
      m.resetShoprenterState();
      expect(await m.testSupplierConnection(await adminId())).toEqual({
        ok: false,
        detail: 'auth_failed',
      });
      expect(await save({ clientSecret: 'secret-test' })).toEqual({ ok: true });
      m.resetShoprenterState();
    });

    it('syncs stock and the supplier price of mapped products; an unknown shop changes nothing', async () => {
      const m = await load();
      mock.setProducts([
        { sku: `SR-${RUN}-0`, stock1: 14, price: '2500.0000' },
        { sku: `SR-${RUN}-1`, stock1: 0, price: 1200 },
        { sku: 'OTHER-1', stock1: 5, price: 10 },
      ]);
      const r = await m.runShoprenterSync();
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.stats.stockUpdated).toBeGreaterThanOrEqual(2);
      expect(r.missing).toContain(`SR-${RUN}-2`);
      const p = (i: number) =>
        prisma.product.findFirstOrThrow({ where: { supplierSku: `SR-${RUN}-${i}` } });
      expect((await p(0)).supplierStock).toBe(14);
      expect((await p(0)).supplierPriceNetHuf).toBe(2500);
      expect((await p(1)).supplierStock).toBe(0);
      expect((await p(2)).supplierStock).toBe(1); // missing is listed, not zeroed
      mock.setProducts([{ sku: 'NOBODY', stock1: 5, price: 1 }]);
      expect(await m.runShoprenterSync()).toEqual({ ok: false, code: 'empty_feed' });
      expect((await p(0)).supplierStock).toBe(14);
      const report = await m.latestFeedReport('shoprenter-sync');
      expect(report?.ok).toBe(false);
    });

    it('runs the sync only when the interval has passed', async () => {
      const m = await load();
      mock.setProducts([{ sku: `SR-${RUN}-0`, stock1: 20, price: 1 }]);
      expect(await m.runShoprenterSyncIfDue()).toBeNull();
      expect((await m.runShoprenterSyncIfDue(new Date(Date.now() + 31 * 60_000)))?.ok).toBe(true);
    });

    it('forwards an order once and the shipment (status + tracking number) comes back by polling', async () => {
      const { m, order, forwarded } = await placeAndForward('poll');
      expect(forwarded).toMatchObject({
        ok: true,
        externalId: expect.stringMatching(/^ord-/),
        status: 'sent',
      });
      const sent = mock.state.orders.find(
        (o) => o.id === (forwarded as { externalId: string }).externalId,
      )!;
      expect(sent.innerId).toBe(`ZELIA-${order.number}`);
      expect(await m.forwardOrderToSupplier(order.id)).toEqual({
        ok: false,
        code: 'already_forwarded',
      });
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
        status: 'FORWARDED',
        supplierExternalId: sent.id,
      });
      // not shipped yet: nothing changes
      const first = await m.pollSupplierOrderStatuses(new Date(), { force: true });
      expect(first?.shipped).toBe(0);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
        'FORWARDED',
      );
      mock.setOrder(sent.id, {
        status: 'shipped',
        trackingCode: 'AWB-77',
        shippingMethodName: 'GLS',
      });
      const second = await m.pollSupplierOrderStatuses(new Date(), { force: true });
      expect(second?.shipped).toBe(1);
      const done = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(done).toMatchObject({ status: 'SHIPPED', trackingNumber: 'AWB-77', carrier: 'GLS' });
      expect(done.shippedAt).not.toBeNull();
      const ev = await prisma.orderEvent.findFirstOrThrow({
        where: { orderId: order.id, toStatus: 'SHIPPED' },
      });
      expect(ev.actorType).toBe('system');
      // the shipped order is no longer asked about
      expect(await m.pollSupplierOrderStatuses(new Date(), { force: true })).toBeNull();
    });

    it('webhook: refuses a wrong key, ignores unknown orders and ships through a state check', async () => {
      const { m, order, forwarded } = await placeAndForward('hook');
      const externalId = (forwarded as { externalId: string }).externalId;
      const key = (await m.getShoprenterSetup()).creds!.webhookSecret;
      const call = (k: string, body: unknown) =>
        m.handleShoprenterWebhook(
          new Request(`https://shop.example/api/webhooks/shoprenter?key=${k}`, {
            method: 'POST',
            body: JSON.stringify(body),
          }),
        );
      const event = { event: 'order_status_change', order: { id: externalId } };
      expect(await call('wrong', event)).toEqual({ ok: false, code: 'invalid_secret' });
      // a forged "shipped" claim in the body is not believed: the state comes from the API
      expect(
        await call(key, {
          ...event,
          order: { id: externalId, orderStatus: 'shipped', trackingCode: 'FAKE' },
        }),
      ).toMatchObject({ ok: true, shipped: 0 });
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
        'FORWARDED',
      );
      expect(
        await call(key, { event: 'order_confirm', order: { id: 'unknown-order' } }),
      ).toMatchObject({ ok: true, shipped: 0 });
      mock.setOrder(externalId, {
        status: 'shipped',
        trackingCode: 'AWB-88',
        shippingMethodName: 'DPD',
      });
      expect(await call(key, event)).toMatchObject({ ok: true, events: 1, shipped: 1 });
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
        status: 'SHIPPED',
        trackingNumber: 'AWB-88',
      });
      // replaying the event changes nothing
      expect(await call(key, event)).toMatchObject({ ok: true, shipped: 0 });
      expect(
        await prisma.orderEvent.count({ where: { orderId: order.id, toStatus: 'SHIPPED' } }),
      ).toBe(1);
    });

    it('flags an order the supplier cancelled, once, without cancelling it', async () => {
      const { m, order, forwarded } = await placeAndForward('cancel');
      mock.setOrder((forwarded as { externalId: string }).externalId, { status: 'cancelled' });
      expect((await m.pollSupplierOrderStatuses(new Date(), { force: true }))?.flagged).toBe(1);
      expect((await m.pollSupplierOrderStatuses(new Date(), { force: true }))?.flagged).toBe(0);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
        'FORWARDED',
      );
      expect(
        await prisma.orderEvent.count({
          where: { orderId: order.id, message: 'supplier_cancelled' },
        }),
      ).toBe(1);
    });

    it('a failing supplier leaves the order for a retry with a recorded error', async () => {
      const m = await load();
      mock.state.failOrders = 1;
      const { order, forwarded } = await placeAndForward('retry');
      expect(forwarded).toMatchObject({ ok: false, code: 'adapter_failed' });
      const failed = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(failed.status).toBe('CONFIRMED');
      expect(failed.forwardError).toBe('http_500');
      expect(
        await m.forwardOrderToSupplier(order.id, { now: new Date(Date.now() + 3600_000) }),
      ).toMatchObject({ ok: true });
    });
  });

  describe('invoicing adapters (S3.3)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      const [adm, idx, issue, cart, place, tr, mockMod] = await Promise.all([
        import('../../src/server/admin/invoicing'),
        import('../../src/server/invoicing'),
        import('../../src/server/invoicing/issue'),
        import('../../src/server/cart/cart'),
        import('../../src/server/checkout/place-order'),
        import('../../src/server/email/transport'),
        import('../mocks/invoicing/server'),
      ]);
      return { ...adm, ...idx, ...issue, ...cart, ...place, ...tr, ...mockMod };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    let mock: Awaited<ReturnType<Awaited<ReturnType<typeof load>>['startInvoicingMock']>>;
    let outbox: { to: string; attachments?: { filename: string; contentType: string }[] }[] = [];
    const created: string[] = [];
    let original: {
      adapterId: string;
      config: unknown;
      encryptedCredentials: string | null;
    } | null = null;
    let product: { id: string; supplierStock: number };

    /** Saves the form, then (as the harness only) points the adapter at the mock server. */
    const configure = async (
      adapterId: 'noop' | 'szamlazz' | 'billingo',
      over: { apiKey?: string; blockId?: string; prefix?: string } = {},
    ) => {
      const m = await load();
      const r = await m.saveInvoicingConnection(await adminId(), {
        adapterId,
        blockId: over.blockId ?? (adapterId === 'billingo' ? '5' : ''),
        prefix: over.prefix ?? (adapterId === 'szamlazz' ? 'ZEL' : ''),
        apiKey: over.apiKey ?? (adapterId === 'noop' ? '' : mock.apiKey),
        clearKey: false,
      });
      expect(r).toEqual({ ok: true });
      const row = await prisma.integrationConnection.findUniqueOrThrow({
        where: { type: 'INVOICING' },
      });
      await prisma.integrationConnection.update({
        where: { type: 'INVOICING' },
        data: { config: { ...(row.config as object), testBaseUrl: mock.baseUrl } },
      });
    };

    async function placeOrderNow(tag: string, paymentMethod: 'COD' = 'COD') {
      const m = await load();
      const token = m.newCartToken();
      await m.addToCart(token, 'ro', product.id, 1);
      const r = await m.placeOrder({
        token,
        locale: 'hu',
        vatNote: '',
        data: {
          firstName: 'Ioana',
          lastName: `Inv${RUN}${tag}`,
          phone: '+40723000111',
          email: `inv-${RUN}-${tag}@example.ro`,
          county: 'Cluj',
          city: 'Cluj-Napoca',
          street: 'Strada Test 1',
          details: null,
          postalCode: '400114',
          shippingMethod: 'courier',
          paymentMethod,
          termsAccepted: true,
          newsletter: false,
        },
        cardEnabled: true,
      });
      if (!r.ok) throw new Error(r.code);
      const order = await prisma.order.findUniqueOrThrow({ where: { publicId: r.publicId } });
      created.push(order.id);
      return order;
    }

    beforeAll(async () => {
      const m = await load();
      mock = await m.startInvoicingMock();
      const row = await prisma.integrationConnection.findUnique({ where: { type: 'INVOICING' } });
      original = row
        ? {
            adapterId: row.adapterId,
            config: row.config,
            encryptedCredentials: row.encryptedCredentials,
          }
        : null;
      const p = await prisma.product.findFirstOrThrow({
        orderBy: { sku: 'desc' },
        select: { id: true, supplierStock: true },
      });
      product = p;
      await prisma.product.update({ where: { id: p.id }, data: { supplierStock: 500 } });
      const t = m.createMockTransport();
      outbox = t.outbox as typeof outbox;
      m.setEmailTransportForTests(t);
    });
    afterAll(async () => {
      const m = await load();
      m.setEmailTransportForTests(undefined);
      await mock.close();
      await prisma.order.deleteMany({ where: { id: { in: created } } });
      await prisma.product.update({
        where: { id: product.id },
        data: { supplierStock: product.supplierStock },
      });
      if (original)
        await prisma.integrationConnection.update({
          where: { type: 'INVOICING' },
          data: {
            adapterId: original.adapterId,
            config: original.config as object,
            encryptedCredentials: original.encryptedCredentials,
          },
        });
      else await prisma.integrationConnection.deleteMany({ where: { type: 'INVOICING' } });
    });
    beforeEach(() => {
      mock.state.documents.length = 0;
      mock.state.szamlak.length = 0;
      mock.state.failNext = 0;
      outbox.length = 0;
    });

    it('validates the form and keeps the key sealed and write-only', async () => {
      const m = await load();
      const admin = await adminId();
      const form = { adapterId: 'billingo', blockId: '', prefix: '', apiKey: 'k', clearKey: false };
      expect(await m.saveInvoicingConnection(admin, form)).toEqual({
        ok: false,
        errors: { blockId: 'required' },
      });
      expect(await m.saveInvoicingConnection(admin, { ...form, adapterId: 'x' })).toMatchObject({
        ok: false,
        errors: { adapterId: 'invalid' },
      });
      await configure('noop');
      expect(await m.saveInvoicingConnection(admin, { ...form, blockId: '5', apiKey: '' })).toEqual(
        { ok: false, errors: { apiKey: 'required' } },
      );

      const secret = `sec-${RUN}-key`;
      await configure('szamlazz', { apiKey: secret });
      const row = await prisma.integrationConnection.findUniqueOrThrow({
        where: { type: 'INVOICING' },
      });
      expect(JSON.stringify(row)).not.toContain(secret);
      expect(row.encryptedCredentials).toBeTruthy();
      const view = await m.getInvoicingView();
      expect(view.hasKey).toBe(true);
      expect(JSON.stringify(view)).not.toContain(secret);
      // Saving again without a key keeps the stored one; the audit never holds it.
      expect(
        await m.saveInvoicingConnection(admin, {
          adapterId: 'szamlazz',
          blockId: '',
          prefix: 'ZEL',
          apiKey: '',
          clearKey: false,
        }),
      ).toEqual({ ok: true });
      expect((await m.getInvoicingSetup()).apiKey).toBe(secret);
      const audits = await prisma.auditLog.findMany({
        where: { action: 'integration.invoicing.save' },
      });
      expect(JSON.stringify(audits)).not.toContain(secret);
    });

    it('tests the connection and records the outcome', async () => {
      const m = await load();
      await configure('szamlazz');
      expect(await m.testInvoicingConnection(await adminId())).toMatchObject({ ok: true });
      expect((await m.getInvoicingView()).lastTestOk).toBe(true);
      await configure('szamlazz', { apiKey: 'wrong' });
      expect(await m.testInvoicingConnection(await adminId())).toEqual({
        ok: false,
        detail: 'auth_failed',
      });
      expect((await m.getInvoicingView()).lastTestOk).toBe(false);
    });

    it('issues the invoice once, mails it with the PDF and logs it on the order', async () => {
      const m = await load();
      await configure('szamlazz');
      const order = await placeOrderNow('issue');
      const r = await m.issueInvoice(order.id, { adminId: await adminId() });
      expect(r).toMatchObject({
        ok: true,
        status: 'issued',
        invoiceNumber: 'ZEL-2026-1',
        emailed: true,
      });
      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after).toMatchObject({ invoiceId: 'ZEL-2026-1', invoiceNumber: 'ZEL-2026-1' });
      expect(after.invoiceIssuedAt).toBeTruthy();
      // The XML carries the order total and the order number.
      expect(mock.state.szamlak[0]!.xml).toContain(`ZELIA-${order.number}`);
      expect(mock.state.szamlak[0]!.xml).toContain('<penznem>RON</penznem>');
      expect(outbox).toHaveLength(1);
      expect(outbox[0]!.to).toBe(order.email);
      expect(outbox[0]!.attachments?.[0]).toMatchObject({
        filename: 'ZEL-2026-1.pdf',
        contentType: 'application/pdf',
      });
      const events = await prisma.orderEvent.findMany({ where: { orderId: order.id } });
      expect(events.some((e) => e.message === 'invoice_issued')).toBe(true);
      expect(events.some((e) => e.type === 'EMAIL' && e.message === 'invoice: sent')).toBe(true);
      expect(await m.issueInvoice(order.id, { adminId: null })).toEqual({
        ok: false,
        code: 'already_invoiced',
      });
      expect(mock.state.szamlak).toHaveLength(1);
      const pdf = await m.getInvoicePdf(order.id);
      expect(pdf.ok && Buffer.from(pdf.pdf.content).toString()).toContain('%PDF');
    });

    it('two parallel requests create one invoice at the provider', async () => {
      const m = await load();
      await configure('billingo');
      const order = await placeOrderNow('parallel');
      const results = await Promise.all([
        m.issueInvoice(order.id, { adminId: null }, { sendEmail: false }),
        m.issueInvoice(order.id, { adminId: null }, { sendEmail: false }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toMatchObject({
        code: expect.stringMatching(/in_progress|already_invoiced/),
      });
      expect(mock.state.documents).toHaveLength(1);
      expect(mock.state.documents[0]!.body).toMatchObject({ currency: 'RON', block_id: 5 });
    });

    it('cancels with a storno once', async () => {
      const m = await load();
      await configure('szamlazz');
      const order = await placeOrderNow('storno');
      await m.issueInvoice(order.id, { adminId: null }, { sendEmail: false });
      expect(await m.cancelInvoice(order.id, { adminId: await adminId() })).toEqual({
        ok: true,
        cancelNumber: expect.stringMatching(/-ST$/),
      });
      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.invoiceCancelledAt).toBeTruthy();
      expect(after.invoiceCancelNumber).toMatch(/-ST$/);
      expect(await m.cancelInvoice(order.id, { adminId: null })).toEqual({
        ok: false,
        code: 'already_cancelled',
      });
      expect(await m.issueInvoice(order.id, { adminId: null })).toEqual({
        ok: false,
        code: 'already_invoiced',
      });
    });

    it('a failing provider leaves the order invoice-free for a retry, and never leaks the key', async () => {
      const m = await load();
      await configure('szamlazz');
      const order = await placeOrderNow('fail');
      mock.failNext(1);
      expect(await m.issueInvoice(order.id, { adminId: null })).toEqual({
        ok: false,
        code: 'http_500',
      });
      const failed = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(failed.invoiceId).toBeNull();
      expect(
        await prisma.orderEvent.count({ where: { orderId: order.id, message: 'invoice_failed' } }),
      ).toBe(1);
      expect(await m.issueInvoice(order.id, { adminId: null }, { sendEmail: false })).toMatchObject(
        {
          ok: true,
        },
      );

      // A rejected key is reported by code; the key itself appears nowhere.
      await configure('szamlazz', { apiKey: `bad-${RUN}-secret` });
      const second = await placeOrderNow('badkey');
      expect(await m.issueInvoice(second.id, { adminId: null })).toEqual({
        ok: false,
        code: 'auth_failed',
      });
      const logs = await prisma.integrationLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 20,
      });
      const runs = await prisma.integrationRun.findMany({
        orderBy: { startedAt: 'desc' },
        take: 20,
      });
      expect(JSON.stringify([logs, runs])).not.toContain(`bad-${RUN}-secret`);
    });

    it('manual invoicing only marks the order (no provider call, no PDF, no e-mail)', async () => {
      const m = await load();
      await configure('noop');
      const order = await placeOrderNow('manual');
      expect(await m.issueInvoice(order.id, { adminId: null })).toEqual({
        ok: true,
        status: 'manual',
        invoiceNumber: null,
        emailed: false,
      });
      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.invoiceId).toBe(`manual-${order.number}`);
      expect(await m.getInvoicePdf(order.id)).toEqual({ ok: false, code: 'no_pdf' });
      expect(outbox).toHaveLength(0);
      expect(mock.state.requests.some((r) => r.path.includes(`${order.number}`))).toBe(false);
      expect(await m.cancelInvoice(order.id, { adminId: null })).toEqual({
        ok: true,
        cancelNumber: null,
      });
    });

    it('refuses orders that cannot be invoiced and handles stale claims', async () => {
      const m = await load();
      await configure('szamlazz');
      expect(await m.issueInvoice('does-not-exist', { adminId: null })).toEqual({
        ok: false,
        code: 'not_found',
      });
      const order = await placeOrderNow('claims');
      // A fresh claim means another request is working on it.
      await prisma.order.update({
        where: { id: order.id },
        data: { invoiceId: `pending:${Date.now()}:abc` },
      });
      expect(await m.issueInvoice(order.id, { adminId: null })).toEqual({
        ok: false,
        code: 'in_progress',
      });
      // A claim from a crashed request is taken over.
      await prisma.order.update({
        where: { id: order.id },
        data: { invoiceId: `pending:${Date.now() - 3_600_000}:abc` },
      });
      expect(await m.issueInvoice(order.id, { adminId: null }, { sendEmail: false })).toMatchObject(
        {
          ok: true,
        },
      );
      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'CANCELLED', invoiceId: null },
      });
      expect(await m.issueInvoice(order.id, { adminId: null })).toEqual({
        ok: false,
        code: 'cancelled',
      });
    });
  });

  describe('dashboard (S3.4)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      const [dash, settings, runs] = await Promise.all([
        import('../../src/server/admin/dashboard'),
        import('../../src/server/admin/settings'),
        import('../../src/server/suppliers/runs'),
      ]);
      return { ...dash, ...settings, ...runs };
    };
    const ids: string[] = [];
    let fxBefore: unknown;
    let hadFx = false;

    /** Raw insert so the test controls the creation time (the year is far away from all other data). */
    async function insertOrder(o: {
      tag: string;
      at: string;
      status: string;
      total: number;
      refunded?: number;
      vat?: number;
      forwardAttempts?: number;
    }) {
      const id = `dash-${RUN}-${o.tag}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty",
           "shipCity", "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "refundedBani", "vatIncludedBani",
           "paymentMethod", "paymentStatus", "shippingMethodCode", "shippingMethodName", "forwardAttempts", "termsAcceptedAt",
           "createdAt", "updatedAt")
         VALUES ($1, $1, $2::"OrderStatus", 'ro', $3, '+40721000111', 'Ana', 'Dash', 'Cluj', 'Cluj-Napoca', 'Strada 1', '400114',
           'HU_SUBJECT_EXEMPT', $4, $4, $5, $6, 'COD', 'COD', 'courier', 'Curier', $7, now(), $8::timestamptz, now())`,
        id,
        o.status,
        `dash-${RUN}-${o.tag}@example.ro`,
        o.total,
        o.refunded ?? 0,
        o.vat ?? 0,
        o.forwardAttempts ?? 0,
        o.at,
      );
      ids.push(id);
    }

    beforeAll(async () => {
      const row = await prisma.setting.findUnique({ where: { key: 'fx.source' } });
      hadFx = !!row;
      fxBefore = row?.value;
      await prisma.setting.upsert({
        where: { key: 'fx.source' },
        create: { key: 'fx.source', value: 'BNR' },
        update: { value: 'BNR' },
      });
      // the newest BNR rates (year 2031): 5 RON per EUR, 80 HUF per RON
      for (const [pair, rate] of [
        ['EUR_RON', 5],
        ['HUF_RON', 0.0125],
      ] as const)
        await prisma.exchangeRate.upsert({
          where: { date_pair_source: { date: new Date('2031-06-14'), pair, source: 'bnr' } },
          create: { date: new Date('2031-06-14'), pair, rate, source: 'bnr' },
          update: { rate },
        });
      await insertOrder({
        tag: 'a',
        at: '2031-06-15T08:00:00Z',
        status: 'CONFIRMED',
        total: 10_000,
      });
      await insertOrder({
        tag: 'b',
        at: '2031-06-14T10:00:00Z',
        status: 'SHIPPED',
        total: 20_000,
        refunded: 5_000,
        vat: 1_000,
      });
      await insertOrder({
        tag: 'c',
        at: '2031-03-01T10:00:00Z',
        status: 'DELIVERED',
        total: 30_000,
      });
      await insertOrder({
        tag: 'd',
        at: '2031-06-15T09:00:00Z',
        status: 'CANCELLED',
        total: 99_999,
      });
      await insertOrder({
        tag: 'e',
        at: '2031-06-15T09:30:00Z',
        status: 'AWAITING_PAYMENT',
        total: 88_888,
      });
    });
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: ids } } });
      await prisma.exchangeRate.deleteMany({
        where: { date: new Date('2031-06-14'), source: 'bnr' },
      });
      if (hadFx)
        await prisma.setting.update({
          where: { key: 'fx.source' },
          data: { value: fxBefore as never },
        });
      else await prisma.setting.deleteMany({ where: { key: 'fx.source' } });
      await prisma.setting.deleteMany({ where: { key: { startsWith: 'tax.' } } });
    });

    it('adds up the periods from sales only (not cancelled, not unpaid) and nets out refunds', async () => {
      const m = await load();
      const d = await m.getDashboard(new Date('2031-06-15T10:00:00Z'));
      expect(d.kpis.today).toEqual({ revenueBani: 10_000, orders: 1, averageBani: 10_000 });
      expect(d.kpis.week).toEqual({ revenueBani: 25_000, orders: 2, averageBani: 12_500 });
      expect(d.kpis.month.orders).toBe(2);
      expect(d.kpis.year).toEqual({ revenueBani: 55_000, orders: 3, averageBani: 18_333 });
      expect(d.series).toHaveLength(30);
      expect(d.series.at(-1)).toMatchObject({ day: '2031-06-15', revenueBani: 10_000, orders: 1 });
      expect(d.series.at(-2)).toMatchObject({ day: '2031-06-14', revenueBani: 15_000, orders: 1 });
    });

    it('the tax monitor uses the turnover without VAT and refunds, the newest rate and the saved limits', async () => {
      const m = await load();
      let d = await m.getDashboard(new Date('2031-06-15T10:00:00Z'));
      expect(d.monitor.year).toBe(2031);
      expect(d.monitor.rateDate).toBe('2031-06-14');
      expect(d.monitor.rateSource).toBe('bnr');
      const by = (x: typeof d) => Object.fromEntries(x.monitor.items.map((i) => [i.key, i]));
      // turnover 10 000 + (20 000 - 5 000 - 1 000) + 30 000 = 54 000 bani = 540 RON = 108 EUR
      expect(by(d).roSme).toMatchObject({ amount: 54_000, limit: 39_500_000, percentTenths: 1 });
      expect(by(d).euDistance).toMatchObject({
        amount: 10_800,
        limit: 1_000_000,
        percentTenths: 10,
      });
      expect(by(d).hufFlat).toMatchObject({ amount: 43_200, limit: 19_368_000 });
      expect(await m.getTaxLimits()).toEqual({
        euDistanceEur: 10_000,
        roSmeRon: 395_000,
        euSmeEur: 100_000,
        hufFlat: 19_368_000,
      });
      // the owner lowers the limits: 108 EUR of 120 EUR is 90 % -> yellow; of 110 EUR 98 % -> red
      const admin = (await prisma.adminUser.findFirstOrThrow()).id;
      await m.saveTaxLimits(admin, {
        euDistanceEur: 120,
        roSmeRon: 395_000,
        euSmeEur: 110,
        hufFlat: 19_368_000,
      });
      d = await m.getDashboard(new Date('2031-06-15T10:00:00Z'));
      expect(by(d).euDistance).toMatchObject({ percentTenths: 900, level: 'warn' });
      expect(by(d).euSme).toMatchObject({ percentTenths: 981, level: 'danger' });
      expect(by(d).roSme!.level).toBe('ok');
      expect(
        await prisma.auditLog.count({ where: { action: 'settings.tax_limits' } }),
      ).toBeGreaterThan(0);
    });

    it('the todo counters follow new, waiting and failed orders and failed integration runs', async () => {
      const m = await load();
      const before = (await m.getDashboard()).todos;
      await insertOrder({
        tag: 'n1',
        at: new Date().toISOString(),
        status: 'CONFIRMED',
        total: 1_000,
      });
      await insertOrder({
        tag: 'n2',
        at: new Date().toISOString(),
        status: 'CONFIRMED',
        total: 1_000,
        forwardAttempts: 99,
      });
      await m.recordRun({ connection: 'INVOICING', job: 'invoice', ok: false, error: 'x' });
      const after = (await m.getDashboard()).todos;
      expect(after.newOrders - before.newOrders).toBe(2);
      expect(after.waitingForward - before.waitingForward).toBe(1);
      expect(after.failedForwards - before.failedForwards).toBe(1);
      expect(after.failedSyncs - before.failedSyncs).toBe(1);
    });
  });

  describe('reports (S3.5)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      const [rep, params] = await Promise.all([
        import('../../src/server/admin/reports'),
        import('../../src/server/admin/report-params'),
      ]);
      return { ...rep, ...params };
    };
    const orderIds: string[] = [];
    let couponId = '';
    let products: { id: string }[] = [];
    let fxBefore: unknown;
    let hadFx = false;

    async function order(o: {
      tag: string;
      created: string;
      shipped: string | null;
      status: string;
      total: number;
      items: {
        product: number;
        sku: string;
        name: string;
        qty: number;
        line: number;
        hufCost: number | null;
        packaging: { material: string; grams: number }[];
      }[];
    }) {
      const id = `rpt-${RUN}-${o.tag}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty",
           "shipCity", "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "paymentMethod", "paymentStatus",
           "shippingMethodCode", "shippingMethodName", "termsAcceptedAt", "shippedAt", "createdAt", "updatedAt")
         VALUES ($1, $1, $2::"OrderStatus", 'ro', $3, '+40721000111', 'Ana', 'Rpt', 'Cluj', 'Cluj-Napoca', 'Strada 1', '400114',
           'HU_SUBJECT_EXEMPT', $4, $4, 'COD', 'COD', 'courier', 'Curier', now(), $5::timestamptz, $6::timestamptz, now())`,
        id,
        o.status,
        `rpt-${RUN}-${o.tag}@example.ro`,
        o.total,
        o.shipped,
        o.created,
      );
      let n = 0;
      for (const it of o.items)
        await prisma.$executeRawUnsafe(
          `INSERT INTO "OrderItem" (id, "orderId", "productId", sku, name, quantity, "unitPriceBani", "lineTotalBani",
             "supplierPriceHuf", "packagingSnapshot")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
          `${id}-i${n++}`,
          id,
          products[it.product]!.id,
          it.sku,
          it.name,
          it.qty,
          Math.round(it.line / it.qty),
          it.line,
          it.hufCost,
          JSON.stringify(it.packaging),
        );
      orderIds.push(id);
      return id;
    }

    beforeAll(async () => {
      products = await prisma.product.findMany({
        take: 2,
        orderBy: { sku: 'asc' },
        select: { id: true },
      });
      const row = await prisma.setting.findUnique({ where: { key: 'fx.source' } });
      hadFx = !!row;
      fxBefore = row?.value;
      await prisma.setting.upsert({
        where: { key: 'fx.source' },
        create: { key: 'fx.source', value: 'BNR' },
        update: { value: 'BNR' },
      });
      // 80 HUF per RON = 12 500 micro-RON per HUF, newest rate of all
      await prisma.exchangeRate.upsert({
        where: {
          date_pair_source: { date: new Date('2032-05-01'), pair: 'HUF_RON', source: 'bnr' },
        },
        create: { date: new Date('2032-05-01'), pair: 'HUF_RON', rate: 0.0125, source: 'bnr' },
        update: { rate: 0.0125 },
      });
      await prisma.exchangeRate.upsert({
        where: {
          date_pair_source: { date: new Date('2032-05-01'), pair: 'EUR_RON', source: 'bnr' },
        },
        create: { date: new Date('2032-05-01'), pair: 'EUR_RON', rate: 5, source: 'bnr' },
        update: { rate: 5 },
      });
      const packA = [
        { material: 'Carton', grams: 300 },
        { material: 'plastic', grams: 20 },
      ];
      const packB = [
        { material: ' carton ', grams: 150 },
        { material: 'Plastic', grams: 5 },
      ];
      await order({
        tag: 'o1',
        created: '2032-05-09T10:00:00Z',
        shipped: '2032-05-10T10:00:00Z',
        status: 'SHIPPED',
        total: 35_000,
        items: [
          {
            product: 0,
            sku: 'RPT-A',
            name: 'Troler A',
            qty: 2,
            line: 20_000,
            hufCost: 4000,
            packaging: packA,
          },
          {
            product: 1,
            sku: 'RPT-B',
            name: 'Rucsac B',
            qty: 3,
            line: 15_000,
            hufCost: null,
            packaging: packB,
          },
        ],
      });
      await order({
        tag: 'o2',
        created: '2032-05-19T10:00:00Z',
        shipped: '2032-05-20T10:00:00Z',
        status: 'DELIVERED',
        total: 10_000,
        items: [
          {
            product: 0,
            sku: 'RPT-A',
            name: 'Troler A',
            qty: 1,
            line: 10_000,
            hufCost: 4000,
            packaging: packA,
          },
        ],
      });
      // placed in May, shipped in June: sales of May, packaging of June
      await order({
        tag: 'o3',
        created: '2032-05-30T10:00:00Z',
        shipped: '2032-06-02T10:00:00Z',
        status: 'SHIPPED',
        total: 10_000,
        items: [
          {
            product: 0,
            sku: 'RPT-A',
            name: 'Troler A',
            qty: 1,
            line: 10_000,
            hufCost: 4000,
            packaging: packA,
          },
        ],
      });
      await order({
        tag: 'o4',
        created: '2032-05-12T10:00:00Z',
        shipped: '2032-05-13T10:00:00Z',
        status: 'CANCELLED',
        total: 99_999,
        items: [
          {
            product: 0,
            sku: 'RPT-A',
            name: 'Troler A',
            qty: 5,
            line: 50_000,
            hufCost: 4000,
            packaging: packA,
          },
        ],
      });
      const coupon = await prisma.coupon.create({
        data: { code: `RPT${RUN}`.toUpperCase(), type: 'FIXED', value: 1000 },
      });
      couponId = coupon.id;
      for (const [tag, at, amount] of [
        ['o1', '2032-05-09T10:00:00Z', 1000],
        ['o2', '2032-05-19T10:00:00Z', 500],
        ['o3', '2032-06-01T10:00:00Z', 700],
      ] as const)
        await prisma.couponRedemption.create({
          data: {
            couponId,
            orderId: `rpt-${RUN}-${tag}`,
            email: `rpt-${RUN}-${tag}@example.ro`,
            amountBani: amount,
            createdAt: new Date(at),
          },
        });
    });
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      await prisma.coupon.deleteMany({ where: { id: couponId } });
      await prisma.exchangeRate.deleteMany({
        where: { date: new Date('2032-05-01'), source: 'bnr' },
      });
      if (hadFx)
        await prisma.setting.update({
          where: { key: 'fx.source' },
          data: { value: fxBefore as never },
        });
      else await prisma.setting.deleteMany({ where: { key: 'fx.source' } });
    });

    const may = async () => {
      const m = await load();
      const p = m.readReportParams({ month: '2032-05' });
      expect(p.range).not.toBeNull();
      return { m, range: p.range! };
    };

    it('the EPR report gives the right kilograms per material for the shipping month (and only for it)', async () => {
      const { m, range } = await may();
      const rows = await m.reportCsvRows('epr', range, 'hu', 'x');
      const norm = rows.map((r) => [r[0]!.toLowerCase(), r[1], r[2]]);
      // A: 3 units x (300 carton, 20 plastic), B: 3 units x (150 carton, 5 plastic); the cancelled and the June shipment are out
      expect(norm).toEqual([
        ['material', 'grams', 'kg'],
        ['carton', '1350', '1.350'],
        ['plastic', '75', '0.075'],
        ['total', '1425', '1.425'],
      ]);
      const detail = await m.reportCsvRows('epr-detail', range, 'hu', 'x');
      expect(detail.length).toBe(1 + 4);
      const june = await m.getEprReport(m.readReportParams({ month: '2032-06' }).range!);
      expect(june.byMaterial.map((x) => x.grams).sort((a, b) => a - b)).toEqual([20, 300]);
      expect(june.unitsWithoutData).toBe(0);
    });

    it('sales are grouped by product and category from the placed orders, without cancelled ones', async () => {
      const { m, range } = await may();
      const s = await m.getSalesReport(range, 'hu', 'Nincs');
      const a = s.byProduct.find((x) => x.sku === 'RPT-A')!;
      const b = s.byProduct.find((x) => x.sku === 'RPT-B')!;
      expect(a).toMatchObject({ units: 4, orders: 3, netBani: 40_000 });
      expect(b).toMatchObject({ units: 3, orders: 1, netBani: 15_000 });
      expect(s.totals.orders).toBeGreaterThanOrEqual(3);
      const csv = await m.reportCsvRows('sales', range, 'hu', 'Nincs');
      expect(csv[0]).toEqual(['sku', 'product', 'units', 'orders', 'net_revenue_ron']);
      expect(csv.find((r) => r[0] === 'RPT-A')).toEqual(['RPT-A', 'Troler A', '4', '3', '400.00']);
      expect((await m.reportCsvRows('sales-categories', range, 'hu', 'Nincs'))[0]).toEqual([
        'category',
        'units',
        'orders',
        'net_revenue_ron',
      ]);
    });

    it('the margin uses the saved supplier price and the current rate; unknown costs stay out', async () => {
      const { m, range } = await may();
      const r = await m.getMarginReport(range, 'hu');
      expect(r.rateMicro).toBe(12_500);
      // 4000 HUF at 0.0125 = 50 RON = 5000 bani per unit; 4 units cost 20 000 against 40 000 net
      expect(r.rows.find((x) => x.sku === 'RPT-A')).toMatchObject({
        units: 4,
        netBani: 40_000,
        costBani: 20_000,
        marginBani: 20_000,
        marginPercent: 50,
      });
      expect(r.rows.find((x) => x.sku === 'RPT-B')).toMatchObject({
        units: 0,
        unitsWithoutCost: 3,
      });
      const csv = await m.reportCsvRows('margin', range, 'hu', 'x');
      expect(csv.find((x) => x[0] === 'RPT-A')).toEqual([
        'RPT-A',
        'Troler A',
        '4',
        '400.00',
        '200.00',
        '200.00',
        '50.0',
        '0',
      ]);
    });

    it('coupon usage follows the redemption date', async () => {
      const { m, range } = await may();
      const rows = await m.getCouponReport(range);
      expect(rows.find((x) => x.couponId === couponId)).toMatchObject({
        uses: 2,
        discountBani: 1500,
        orderTotalBani: 45_000,
      });
      const june = await m.getCouponReport(m.readReportParams({ month: '2032-06' }).range!);
      expect(june.find((x) => x.couponId === couponId)).toMatchObject({
        uses: 1,
        discountBani: 700,
      });
    });

    it('the monthly tax report adds the months up and converts the running total', async () => {
      const m = await load();
      const r = await m.getTaxMonthlyReport(2032);
      expect(r.rows).toHaveLength(12);
      expect(r.rateDate).toBe('2032-05-01');
      const may = r.rows[4]!;
      // 35 000 + 10 000 + 10 000 bani (the cancelled order is no sale)
      expect(may).toMatchObject({ month: '2032-05', turnoverBani: 55_000, cumulativeBani: 55_000 });
      expect(r.rows[3]!.cumulativeBani).toBe(0);
      expect(may.items.find((i) => i.key === 'euDistance')).toMatchObject({ amount: 11_000 });
      expect(r.rows[11]!.cumulativeBani).toBe(55_000);
    });

    it('the loyalty liability is the redeemable points times the point value', async () => {
      const m = await load();
      const l = await m.getLoyaltyReport();
      expect(l.availableBani).toBe(l.availablePoints * l.pointValueBani);
      expect(l.pendingBani).toBe(l.pendingPoints * l.pointValueBani);
      expect(l.accounts).toBeGreaterThanOrEqual(l.accountsWithBalance);
    });

    it('rejects malformed periods and lets dates win over the month', async () => {
      const m = await load();
      expect(m.readReportParams({ month: '2032-13' }).range).toBeNull();
      expect(m.readReportParams({ from: '2032-05-10', to: '2032-05-09' }).range).toBeNull();
      const p = m.readReportParams({ month: '2032-01', from: '2032-05-01', to: '2032-05-31' });
      expect(p.slug).toBe('2032-05-01_2032-05-31');
      expect(p.range!.from.toISOString()).toBe('2032-04-30T21:00:00.000Z');
    });
  });
  describe('translations overview (S3.6)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      return import('../../src/server/admin/translations');
    };
    const bannerIds: string[] = [];
    const messageIds: string[] = [];

    afterAll(async () => {
      await prisma.banner.deleteMany({ where: { id: { in: bannerIds } } });
      await prisma.announcementBarMessage.deleteMany({ where: { id: { in: messageIds } } });
    });

    it('lists banners with the languages they still miss and drops them once translated', async () => {
      const { listTranslationItems } = await load();
      const banner = await prisma.banner.create({
        data: {
          translations: { create: [{ locale: 'ro', title: `Reducere ${RUN}` }] },
        },
      });
      bannerIds.push(banner.id);
      const find = async () =>
        (await listTranslationItems('banners')).find((i) => i.id === banner.id)!;

      let item = await find();
      expect(item.label).toBe(`Reducere ${RUN}`);
      expect(item.missing).toEqual(['hu', 'en']);
      expect(item.href).toBe(`/admin/homepage/banners/${banner.id}`);

      await prisma.bannerTranslation.create({
        data: { bannerId: banner.id, locale: 'hu', title: `Akció ${RUN}` },
      });
      await prisma.bannerTranslation.create({
        data: { bannerId: banner.id, locale: 'en', title: '   ' },
      });
      item = await find();
      expect(item.missing).toEqual(['en']);

      await prisma.bannerTranslation.update({
        where: { bannerId_locale: { bannerId: banner.id, locale: 'en' } },
        data: { title: `Sale ${RUN}` },
      });
      expect((await find()).missing).toEqual([]);
    });

    it('flags an announcement line without a Hungarian text', async () => {
      const { listTranslationItems } = await load();
      const m = await prisma.announcementBarMessage.create({
        data: {
          translations: {
            create: [
              { locale: 'ro', text: `Livrare gratuită ${RUN}` },
              { locale: 'en', text: `Free delivery ${RUN}` },
            ],
          },
        },
      });
      messageIds.push(m.id);
      const item = (await listTranslationItems('announcements')).find((i) => i.id === m.id)!;
      expect(item.missing).toEqual(['hu']);
    });

    it('applies the product rule: a name plus a short or long description', async () => {
      const { listTranslationItems } = await load();
      const products = await listTranslationItems('products');
      expect(products.length).toBeGreaterThan(0);
      const seeded = await prisma.productTranslation.findFirst({
        where: { locale: 'en', descriptionShort: { not: null } },
        select: { productId: true },
      });
      expect(seeded).not.toBeNull();
      expect(products.find((p) => p.id === seeded!.productId)?.missing).not.toContain('en');
    });

    it('builds the overview with a summary per type', async () => {
      const { getTranslationOverview } = await load();
      const { overview, items } = await getTranslationOverview();
      expect(overview.map((o) => o.key)).toContain('shipping');
      const banners = overview.find((o) => o.key === 'banners')!.summary;
      expect(banners.total).toBe(items.banners.length);
      expect(banners.incomplete).toBe(items.banners.filter((i) => i.missing.length > 0).length);
    });
  });
  describe('COD reconciliation (S4.4)', () => {
    const RUN = Date.now().toString(36);
    const load = async () => {
      process.env.DATABASE_URL = url;
      process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
      const [cod, reports] = await Promise.all([
        import('../../src/server/admin/cod'),
        import('../../src/server/admin/reports'),
      ]);
      return { ...cod, ...reports };
    };
    const adminId = async () => (await prisma.adminUser.findFirstOrThrow()).id;
    const ids: string[] = [];
    // A quiet month far from the seeded data, so only these orders are in the range.
    const RANGE = { from: new Date('2031-03-01T00:00:00Z'), to: new Date('2031-04-01T00:00:00Z') };

    async function order(
      tag: string,
      o: { method: 'COD' | 'CARD'; status: string; total: number; delivered: string | null },
    ) {
      const id = `cod-${RUN}-${tag}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty",
           "shipCity", "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "paymentMethod", "paymentStatus",
           "shippingMethodCode", "shippingMethodName", "termsAcceptedAt", "deliveredAt", "updatedAt")
         VALUES ($1, $1, $2::"OrderStatus", 'ro', $3, '+40721000111', 'Ana', 'Cod', 'Cluj', 'Cluj-Napoca', 'Strada 1', '400114',
           'HU_SUBJECT_EXEMPT', $4, $4, $5::"PaymentMethod", 'PENDING', 'courier', 'Curier', now(), $6::timestamptz, now())`,
        id,
        o.status,
        `cod-${RUN}-${tag}@example.ro`,
        o.total,
        o.method,
        o.delivered,
      );
      ids.push(id);
      return id;
    }
    afterAll(async () => {
      await prisma.order.deleteMany({ where: { id: { in: ids } } });
    });

    it('lists delivered COD orders of the range with exact totals, ignoring card, undelivered and other months', async () => {
      const m = await load();
      await order('a', {
        method: 'COD',
        status: 'DELIVERED',
        total: 24_990,
        delivered: '2031-03-02T10:00:00Z',
      });
      await order('b', {
        method: 'COD',
        status: 'CLOSED',
        total: 15_050,
        delivered: '2031-03-15T10:00:00Z',
      });
      await order('c', {
        method: 'COD',
        status: 'DELIVERED',
        total: 9_900,
        delivered: '2031-03-31T20:00:00Z',
      });
      await order('card', {
        method: 'CARD',
        status: 'DELIVERED',
        total: 50_000,
        delivered: '2031-03-10T10:00:00Z',
      });
      await order('ship', { method: 'COD', status: 'SHIPPED', total: 7_000, delivered: null });
      await order('ret', {
        method: 'COD',
        status: 'RETURN_IN_PROGRESS',
        total: 8_000,
        delivered: '2031-03-12T10:00:00Z',
      });
      await order('apr', {
        method: 'COD',
        status: 'DELIVERED',
        total: 6_000,
        delivered: '2031-04-02T10:00:00Z',
      });
      const r = await m.getCodReport(RANGE, 'all');
      expect(r.rows.map((x) => x.totalBani)).toEqual([24_990, 15_050, 9_900]);
      expect(r.summary).toMatchObject({
        count: 3,
        totalBani: 49_940,
        outstandingBani: 49_940,
        receivedBani: 0,
      });
    });

    it('marking orders received moves them between the totals and is reversible', async () => {
      const m = await load();
      const admin = await adminId();
      expect(await m.setCodSettlement(admin, [ids[0]!, ids[1]!, ids[3]!], 'RECEIVED')).toBe(2); // the card order is ignored
      let r = await m.getCodReport(RANGE, 'all');
      expect(r.summary).toMatchObject({
        receivedCount: 2,
        receivedBani: 40_040,
        outstandingCount: 1,
        outstandingBani: 9_900,
      });
      expect((await m.getCodReport(RANGE, 'outstanding')).rows.map((x) => x.totalBani)).toEqual([
        9_900,
      ]);
      expect((await m.getCodReport(RANGE, 'received')).rows).toHaveLength(2);
      expect(r.rows.find((x) => x.receivedAt)).toBeTruthy();
      // marking again changes nothing
      expect(await m.setCodSettlement(admin, [ids[0]!], 'RECEIVED')).toBe(0);
      expect(await m.setCodSettlement(admin, [ids[0]!], 'WITH_SUPPLIER')).toBe(1);
      r = await m.getCodReport(RANGE, 'all');
      expect(r.summary).toMatchObject({ receivedBani: 15_050, outstandingBani: 34_890 });
      expect(r.rows[0]!.receivedAt).toBeNull();
      const audit = await prisma.auditLog.findFirst({
        where: { action: 'cod.settlement' },
        orderBy: { createdAt: 'desc' },
      });
      expect(audit?.adminUserId).toBe(admin);
    });

    it('does not touch orders that are not delivered COD orders', async () => {
      const m = await load();
      expect(await m.setCodSettlement(await adminId(), [ids[4]!, ids[5]!], 'RECEIVED')).toBe(0);
      expect(await m.setCodSettlement(await adminId(), [], 'RECEIVED')).toBe(0);
    });

    it('the GLS tracking link template is a setting with a default', async () => {
      process.env.DATABASE_URL = url;
      const [settings, form, store] = await Promise.all([
        import('../../src/server/admin/settings'),
        import('../../src/domain/settings-form'),
        import('../../src/server/store-settings'),
      ]);
      const before = await prisma.setting.findUnique({ where: { key: 'shipping.glsTrackingUrl' } });
      try {
        const base = { holidays: '', limitedThreshold: '3' };
        const { data } = form.validateMiscForm({
          ...base,
          glsTrackingUrl: 'https://gls.example/t?m={number}',
        });
        await settings.saveMisc(await adminId(), data!);
        expect(await store.getGlsTrackingTemplate()).toBe('https://gls.example/t?m={number}');
        const reset = form.validateMiscForm({ ...base, glsTrackingUrl: '' }).data!;
        await settings.saveMisc(await adminId(), reset);
        expect(await store.getGlsTrackingTemplate()).toContain('{number}');
        expect(await store.getGlsTrackingTemplate()).not.toContain('gls.example');
      } finally {
        await prisma.setting.deleteMany({ where: { key: 'shipping.glsTrackingUrl' } });
        if (before)
          await prisma.setting.create({
            data: { key: before.key, value: before.value as never, encrypted: before.encrypted },
          });
      }
    });

    it('exports the report as CSV rows with decimal amounts', async () => {
      const m = await load();
      const rows = await m.reportCsvRows('cod', RANGE, 'hu', '');
      expect(rows[0]).toContain('total_ron');
      expect(rows).toHaveLength(4);
      expect(rows[1]).toContain('249.90');
    });
  });
});
