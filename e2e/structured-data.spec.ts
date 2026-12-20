import { expect, test, type Page } from '@playwright/test';
import { jsonLdNodes, missingRequired } from '../src/domain/structured-data';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);
// One test writes the global logo/social settings.
test.describe.configure({ mode: 'serial' });

type Node = Record<string, unknown>;

/** Every JSON-LD block of a page, parsed (a block that is not valid JSON fails the test). */
async function blocks(page: Page, path: string): Promise<Node[]> {
  await page.goto(path);
  const raw = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(raw.length, `${path} has JSON-LD`).toBeGreaterThan(0);
  return raw.flatMap((r) => jsonLdNodes(JSON.parse(r)) as Node[]);
}

const byType = (nodes: Node[], type: string) => nodes.filter((n) => n['@type'] === type);

test('a product page has Product (offer with shipping, returns), BreadcrumbList; required fields present', async ({
  page,
}) => {
  const slug = (
    await db.query<{ slug: string }>(
      `SELECT t.slug FROM "Product" p JOIN "ProductTranslation" t ON t."productId" = p.id AND t.locale = 'ro'
       WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
    )
  ).rows[0]!.slug;
  const nodes = await blocks(page, `/p/${slug}`);
  for (const n of nodes) expect(missingRequired(n), JSON.stringify(n['@type'])).toEqual([]);

  const product = byType(nodes, 'Product')[0]!;
  const offer = product.offers as Node;
  expect(offer.priceCurrency).toBe('RON');
  const shipping = offer.shippingDetails as Node;
  expect(shipping['@type']).toBe('OfferShippingDetails');
  expect((shipping.shippingDestination as Node).addressCountry).toBe('RO');
  expect((shipping.shippingRate as Node).currency).toBe('RON');
  expect(String((shipping.shippingRate as Node).value)).toMatch(/^\d+\.\d{2}$/);
  const policy = offer.hasMerchantReturnPolicy as Node;
  expect(policy.merchantReturnDays).toBe(14);
  expect(policy.applicableCountry).toBe('RO');

  const crumbs = byType(nodes, 'BreadcrumbList')[0]!;
  const items = crumbs.itemListElement as Node[];
  expect(items.length).toBeGreaterThanOrEqual(2);
  expect(items.map((i) => i.position)).toEqual(items.map((_, i) => i + 1));
});

test('a promotion adds priceValidUntil to the offer', async ({ page }) => {
  const row = (
    await db.query<{ id: string; slug: string }>(
      `SELECT p.id, t.slug FROM "Product" p JOIN "ProductTranslation" t ON t."productId" = p.id AND t.locale = 'ro'
       WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
    )
  ).rows[0]!;
  const promo = (
    await db.query<{ id: string }>(
      `INSERT INTO "Promotion" (id, type, value, "startsAt", "endsAt", "showCountdown", enabled)
       VALUES ('e2e-s52-promo', 'PERCENT', 1000, now() - interval '1 day', now() + interval '10 days', false, true)
       RETURNING id`,
    )
  ).rows[0]!;
  await db.query(
    `INSERT INTO "PromotionTranslation" ("promotionId", locale, name) VALUES ($1, 'ro', 'E2E S5.2')`,
    [promo.id],
  );
  await db.query(
    `INSERT INTO "PromotionTarget" (id, "promotionId", "productId") VALUES ('e2e-s52-target', $1, $2)`,
    [promo.id, row.id],
  );
  try {
    const nodes = await blocks(page, `/p/${row.slug}`);
    const offer = byType(nodes, 'Product')[0]!.offers as Node;
    expect(String(offer.priceValidUntil)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  } finally {
    await db.query(`DELETE FROM "Promotion" WHERE id = $1`, [promo.id]);
  }
});

test('a category page has an ItemList of its products and a BreadcrumbList', async ({ page }) => {
  const nodes = await blocks(page, '/genti');
  for (const n of nodes) expect(missingRequired(n)).toEqual([]);
  const list = byType(nodes, 'ItemList')[0]!;
  const items = list.itemListElement as Node[];
  expect(items.length).toBeGreaterThan(0);
  expect(list.numberOfItems).toBe(items.length);
  for (const it of items) {
    expect(String(it.url)).toMatch(/^https?:\/\/.+\/p\//);
    expect(String(it.name).length).toBeGreaterThan(1);
  }
  expect(items.map((i) => i.position)).toEqual(items.map((_, i) => i + 1));
  expect(byType(nodes, 'BreadcrumbList')).toHaveLength(1);
});

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('the home page has Organization and WebSite; logo and social links come from the settings', async ({
  page,
}) => {
  const bare = await blocks(page, '/');
  const org0 = byType(bare, 'Organization')[0]!;
  expect(missingRequired(org0)).toEqual([]);
  expect(byType(bare, 'WebSite')).toHaveLength(1);
  expect(org0).not.toHaveProperty('sameAs');

  const owner = await createAdmin('OWNER', { enrolled: true });
  const before = await db.query(
    `SELECT * FROM "Setting" WHERE key IN ('store.logoUrl', 'store.sameAs')`,
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/settings/store');
    const form = page.getByRole('form', { name: 'Online jelenlét (Google)' });
    await form.getByLabel('Logó címe').fill('javascript:alert(1)');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('Érvénytelen érték.').first()).toBeVisible({ timeout: 2500 });
    }).toPass();
    await form.getByLabel('Logó címe').fill('/uploads/logo-test.png');
    await form
      .getByLabel('Közösségi profilok (soronként egy)')
      .fill('https://www.facebook.com/e2e-shop\nhttps://www.instagram.com/e2e-shop');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();

    const org = byType(await blocks(page, '/'), 'Organization')[0]!;
    expect((org.logo as Node).url).toMatch(/\/uploads\/logo-test\.png$/);
    expect(org.sameAs).toEqual([
      'https://www.facebook.com/e2e-shop',
      'https://www.instagram.com/e2e-shop',
    ]);
  } finally {
    await db.query(`DELETE FROM "Setting" WHERE key IN ('store.logoUrl', 'store.sameAs')`);
    for (const r of before.rows) {
      await db.query(
        `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ($1, $2, $3, now()) ON CONFLICT (key) DO NOTHING`,
        [r.key, JSON.stringify(r.value), r.encrypted],
      );
    }
    await deleteAdmin(owner.id);
  }
});
