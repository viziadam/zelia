import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';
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

test('the dashboard shows KPIs, to-dos and the tax monitor; the owner edits the limits; an operator sees no tax card', async ({
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const order = await seedOrder(RUN, 'dash', {
    method: 'COD',
    status: 'CONFIRMED',
    paymentStatus: 'COD',
  });
  // a rate in the newest year, for both sources, so the converted figures exist whatever the settings say
  for (const source of ['bnr', 'manual'])
    for (const [pair, rate] of [
      ['EUR_RON', 5],
      ['HUF_RON', 0.0125],
      ['EUR_HUF', 400],
    ] as const)
      await db.query(
        `INSERT INTO "ExchangeRate" (id, date, pair, rate, source) VALUES ($1, '2031-06-14', $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [`e2e-${RUN}-${source}-${pair}`, pair, rate, source],
      );
  try {
    const page = await (await browser.newContext()).newPage();
    await login(page, owner.email, owner.secret);
    await expect(page.getByTestId('kpis')).toBeVisible();
    for (const k of ['today', 'week', 'month', 'year'])
      await expect(page.getByTestId(`kpi-${k}`)).toBeVisible();
    // the seeded order is a sale of today
    await expect(page.getByTestId('kpi-today-orders')).not.toHaveText(/^0 /);
    await expect(page.getByTestId('revenue-chart')).toBeVisible();
    await expect(page.getByTestId('todo-newOrders')).toBeVisible();
    await expect(page.getByTestId('todo-waitingForward')).toBeVisible();
    await expect(page.getByTestId('tax-monitor').getByRole('progressbar')).toHaveCount(4);
    await expect(page.getByTestId('tax-roSme-level')).toHaveAttribute('data-level', 'ok');

    // a tiny EU distance limit turns the bar red
    await page.goto('/admin/settings/vat');
    await page.waitForLoadState('networkidle');
    const form = page.getByRole('form', { name: 'Adózási határértékek' });
    await form.getByLabel('Uniós távértékesítés határa (EUR)').fill('0');
    await clickUntil(
      form.getByRole('button', { name: 'Mentés' }),
      form.getByText('Érvénytelen érték.'),
    );
    await form.getByLabel('Uniós távértékesítés határa (EUR)').fill('1');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();
    await page.goto('/admin');
    await expect(page.getByTestId('tax-euDistance-level')).toHaveAttribute('data-level', 'danger');

    // an operator has the figures and the to-dos, but not the tax card
    const opPage = await (await browser.newContext()).newPage();
    await login(opPage, operator.email, operator.secret);
    await expect(opPage.getByTestId('kpis')).toBeVisible();
    await expect(opPage.getByTestId('todos')).toBeVisible();
    await expect(opPage.getByTestId('tax-card')).toHaveCount(0);
  } finally {
    await db.query(`DELETE FROM "Setting" WHERE key LIKE 'tax.%'`);
    await db.query(`DELETE FROM "ExchangeRate" WHERE date = '2031-06-14' AND id LIKE $1`, [
      `e2e-${RUN}-%`,
    ]);
    await db.query(`DELETE FROM "Order" WHERE id = $1`, [order.id]);
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});
