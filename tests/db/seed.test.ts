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
});
