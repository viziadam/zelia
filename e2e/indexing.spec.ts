import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(150_000);
// Archived products, redirects and the 404 log are global state: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('filtered category URLs are noindex and point at the base page; the base page is indexable', async ({
  page,
}) => {
  await page.goto('/genti?culoare=negru');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/genti$/);
  await page.goto('/genti');
  const robots = page.locator('meta[name="robots"]');
  if ((await robots.count()) > 0) {
    await expect(robots.first()).not.toHaveAttribute('content', /noindex/);
  }
});

test('the Romanian sitemap lists product images and a lastmod for home and categories', async ({
  request,
}) => {
  const xml = await (await request.get('/sitemaps/ro.xml')).text();
  expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
  expect(xml).toMatch(/<image:image><image:loc>[^<]+<\/image:loc>/);
  const urls = [...xml.matchAll(/<url>.*?<\/url>/gs)].map((m) => m[0]);
  const home = urls.find((u) => /<loc>https?:\/\/[^/<]+\/?<\/loc>/.test(u));
  expect(home, 'home entry').toBeTruthy();
  expect(home).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  const category = urls.find((u) => /<loc>[^<]*\/genti<\/loc>/.test(u));
  expect(category).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('an archived product answers 301 to its category, or 410 when the setting says so', async ({
  request,
}) => {
  const row = (
    await db.query<{ id: string; slug: string; status: string }>(
      `SELECT p.id, t.slug, p.status FROM "Product" p
       JOIN "ProductTranslation" t ON t."productId" = p.id AND t.locale = 'ro'
       JOIN "ProductCategory" pc ON pc."productId" = p.id AND pc."isPrimary"
       WHERE p.status = 'ACTIVE' ORDER BY p.sku DESC LIMIT 1`,
    )
  ).rows[0]!;
  const before = await db.query(`SELECT * FROM "Setting" WHERE key = 'seo.removedProducts'`);
  await db.query(`UPDATE "Product" SET status = 'ARCHIVED' WHERE id = $1`, [row.id]);
  try {
    // the proxy caches the archived list for a few seconds
    await expect(async () => {
      const res = await request.get(`/p/${row.slug}`, { maxRedirects: 0 });
      expect(res.status()).toBe(301);
      expect(res.headers().location).toMatch(/^(https?:\/\/[^/]+)?\/[a-z0-9-]/);
      expect(res.headers().location).not.toContain('/p/');
    }).toPass({ timeout: 20_000 });

    await db.query(
      `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ('seo.removedProducts', '"gone"', false, now())
       ON CONFLICT (key) DO UPDATE SET value = '"gone"'`,
    );
    await expect(async () => {
      const res = await request.get(`/p/${row.slug}`, { maxRedirects: 0 });
      expect(res.status()).toBe(410);
    }).toPass({ timeout: 20_000 });
  } finally {
    await db.query(`UPDATE "Product" SET status = $2 WHERE id = $1`, [row.id, row.status]);
    await db.query(`DELETE FROM "Setting" WHERE key = 'seo.removedProducts'`);
    for (const r of before.rows) {
      await db.query(
        `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ($1, $2, $3, now()) ON CONFLICT (key) DO NOTHING`,
        [r.key, JSON.stringify(r.value), r.encrypted],
      );
    }
  }
  // active again: the page is back
  await expect(async () => {
    expect((await request.get(`/p/${row.slug}`, { maxRedirects: 0 })).status()).toBe(200);
  }).toPass({ timeout: 20_000 });
});

test('a missing address lands in the 404 list and one click turns it into a 301', async ({
  page,
  request,
}) => {
  const missing = `/p/e2e-missing-${Date.now().toString(36)}`;
  const asked = encodeURI(missing);
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    expect((await page.goto(missing))?.status()).toBe(404);
    await expect(async () => {
      const r = await db.query(`SELECT count FROM "NotFoundLog" WHERE path = $1`, [asked]);
      expect(r.rows.length).toBe(1);
    }).toPass({ timeout: 15_000 });
    // scanner noise is not logged
    await page.goto('/wp-login.php');
    expect(
      (await db.query(`SELECT 1 FROM "NotFoundLog" WHERE path LIKE '%wp-login%'`)).rowCount,
    ).toBe(0);

    await login(page, owner.email, owner.secret);
    await page.goto('/admin/seo/404');
    const row = page.getByTestId('nf-row').filter({ hasText: 'e2e-missing' });
    await expect(row).toHaveCount(1);
    await row.getByLabel('Új cím').fill('/genti');
    await expect(async () => {
      await row.getByRole('button', { name: 'Átirányítás' }).click({ timeout: 2000 });
      await expect(page.getByTestId('nf-row').filter({ hasText: 'e2e-missing' })).toHaveCount(0, {
        timeout: 3000,
      });
    }).toPass();

    const stored = await db.query<{ toPath: string; statusCode: number }>(
      `SELECT "toPath", "statusCode" FROM "Redirect" WHERE "fromPath" = $1`,
      [asked],
    );
    expect(stored.rows[0]).toMatchObject({ toPath: '/genti', statusCode: 301 });
    await expect(async () => {
      const res = await request.get(missing, { maxRedirects: 0 });
      expect(res.status()).toBe(301);
    }).toPass({ timeout: 20_000 });
  } finally {
    await db.query(`DELETE FROM "Redirect" WHERE "fromPath" = $1`, [asked]);
    await db.query(`DELETE FROM "NotFoundLog" WHERE path = $1`, [asked]);
    await deleteAdmin(owner.id);
  }
});

test('IndexNow: without a key it is "not connected"; with a key the key file is served at the root', async ({
  page,
  request,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const key = `e2ekey${Date.now().toString(36)}`;
  const before = await db.query(`SELECT * FROM "Setting" WHERE key = 'seo.indexNowKey'`);
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/settings/seo');
    const form = page.getByRole('form', { name: 'Indexelés' });
    await expect(form.getByTestId('indexnow-status')).toContainText('nincs bekötve');
    expect((await request.get(`/${key}.txt`)).status()).toBe(404);

    await form.getByLabel('IndexNow-kulcs (nem kötelező)').fill('rövid!');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('Érvénytelen érték.').first()).toBeVisible({ timeout: 2500 });
    }).toPass();

    await form.getByLabel('IndexNow-kulcs (nem kötelező)').fill(key);
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();

    const file = await request.get(`/${key}.txt`);
    expect(file.status()).toBe(200);
    expect(await file.text()).toBe(key);
    expect((await request.get('/otherkey123.txt')).status()).toBe(404);
  } finally {
    await db.query(`DELETE FROM "Setting" WHERE key = 'seo.indexNowKey'`);
    for (const r of before.rows) {
      await db.query(
        `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ($1, $2, $3, now()) ON CONFLICT (key) DO NOTHING`,
        [r.key, JSON.stringify(r.value), r.encrypted],
      );
    }
    await deleteAdmin(owner.id);
  }
});
