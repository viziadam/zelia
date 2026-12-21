import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';
import { seedOrder } from './support/orders';
import { startInvoicingMock } from '../tests/mocks/invoicing/server';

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

test('owner sets up Számlázz.hu; an operator issues the invoice, downloads the PDF and cancels it', async ({
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const before = (
    await db.query(
      `SELECT "adapterId", config, "encryptedCredentials" FROM "IntegrationConnection" WHERE type = 'INVOICING'`,
    )
  ).rows[0];
  const mock = await startInvoicingMock();
  const order = await seedOrder(RUN, 'invoice', {
    method: 'COD',
    status: 'CONFIRMED',
    paymentStatus: 'COD',
  });
  try {
    // owner: provider, write-only key, prefix; the harness points the saved settings at the mock
    const ownerPage = await (await browser.newContext()).newPage();
    await login(ownerPage, owner.email, owner.secret);
    await ownerPage.goto('/admin/integrations');
    await ownerPage.waitForLoadState('networkidle');
    const form = ownerPage.getByRole('form', { name: 'Számlázó' });
    await form.getByLabel('Számlázó szolgáltató').selectOption('szamlazz');
    // the key is required for a real provider
    await clickUntil(
      form.getByRole('button', { name: 'Mentés' }),
      form.getByText('Kötelező.').first(),
    );
    await form.getByLabel('API-kulcs').fill(mock.apiKey);
    await form.getByLabel('Számlaszám előtag').fill('ZEL');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    await db.query(
      `UPDATE "IntegrationConnection" SET config = jsonb_set(config, '{testBaseUrl}', to_jsonb($1::text)) WHERE type = 'INVOICING'`,
      [mock.baseUrl],
    );
    await ownerPage.reload();
    await ownerPage.waitForLoadState('networkidle');
    expect(await ownerPage.content()).not.toContain(mock.apiKey);
    await expect(ownerPage.getByLabel('API-kulcs', { exact: true })).toHaveValue('');
    await expect(ownerPage.getByPlaceholder('Mentett kulcs van')).toBeVisible();
    await clickUntil(
      ownerPage
        .getByRole('form', { name: 'Számlázó' })
        .getByRole('button', { name: 'Kapcsolat tesztelése' }),
      ownerPage.getByTestId('invoicing-test-result'),
    );
    await expect(ownerPage.getByTestId('invoicing-test-result')).toHaveText(
      'A kapcsolat rendben van.',
    );

    // operator: the order page has the invoice panel (the orders area is enough)
    const page = await (await browser.newContext()).newPage();
    await login(page, operator.email, operator.secret);
    await page.goto(`/admin/orders/${order.id}`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('invoice-state')).toHaveText('Még nincs számla.');
    await clickUntil(
      page.getByRole('button', { name: 'Számla kiállítása' }),
      page.getByTestId('invoice-number'),
    );
    await expect(page.getByTestId('invoice-number')).toContainText('ZEL-2026-1');
    await expect(page.getByTestId('invoice-state')).toHaveText('A számla kiállítva.');
    await expect(page.getByTestId('order-timeline')).toContainText('Számla kiállítva: ZEL-2026-1');
    expect(mock.state.szamlak).toHaveLength(1);

    const pdf = await page.context().request.get(`/api/admin/orders/${order.id}/invoice`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await pdf.body()).toString().startsWith('%PDF')).toBe(true);
    // without a session the PDF is not served
    const anon = await browser.newContext();
    expect((await anon.request.get(`/api/admin/orders/${order.id}/invoice`)).status()).toBe(401);
    await anon.close();

    page.on('dialog', (d) => void d.accept());
    await clickUntil(
      page.getByRole('button', { name: 'Sztornó' }),
      page.getByTestId('invoice-cancel-number'),
    );
    await expect(page.getByTestId('invoice-cancel-number')).toContainText('ZEL-2026-1-ST');
    await expect(page.getByTestId('invoice-state')).toHaveText('A számla sztornózva.');
    expect(mock.state.szamlak[0]!.cancelled).toBe(true);
    // the operator cannot reach the integration settings
    await page.goto('/admin/integrations');
    await expect(page.getByRole('form', { name: 'Számlázó' })).toHaveCount(0);
  } finally {
    await mock.close();
    if (before)
      await db.query(
        `UPDATE "IntegrationConnection" SET "adapterId" = $1, config = $2, "encryptedCredentials" = $3 WHERE type = 'INVOICING'`,
        [before.adapterId, JSON.stringify(before.config), before.encryptedCredentials],
      );
    else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'INVOICING'`);
    await db.query(`DELETE FROM "Order" WHERE id = $1`, [order.id]);
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});
