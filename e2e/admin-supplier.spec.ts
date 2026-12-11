import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';
import { seedOrder } from './support/orders';

const RUN = Date.now().toString(36);
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);
// The supplier connection is one global row: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const statusOf = async (id: string) =>
  (await db.query<{ status: string }>(`SELECT status FROM "Order" WHERE id = $1`, [id])).rows[0]
    ?.status;

test('owner sets the supplier mode and tests it; an operator forwards an order and downloads the sheet', async ({
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const before = (
    await db.query(
      `SELECT "adapterId", config FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`,
    )
  ).rows[0];
  const order = await seedOrder(RUN, 'fwd', {
    method: 'COD',
    status: 'CONFIRMED',
    paymentStatus: 'COD',
  });
  try {
    // owner: e-mail mode with a validated address
    const ownerPage = await (await browser.newContext()).newPage();
    await login(ownerPage, owner.email, owner.secret);
    await ownerPage.goto('/admin/integrations');
    // the seeded demo order that used up its attempts is flagged
    await expect(ownerPage.getByTestId('failed-forwards')).toBeVisible();
    const form = ownerPage.getByRole('form', { name: 'Beszállító (Zellia)' });
    await form.getByLabel('Mód').selectOption('email');
    await form.getByLabel('A beszállító e-mail címe').fill('a@b');
    await clickUntil(
      form.getByRole('button', { name: 'Mentés' }),
      form.getByText('Érvénytelen érték.'),
    );
    await form.getByLabel('A beszállító e-mail címe').fill('supplier@example.hu');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    await clickUntil(
      ownerPage.getByRole('button', { name: 'Kapcsolat tesztelése' }),
      ownerPage.getByTestId('test-result'),
    );
    await expect(ownerPage.getByTestId('test-result')).toHaveText('A kapcsolat rendben van.');
    await expect(ownerPage.getByTestId('runs')).toContainText('Kapcsolat tesztelése');

    // stock CSV: known SKU is updated, an unknown one is reported
    const sku = (
      await db.query<{ sku: string; supplierStock: number }>(
        `SELECT sku, "supplierStock" FROM "Product" ORDER BY sku LIMIT 1`,
      )
    ).rows[0]!;
    try {
      await ownerPage.getByLabel('CSV fájl').setInputFiles({
        name: 'stock.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(`sku;quantity\n${sku.sku};${sku.supplierStock + 1}\nNOPE-${RUN};3\n`),
      });
      await clickUntil(
        ownerPage.getByRole('button', { name: 'Feltöltés' }),
        ownerPage.getByTestId('stock-result'),
      );
      await expect(ownerPage.getByTestId('stock-result')).toContainText('Ismeretlen SKU (1)');
    } finally {
      await db.query(`UPDATE "Product" SET "supplierStock" = $2 WHERE sku = $1`, [
        sku.sku,
        sku.supplierStock,
      ]);
    }

    // operator: forwards the confirmed order; the sheet downloads
    const opPage = await (await browser.newContext()).newPage();
    await login(opPage, operator.email, operator.secret);
    await opPage.goto(`/admin/orders/${order.id}`);
    const panel = opPage.getByTestId('supplier-panel');
    await expect(panel).toBeVisible();
    const sheet = await opPage.request.get(`/api/admin/orders/${order.id}/supplier-sheet`);
    expect(sheet.status()).toBe(200);
    expect(sheet.headers()['content-type']).toContain('text/csv');
    expect(await sheet.text()).toContain(String(order.number));
    await expect(async () => {
      if ((await statusOf(order.id)) !== 'FORWARDED')
        await panel
          .getByRole('button', { name: 'Továbbítás a beszállítónak' })
          .click({ timeout: 2000 });
      expect(await statusOf(order.id)).toBe('FORWARDED');
    }).toPass();
    await expect(panel.getByTestId('supplier-forwarded')).toContainText('e-mail');
    await expect(panel.getByRole('button', { name: 'Továbbítás a beszállítónak' })).toHaveCount(0);
    await expect(opPage.getByTestId('order-timeline')).toContainText('Állapotváltás');
    const mails = await db.query(
      `SELECT 1 FROM "OrderEvent" WHERE "orderId" = $1 AND "toStatus" = 'FORWARDED'`,
      [order.id],
    );
    expect(mails.rowCount).toBe(1);
    // the operator cannot open the Integrations page or its actions
    expect((await opPage.goto('/admin/integrations'))?.status()).toBe(403);
  } finally {
    if (before)
      await db.query(
        `UPDATE "IntegrationConnection" SET "adapterId" = $1, config = $2 WHERE type = 'SUPPLIER'`,
        [before.adapterId, JSON.stringify(before.config)],
      );
    else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`);
    await db.query(`DELETE FROM "Order" WHERE id = $1`, [order.id]);
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});
