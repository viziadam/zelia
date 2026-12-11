import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

const RUN = Date.now().toString(36);
const CUSTOMER_PASSWORD = 'correct horse battery';
const TROLLEY = '/p/troler-polipropilena-albastru-s-ppb088-alb-s'; // 349,99 lei

const created: string[] = [];
test.afterAll(async () => {
  if (!created.length) return;
  await db.query(`DELETE FROM "Cart" WHERE "customerId" = ANY($1::text[])`, [created]);
  await db.query(`DELETE FROM "Customer" WHERE id = ANY($1::text[])`, [created]);
});

async function seedCustomer(tag: string, points: number) {
  const id = randomUUID();
  const email = `e2e-${RUN}-loy-${tag}@example.test`;
  await db.query(
    `INSERT INTO "Customer" (id, email, "passwordHash", "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, $3, 'Lia', 'Pop', 'ro', '{}', false, now())`,
    [id, email, await bcrypt.hash(CUSTOMER_PASSWORD, 4)],
  );
  created.push(id);
  if (points > 0) {
    const account = randomUUID();
    await db.query(`INSERT INTO "LoyaltyAccount" (id, "customerId") VALUES ($1, $2)`, [
      account,
      id,
    ]);
    await db.query(
      `INSERT INTO "LoyaltyLedgerEntry" (id, "accountId", type, points, "availableAt")
       VALUES ($1, $2, 'EARN_AVAILABLE', $3, now() - interval '30 days')`,
      [randomUUID(), account, points],
    );
  }
  return { id, email };
}

async function addToCart(page: Page, path: string) {
  await page.goto(path);
  const button = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
}

test('a signed-in customer sees the points they earn, pays with them in the cart and reads the ledger', async ({
  page,
}) => {
  const { email } = await seedCustomer('shop', 600);
  await page.goto('/cont/autentificare');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill(CUSTOMER_PASSWORD);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/cont$/);

  // 349,99 lei earns 2% = 6,9998 lei = 69 points of 0,10 lei
  await page.goto(TROLLEY);
  await expect(page.getByTestId('earn-points')).toContainText('69 puncte');

  await addToCart(page, TROLLEY);
  await page.goto('/cos');
  const box = page.getByTestId('points-box');
  await expect(box).toContainText('Ai 600 puncte');
  const input = page.getByRole('spinbutton', { name: 'Puncte de folosit' });

  // below the minimum: refused with the reason, nothing changes
  await input.fill('50');
  await clickUntil(
    page.getByRole('button', { name: 'Folosește' }),
    page.getByTestId('points-error'),
    4000,
  );
  await expect(page.getByTestId('points-error')).toContainText('cel puțin 100');
  await expect(page.getByTestId('cart-total')).toHaveText('349,99 lei');

  // 300 points = 30,00 lei off; applying the same number twice changes nothing
  await input.fill('300');
  await clickUntil(
    page.getByRole('button', { name: 'Folosește' }),
    page.getByTestId('points-applied'),
    4000,
  );
  await expect(page.getByTestId('points-applied')).toContainText('300 puncte');
  await expect(page.getByTestId('cart-points-line')).toContainText('−30,00 lei');
  await expect(page.getByTestId('cart-total')).toHaveText('319,99 lei');

  await page.goto('/finalizare-comanda');
  await expect(page.getByTestId('checkout-points')).toContainText('−30,00 lei');
  await expect(page.getByTestId('checkout-total')).toHaveText('319,99 lei');

  // removing the points again is harmless to repeat
  await page.goto('/cos');
  await clickUntil(
    page.getByRole('button', { name: 'Nu folosi punctele' }),
    page.getByTestId('points-box'),
    4000,
  );
  await expect(page.getByTestId('cart-total')).toHaveText('349,99 lei');

  await page.goto('/cont/puncte');
  await expect(page.getByTestId('loyalty-available')).toHaveText('600');
  await expect(page.getByTestId('loyalty-pending')).toHaveText('0');
  await expect(page.getByTestId('loyalty-history')).toContainText('Puncte câștigate');
  await expect(page.getByTestId('loyalty-history')).toContainText('+600');
});

test('a guest is told what the order would earn and asked to sign in', async ({ page }) => {
  await addToCart(page, TROLLEY);
  await page.goto('/cos');
  await expect(page.getByTestId('points-guest')).toContainText('69 puncte');
  await expect(page.getByTestId('points-guest').getByRole('link')).toHaveAttribute(
    'href',
    /autentificare/,
  );
});

test('the owner corrects a customer’s points with a reason and sees the liability', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const customer = await seedCustomer('admin', 200);
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/admin/loyalty');
    await expect(page.getByTestId('liability-available')).not.toHaveText('0');
    await expect(page.getByTestId('liability-value')).toContainText('lei');
    await page.getByPlaceholder('Keresés: név vagy e-mail').fill(customer.email);
    await page.keyboard.press('Enter');
    await page.getByRole('link', { name: 'Lia Pop' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/loyalty/${customer.id}$`));
    await expect(page.getByTestId('account-available')).toHaveText('200');

    const form = page.getByRole('form', { name: 'Kézi korrekció' });
    const status = form.getByRole('status').filter({ hasText: /mentve|rögzít/i });
    // Fill inside the retry: values typed before hydration can be reset by the first render.
    await expect(async () => {
      await form.getByLabel('Pont (±)').fill('-5000');
      await form.getByLabel('Indoklás').fill('Túl sok');
      await form.getByRole('button', { name: 'Korrekció rögzítése' }).click({ timeout: 2000 });
      await expect(form.getByText('Nagyobb, mint a felhasználható egyenleg.')).toBeVisible({
        timeout: 3000,
      });
    }).toPass();

    await form.getByLabel('Pont (±)').fill('+150');
    await form.getByLabel('Indoklás').fill(`E2E gesztus ${RUN}`);
    await expect(async () => {
      if (!(await status.isVisible()))
        await form.getByRole('button', { name: 'Korrekció rögzítése' }).click({ timeout: 2000 });
      await expect(status).toBeVisible({ timeout: 3000 });
    }).toPass();
    await expect(page.getByTestId('account-available')).toHaveText('350');
    await expect(page.getByTestId('ledger')).toContainText(`E2E gesztus ${RUN}`);
    const rows = await db.query(
      `SELECT points, reason FROM "LoyaltyLedgerEntry" e JOIN "LoyaltyAccount" a ON a.id = e."accountId"
       WHERE a."customerId" = $1 AND type = 'ADJUST'`,
      [customer.id],
    );
    expect(rows.rows).toEqual([{ points: 150, reason: `E2E gesztus ${RUN}` }]);

    // the settings form shows the current program values
    await page.goto('/admin/loyalty');
    await expect(page.getByLabel('Egy pont értéke (lej)')).toHaveValue('0,10');
    await expect(page.getByLabel('Gyűjtés (% a kifizetett összegből)')).toHaveValue('2');
  } finally {
    await deleteAdmin(owner.id);
  }
});
