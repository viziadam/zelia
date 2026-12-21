import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { PASSWORD, createAdmin, currentCode, deleteAdmin } from './support/admin-users';

// Own pool (never ended here: the process exit closes it).
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg';
const RUN = Date.now().toString(36);
const emailFor = (tag: string) => `e2e-attr-${RUN}-${tag}@example.test`;

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email LIKE $1`, [`e2e-attr-${RUN}-%@example.test`]);
});

async function placeOrder(page: Page, email: string) {
  await page.goto(COSMETIC);
  const button = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  await page.goto('/finalizare-comanda');
  await page.getByLabel('Prenume', { exact: true }).fill('Ana');
  await page.getByLabel('Nume', { exact: true }).fill('Popescu');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Telefon', { exact: true }).fill('0721 234 567');
  await page.getByLabel('Județ').selectOption('Cluj');
  await page.getByLabel('Localitate', { exact: true }).fill('Cluj-Napoca');
  await page.getByLabel('Stradă și număr', { exact: true }).fill('Strada Memorandumului 10');
  await page.getByLabel('Cod poștal', { exact: true }).fill('400114');
  await page.getByRole('radio', { name: /Ramburs/ }).check();
  await page.getByLabel(/Am citit și accept/).check();
  await page.getByRole('button', { name: 'Plasează comanda cu obligație de plată' }).click();
  await expect(page).toHaveURL(/\/comanda\/[\w-]+\/confirmare$/);
}

const attribution = async (email: string) =>
  (
    await db.query<{
      utmSource: string | null;
      utmMedium: string | null;
      utmCampaign: string | null;
      channel: string | null;
    }>(`SELECT "utmSource", "utmMedium", "utmCampaign", channel FROM "Order" WHERE email = $1`, [
      email,
    ])
  ).rows[0];

test('a tagged visit is saved on the order, without a cookie, and the first touch is kept', async ({
  page,
  context,
}) => {
  const email = emailFor('utm');
  await page.goto('/?utm_source=Newsletter&utm_medium=email&utm_campaign=Winter-2026');
  // Stored in the session only: no cookie mentions it.
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('zelia.firstTouch')))
    .toContain('winter-2026');
  expect((await context.cookies()).some((c) => /utm|touch|attr/i.test(c.name + c.value))).toBe(
    false,
  );
  // A later tagged page view does not replace the first touch.
  await page.goto('/?utm_source=other&utm_medium=cpc');
  await placeOrder(page, email);
  expect(await attribution(email)).toEqual({
    utmSource: 'newsletter',
    utmMedium: 'email',
    utmCampaign: 'winter-2026',
    channel: 'email',
  });
});

test('a search-engine referrer is organic, a visit without anything is direct', async ({
  page,
  browser,
}) => {
  const organic = emailFor('org');
  await page.goto('/', { referer: 'https://www.google.com/' });
  await placeOrder(page, organic);
  expect(await attribution(organic)).toEqual({
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    channel: 'organic',
  });

  const ctx = await browser.newContext();
  const direct = await ctx.newPage();
  const email = emailFor('dir');
  await direct.goto('/');
  await placeOrder(direct, email);
  expect(await attribution(email)).toEqual({
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    channel: 'direct',
  });
  await ctx.close();
});

test('forged attribution from the browser is cleaned on the server', async ({ page }) => {
  const email = emailFor('forged');
  await page.goto('/');
  await page.evaluate(() =>
    sessionStorage.setItem(
      'zelia.firstTouch',
      JSON.stringify({
        source: '<script>alert(1)</script>',
        medium: 'Email',
        campaign: 'x'.repeat(500),
      }),
    ),
  );
  await placeOrder(page, email);
  const a = await attribution(email);
  expect(a?.utmSource).toBeNull();
  expect(a?.utmMedium).toBe('email');
  expect(a?.utmCampaign?.length).toBeLessThanOrEqual(100);
  expect(a?.channel).toBe('email');
});

test('the admin order page shows the channel and the tags', async ({ page, browser }) => {
  const email = emailFor('admin');
  await page.goto('/?utm_source=Newsletter&utm_medium=email&utm_campaign=Spring');
  await placeOrder(page, email);
  const id = (await db.query<{ id: string }>(`SELECT id FROM "Order" WHERE email = $1`, [email]))
    .rows[0]!.id;
  const admin = await createAdmin('OPERATOR', { enrolled: true });
  const ctx = await browser.newContext();
  const a = await ctx.newPage();
  try {
    await a.goto('/admin/login');
    await a.getByLabel('Jelszó').fill(PASSWORD);
    await a.getByLabel('E-mail').fill(admin.email);
    await a.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(admin.secret));
    await a.getByRole('button', { name: 'Belépés' }).click();
    await expect(a).toHaveURL(/\/admin$/, { timeout: 30_000 });
    await a.goto(`/admin/orders/${id}`);
    await expect(a.getByTestId('order-channel')).toContainText(
      'Forrás: e-mail (newsletter / email / spring)',
      { timeout: 30_000 },
    );
  } finally {
    await ctx.close();
    await deleteAdmin(admin.id);
  }
});
