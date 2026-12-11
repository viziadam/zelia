import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';
import { seedOrder } from './support/orders';
import { startShoprenterMock } from '../tests/mocks/shoprenter/server';
import { randomUUID } from 'node:crypto';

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

test('owner sets the feed mode, syncs now and sees stock changes and the unmatched SKU list', async ({
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const before = (
    await db.query(
      `SELECT "adapterId", config, "encryptedCredentials" FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`,
    )
  ).rows[0];
  const product = (
    await db.query<{ id: string; supplierSku: string | null; supplierStock: number }>(
      `SELECT id, "supplierSku", "supplierStock" FROM "Product" ORDER BY sku LIMIT 1`,
    )
  ).rows[0]!;
  const supplierSku = `FEED-${RUN}`;
  await db.query(`UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = 1 WHERE id = $1`, [
    product.id,
    supplierSku,
  ]);
  const server: Server = createServer((_req, res) => {
    res.setHeader('content-type', 'text/csv');
    res.end(`sku;quantity\n${supplierSku};25\nNOPE-${RUN};3\n`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  try {
    const page = await (await browser.newContext()).newPage();
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/integrations');
    await page.waitForLoadState('networkidle');
    const form = page.getByRole('form', { name: 'Beszállító (Zellia)' });
    await form.getByLabel('Mód').selectOption('feed');
    // an address with a password is refused; fix it and save
    await form.getByLabel('Feed címe (URL)').fill(`http://u:p@127.0.0.1:${port}/f.csv`);
    await form.getByLabel('Elválasztó').selectOption(';');
    await form.getByLabel('Ár mezője (nem kötelező)').fill('');
    await clickUntil(
      form.getByRole('button', { name: 'Mentés' }),
      form.getByText('A címben ne legyen felhasználónév vagy jelszó; használd a fejléc mezőt.'),
    );
    await form.getByLabel('Feed címe (URL)').fill(`http://127.0.0.1:${port}/f.csv?token=abc`);
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    // the address is write-only: only its host comes back
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByLabel('Feed címe (URL)')).toHaveValue('');
    await expect(page.getByText(`Mentett cím: 127.0.0.1:${port}`)).toBeVisible();
    expect(await page.content()).not.toContain('token=abc');

    await clickUntil(
      page.getByRole('button', { name: 'Szinkron most' }),
      page.getByTestId('feed-result'),
    );
    await expect(page.getByTestId('feed-result')).toContainText('1 készlet frissítve');
    await expect(page.getByTestId('feed-unmatched')).toContainText('Nem párosított cikkszámok (1)');
    await page.getByTestId('feed-unmatched').locator('summary').click();
    await expect(page.getByTestId('feed-unmatched')).toContainText(`NOPE-${RUN}`);
    await expect(page.getByTestId('runs')).toContainText('Feed szinkron');
    const stock = await db.query<{ supplierStock: number }>(
      `SELECT "supplierStock" FROM "Product" WHERE id = $1`,
      [product.id],
    );
    expect(stock.rows[0]!.supplierStock).toBe(25);
    const audit = await db.query(
      `SELECT 1 FROM "AuditLog" WHERE action = 'integration.supplier.feed_sync' AND "adminUserId" = $1`,
      [owner.id],
    );
    expect(audit.rowCount).toBeGreaterThanOrEqual(1);
  } finally {
    await new Promise((r) => server.close(r));
    await db.query(`UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = $3 WHERE id = $1`, [
      product.id,
      product.supplierSku,
      product.supplierStock,
    ]);
    if (before)
      await db.query(
        `UPDATE "IntegrationConnection" SET "adapterId" = $1, config = $2, "encryptedCredentials" = $3 WHERE type = 'SUPPLIER'`,
        [before.adapterId, JSON.stringify(before.config), before.encryptedCredentials],
      );
    else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`);
    await deleteAdmin(owner.id);
  }
});

test('owner sets the Shoprenter mode, tests it, syncs stock; the webhook ships a forwarded order', async ({
  browser,
  request,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const before = (
    await db.query(
      `SELECT "adapterId", config, "encryptedCredentials" FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`,
    )
  ).rows[0];
  const product = (
    await db.query<{
      id: string;
      supplierSku: string | null;
      supplierStock: number;
      supplierPriceNetHuf: number | null;
    }>(
      `SELECT id, "supplierSku", "supplierStock", "supplierPriceNetHuf" FROM "Product" ORDER BY sku LIMIT 1`,
    )
  ).rows[0]!;
  const supplierSku = `SHOP-${RUN}`;
  await db.query(`UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = 1 WHERE id = $1`, [
    product.id,
    supplierSku,
  ]);
  const mock = await startShoprenterMock({ rateLimitPerSec: 10_000 });
  mock.setProducts([{ sku: supplierSku, stock1: 31, price: '4200.0000' }]);
  const order = await seedOrder(RUN, 'shoprenter', {
    method: 'COD',
    status: 'FORWARDED',
    paymentStatus: 'COD',
  });
  try {
    const page = await (await browser.newContext()).newPage();
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/integrations');
    await page.waitForLoadState('networkidle');
    const form = page.getByRole('form', { name: 'Beszállító (Zellia)' });
    await form.getByLabel('Mód').selectOption('shoprenter');
    await form.getByLabel('Bolt neve').fill('zelia-test');
    // credentials are required the first time
    await clickUntil(
      form.getByRole('button', { name: 'Mentés' }),
      form.getByText('Kötelező.').first(),
    );
    await form.getByLabel('Client ID').fill(mock.clientId);
    await form.getByLabel('Client secret').fill(mock.clientSecret);
    await form.getByLabel('„Feladva” állapotok').fill('shipped');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    // the test address is not part of the form: the harness points the saved settings at the mock
    await db.query(
      `UPDATE "IntegrationConnection" SET config = jsonb_set(config, '{shoprenter,testBaseUrl}', to_jsonb($1::text)) WHERE type = 'SUPPLIER'`,
      [mock.baseUrl],
    );
    await page.reload();
    await page.waitForLoadState('networkidle');
    // stored credentials are not shown again
    await expect(page.getByLabel('Client secret')).toHaveValue('');
    await expect(page.getByText('Mentett azonosítók vannak')).toBeVisible();
    expect(await page.content()).not.toContain(mock.clientSecret);

    await clickUntil(
      page.getByRole('button', { name: 'Kapcsolat tesztelése' }),
      page.getByTestId('test-result'),
    );
    await expect(page.getByTestId('test-result')).toHaveText('A kapcsolat rendben van.');

    await clickUntil(
      page.getByRole('button', { name: 'Szinkron most' }),
      page.getByTestId('feed-result'),
    );
    await expect(page.getByTestId('feed-result')).toContainText('1 készlet frissítve');
    await expect(page.getByTestId('runs')).toContainText('Shoprenter szinkron');
    const stock = await db.query<{ supplierStock: number; supplierPriceNetHuf: number }>(
      `SELECT "supplierStock", "supplierPriceNetHuf" FROM "Product" WHERE id = $1`,
      [product.id],
    );
    expect(stock.rows[0]).toMatchObject({ supplierStock: 31, supplierPriceNetHuf: 4200 });

    // webhook: the address with its key is shown to the owner
    const hookUrl = (await page.getByTestId('shoprenter-webhook').locator('code').textContent())!;
    const key = new URL(hookUrl).searchParams.get('key')!;
    expect(key.length).toBeGreaterThan(20);
    const hook = (k: string) =>
      request.post(`/api/webhooks/shoprenter?key=${k}`, {
        data: { event: 'order_status_change', order: { id: 'ord-e2e' } },
      });
    expect((await hook('wrong')).status()).toBe(401);
    // the order was forwarded through Shoprenter; the supplier then ships it with a tracking number
    await db.query(
      `UPDATE "Order" SET "supplierExternalId" = 'ord-e2e', "supplierForwardedAt" = now() WHERE id = $1`,
      [order.id],
    );
    await db.query(
      `INSERT INTO "OrderEvent" (id, "orderId", type, "toStatus", message, data, "actorType") VALUES ($1, $2, 'STATUS_CHANGE', 'FORWARDED', 'CONFIRMED → FORWARDED (shoprenter)', '{"adapter":"shoprenter"}', 'system')`,
      [randomUUID(), order.id],
    );
    mock.state.orders.push({
      id: 'ord-e2e',
      innerId: `ZELIA-${order.number}`,
      body: {},
      status: 'shipped',
      trackingCode: 'AWB-E2E-1',
      shippingMethodName: 'GLS',
    });
    expect((await hook(key)).status()).toBe(200);
    const shipped = await db.query<{ status: string; trackingNumber: string; carrier: string }>(
      `SELECT status, "trackingNumber", carrier FROM "Order" WHERE id = $1`,
      [order.id],
    );
    expect(shipped.rows[0]).toMatchObject({
      status: 'SHIPPED',
      trackingNumber: 'AWB-E2E-1',
      carrier: 'GLS',
    });
    await page.goto(`/admin/orders/${order.id}`);
    await expect(page.getByTestId('order-timeline')).toContainText('Állapotváltás');
  } finally {
    await mock.close();
    await db.query(
      `UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = $3, "supplierPriceNetHuf" = $4 WHERE id = $1`,
      [product.id, product.supplierSku, product.supplierStock, product.supplierPriceNetHuf],
    );
    if (before)
      await db.query(
        `UPDATE "IntegrationConnection" SET "adapterId" = $1, config = $2, "encryptedCredentials" = $3 WHERE type = 'SUPPLIER'`,
        [before.adapterId, JSON.stringify(before.config), before.encryptedCredentials],
      );
    else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`);
    await db.query(`DELETE FROM "Order" WHERE id = $1`, [order.id]);
    await deleteAdmin(owner.id);
  }
});
