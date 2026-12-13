import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from '../e2e/support/admin-users';

/**
 * Smoke test of a running stack (S4.1): the pages a visitor and the owner need on day one.
 * The same flows run in CI against the Docker containers (`.github/workflows/ci.yml`, job `docker-smoke`).
 */
const BAG = '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg';
const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg';
const RUN = Date.now().toString(36);
const EMAIL = `smoke-${RUN}@example.test`;

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email = $1`, [EMAIL]);
});

async function addToCart(page: Page, path: string) {
  await page.goto(path);
  const button = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await button.click({ timeout: 2000 });
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 30_000 });
}

test('health endpoint reports the app and the database as ok', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: 'ok', db: 'ok' });
});

test('the home page renders with the shop shell', async ({ page }) => {
  const res = await page.goto('/');
  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: /principal/i }).first()).toBeVisible();
});

test('a product page shows its name and price', async ({ page }) => {
  const res = await page.goto(BAG);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/lei/).first()).toBeVisible();
});

test('a product goes into the cart and a cash-on-delivery order is placed', async ({ page }) => {
  await addToCart(page, COSMETIC);
  await page.goto('/cos');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Geantă cosmetică de călătorie').first()).toBeVisible();

  await page.goto('/finalizare-comanda');
  await expect(page.getByRole('heading', { level: 1, name: 'Finalizează comanda' })).toBeVisible();
  await page.getByLabel('Prenume', { exact: true }).fill('Ana');
  await page.getByLabel('Nume', { exact: true }).fill('Smoke');
  await page.getByLabel('E-mail', { exact: true }).fill(EMAIL);
  await page.getByLabel('Telefon', { exact: true }).fill('0721 234 567');
  await page.getByLabel('Județ').selectOption('Cluj');
  await page.getByLabel('Localitate', { exact: true }).fill('Cluj-Napoca');
  await page.getByLabel('Stradă și număr', { exact: true }).fill('Strada Memorandumului 10');
  await page.getByLabel('Cod poștal', { exact: true }).fill('400114');
  await page.getByRole('radio', { name: /Ramburs/ }).check();
  await page.getByLabel(/Am citit și accept/).check();
  await page.getByRole('button', { name: 'Plasează comanda cu obligație de plată' }).click();
  await expect(page).toHaveURL(/\/comanda\/[\w-]+\/confirmare$/, { timeout: 30_000 });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mulțumim pentru comandă!' }),
  ).toBeVisible();
  await expect(page.getByTestId('order-number')).toContainText(/Comanda nr\. \d{4,}/);

  const { rows } = await db.query(`SELECT status, "paymentMethod" FROM "Order" WHERE email = $1`, [
    EMAIL,
  ]);
  expect(rows).toHaveLength(1);
  expect(rows[0].paymentMethod).toBe('COD');
});

test('the owner signs in to the admin with password and 2FA', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/admin/orders');
    await expect(page.getByRole('heading', { level: 1, name: 'Rendelések' })).toBeVisible();
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('the production build serves the main pages with the script-CSP, no violation and no hanging requests (S4.6)', async ({
  page,
}) => {
  // Only a production build prefetches links: this is where a proxy that skips them would hang.
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/content security policy/i.test(m.text())) violations.push(m.text());
  });
  for (const path of ['/', '/genti', BAG, '/cos', '/cautare?q=geanta', '/cont/autentificare']) {
    const res = await page.goto(path);
    expect(res?.headers()['content-security-policy'], path).toContain("'strict-dynamic'");
    await page.waitForLoadState('networkidle', { timeout: 20_000 });
  }
  expect(violations).toEqual([]);
});
