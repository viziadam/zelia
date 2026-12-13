import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { seedOrder } from './support/orders';

const RUN = Date.now().toString(36);
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('the owner reads the reports and downloads the EPR CSV; an operator cannot', async ({
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  // a shipped order in a month nobody else uses: 3 units, each with 300 g carton and 20 g plastic
  const order = await seedOrder(RUN, 'epr', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
  });
  await db.query(
    `UPDATE "Order" SET "createdAt" = '2033-03-09T10:00:00Z', "shippedAt" = '2033-03-10T10:00:00Z' WHERE id = $1`,
    [order.id],
  );
  await db.query(
    `UPDATE "OrderItem" SET quantity = 3, "unitPriceBani" = 6000, "lineTotalBani" = 18000,
       "packagingSnapshot" = '[{"material":"Carton","grams":300},{"material":"plastic","grams":20}]'::jsonb
     WHERE "orderId" = $1`,
    [order.id],
  );
  try {
    const page = await (await browser.newContext()).newPage();
    await login(page, owner.email, owner.secret);

    await page.goto('/admin/reports?tab=epr&month=2033-03');
    const materials = page.getByTestId('epr-materials');
    await expect(materials).toContainText('Carton');
    await expect(materials).toContainText('0.900');
    await expect(materials).toContainText('0.060');
    await expect(materials.locator('tfoot')).toContainText('0.960');
    await expect(page.getByTestId('epr-detail')).toContainText('E2E-SKU');

    const csv = await page.context().request.get('/api/admin/reports/epr?month=2033-03');
    expect(csv.status()).toBe(200);
    expect(csv.headers()['content-disposition']).toContain('epr-2033-03.csv');
    const text = await csv.text();
    expect(text).toContain('material;grams;kg');
    expect(text).toContain('Carton;900;0.900');
    expect(text).toContain('TOTAL;960;0.960');
    expect(
      (await page.context().request.get('/api/admin/reports/epr?month=2033-13')).status(),
    ).toBe(400);
    expect(
      (await page.context().request.get('/api/admin/reports/nope?month=2033-03')).status(),
    ).toBe(404);

    // sales of the placed month and the other tabs open
    await page.goto('/admin/reports?tab=sales&month=2033-03');
    await expect(page.getByTestId('sales-products')).toContainText('E2E-SKU');
    await expect(page.getByTestId('sales-totals')).toContainText('1 rendelés, 3 db');
    for (const tab of ['margin', 'coupons', 'loyalty', 'tax']) {
      await page.goto(`/admin/reports?tab=${tab}&month=2033-03`);
      await expect(page.getByRole('heading', { name: 'Riportok', level: 1 })).toBeVisible();
    }
    await page.goto('/admin/reports?tab=sales&month=2033-13');
    await expect(page.getByRole('alert')).toContainText('Érvénytelen időszak.');

    // an operator has neither the page nor the files
    const opPage = await (await browser.newContext()).newPage();
    await login(opPage, operator.email, operator.secret);
    await opPage.goto('/admin/reports');
    await expect(opPage.getByText('Nincs jogosultságod')).toBeVisible();
    expect(
      (await opPage.context().request.get('/api/admin/reports/epr?month=2033-03')).status(),
    ).toBe(401);
  } finally {
    await db.query(`DELETE FROM "Order" WHERE id = $1`, [order.id]);
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});
