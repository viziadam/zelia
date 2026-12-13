import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);
// The settings are global rows: keep this spec on one worker so it never races itself.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const save = async (page: Page, form: string) => {
  const scope = page.getByRole('form', { name: form });
  await expect(async () => {
    await scope.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
    await expect(scope.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
  }).toPass();
};

test('owner edits shipping, VAT and the Stripe key; secrets are never rendered back', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const settingsBefore = await db.query(`SELECT * FROM "Setting"`);
  const courierBefore = (await db.query(`SELECT * FROM "ShippingMethod" WHERE code = 'courier'`))
    .rows[0];
  try {
    await login(page, owner.email, owner.secret);

    // shipping: change the fee, the DB and the page both reflect it
    await page.goto('/admin/settings/shipping');
    const courier = page.getByRole('form', { name: /Szállítási mód courier/ });
    await expect(courier).toBeVisible();
    await courier.getByLabel('Díj (lei)').fill('24,50');
    await expect(async () => {
      await courier.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(courier.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    const fee = await db.query<{ priceBani: number }>(
      `SELECT "priceBani" FROM "ShippingMethod" WHERE code = 'courier'`,
    );
    expect(fee.rows[0]?.priceBani).toBe(2450);

    // invalid input is refused with a field error and nothing changes
    await courier.getByLabel('Legkevesebb munkanap').fill('9');
    await courier.getByLabel('Legtöbb munkanap').fill('2');
    await clickUntil(
      courier.getByRole('button', { name: 'Mentés' }),
      courier.getByText('A legkevesebb nem lehet több a legtöbbnél.'),
    );

    // Stripe: the secret is stored encrypted and only a "set" marker comes back
    const secret = 'sk_test_E2eSuperSecretValue123456';
    const stripe = page.getByRole('form', { name: 'Stripe kulcsok' });
    await stripe.getByLabel('Titkos kulcs (sk_…)').fill(secret);
    await expect(async () => {
      await stripe.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(stripe.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    const stored = await db.query<{ value: string }>(
      `SELECT value FROM "Setting" WHERE key = 'stripe.secretKey'`,
    );
    expect(stored.rows[0]?.value).toBeTruthy();
    expect(stored.rows[0]?.value).not.toContain(secret);
    await page.reload();
    expect(await page.content()).not.toContain(secret);
    await expect(page.getByText('Beállítva – új érték beírásával lecserélhető.')).toBeVisible();

    // VAT mode: switching it is saved with an audit entry
    await page.goto('/admin/settings/vat');
    await page.getByLabel('Áfa-mód').selectOption('OSS_RO_21');
    await save(page, 'Áfa');
    const mode = await db.query<{ value: string }>(
      `SELECT value FROM "Setting" WHERE key='vat.mode'`,
    );
    expect(mode.rows[0]?.value).toContain('OSS_RO_21');
    const audit = await db.query(`SELECT 1 FROM "AuditLog" WHERE "adminUserId" = $1`, [owner.id]);
    expect(audit.rowCount).toBeGreaterThan(0);
  } finally {
    // restore the shared rows
    await db.query(`DELETE FROM "Setting"`);
    for (const row of settingsBefore.rows) {
      const cols = Object.keys(row);
      await db.query(
        `INSERT INTO "Setting" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`,
        cols.map((c) => (c === 'value' ? JSON.stringify(row[c]) : row[c])),
      );
    }
    if (courierBefore) {
      await db.query(
        `UPDATE "ShippingMethod" SET "priceBani" = $1, "minDays" = $2, "maxDays" = $3 WHERE code = 'courier'`,
        [courierBefore.priceBani, courierBefore.minDays, courierBefore.maxDays],
      );
    }
    await deleteAdmin(owner.id);
  }
});
