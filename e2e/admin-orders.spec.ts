import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { seedOrder as seedOrderRow, type SeedOrderOptions } from './support/orders';

const RUN = Date.now().toString(36);

// The admin sign-in limit is per client address; give this spec its own.
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

const created: string[] = [];
test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE id = ANY($1)`, [created]);
});

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function seedOrder(tag: string, opts: SeedOrderOptions) {
  const order = await seedOrderRow(RUN, tag, opts);
  created.push(order.id);
  return order;
}

const statusOf = async (id: string) =>
  (await db.query<{ status: string }>(`SELECT status FROM "Order" WHERE id = $1`, [id])).rows[0]
    ?.status;

test('operator works through an order: ship with tracking, deliver, refund a card order, cancel, search', async ({
  page,
}) => {
  const admin = await createAdmin('OPERATOR', { enrolled: true });
  try {
    const cod = await seedOrder('cod', {
      method: 'COD',
      status: 'CONFIRMED',
      paymentStatus: 'COD',
    });
    const card = await seedOrder('card', {
      method: 'CARD',
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });
    await login(page, admin.email, admin.secret);

    // list: search narrows to the two orders, the status tab filters
    await page.goto(`/admin/orders?q=${RUN}`);
    const table = page.getByTestId('order-table');
    await expect(table.getByTestId(`order-${cod.number}`)).toBeVisible();
    await expect(table.getByTestId(`order-${card.number}`)).toBeVisible();
    await page.goto(`/admin/orders?q=${RUN}&method=CARD`);
    await expect(page.getByTestId(`order-${card.number}`)).toBeVisible();
    await expect(page.getByTestId(`order-${cod.number}`)).toHaveCount(0);

    // cash-on-delivery order: ship it, the tracking number is required
    await page.goto(`/admin/orders/${cod.id}`);
    await expect(page.getByTestId('order-title')).toContainText(`#${cod.number}`);
    const shipping = page.getByRole('form', { name: 'Követőszám' }).first();
    await expect(async () => {
      if (!(await shipping.isVisible()))
        await page.getByRole('button', { name: 'Feladás követőszámmal' }).click({ timeout: 2000 });
      await expect(shipping).toBeVisible({ timeout: 1000 });
    }).toPass();
    await shipping.getByLabel('Követőszám').fill('AWB-E2E-1');
    await shipping.getByLabel('Futár').fill('FAN Courier');
    await expect(async () => {
      if ((await statusOf(cod.id)) !== 'SHIPPED')
        await shipping
          .getByRole('button', { name: 'Feladás és e-mail a vásárlónak' })
          .click({ timeout: 2000 });
      expect(await statusOf(cod.id)).toBe('SHIPPED');
    }).toPass();
    await expect(
      page.getByRole('status').filter({ hasText: 'Az új állapot: Feladva.' }),
    ).toBeVisible();
    const sent = await db.query(
      `SELECT 1 FROM "OrderEvent" WHERE "orderId" = $1 AND type = 'EMAIL' AND data->>'kind' = 'order_shipped'`,
      [cod.id],
    );
    expect(sent.rowCount).toBe(1);
    await expect(page.getByTestId('order-timeline')).toContainText('Állapotváltás');
    // it can no longer be cancelled; delivering is offered
    await expect(page.getByRole('button', { name: 'Lemondás' })).toHaveCount(0);
    await expect(async () => {
      if ((await statusOf(cod.id)) !== 'DELIVERED')
        await page
          .getByRole('button', { name: 'Kézbesítve', exact: true })
          .click({ timeout: 2000 });
      expect(await statusOf(cod.id)).toBe('DELIVERED');
    }).toPass();

    // card order: partial refund through the (mock) provider, then cancel
    await page.goto(`/admin/orders/${card.id}`);
    page.on('dialog', (d) => void d.accept());
    const refund = page.getByLabel('Összeg (lei)');
    await expect(refund).toHaveValue('200,00');
    await refund.fill('50,00');
    const refunded = async () =>
      Number(
        (
          await db.query<{ r: number }>(`SELECT "refundedBani" AS r FROM "Order" WHERE id = $1`, [
            card.id,
          ])
        ).rows[0]!.r,
      );
    await expect(async () => {
      if ((await refunded()) === 0)
        await page
          .getByRole('button', { name: 'Visszatérítés', exact: true })
          .click({ timeout: 2000 });
      // wait for the effect before any retry: a second click would refund the amount twice
      await expect.poll(refunded, { timeout: 5000 }).toBe(5000);
    }).toPass();
    await expect(page.getByText('A visszatérítés megtörtént.')).toBeVisible();
    await expect(page.getByTestId('order-timeline')).toContainText('Részleges visszatérítés');
    await expect(async () => {
      if ((await statusOf(card.id)) !== 'CANCELLED')
        await page.getByRole('button', { name: 'Lemondás', exact: true }).click({ timeout: 2000 });
      expect(await statusOf(card.id)).toBe('CANCELLED');
    }).toPass();
    await expect(
      page.getByText('A rendelés le van mondva, de a kártyás befizetés még nincs visszatérítve.'),
    ).toBeVisible();

    // header search finds the order, and the CSV export works for the operator
    await page.goto('/admin');
    await page
      .getByRole('searchbox', { name: 'Keresés: termék, rendelés, vásárló…' })
      .first()
      .fill(`ord-${RUN}-cod`);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/search\?q=/);
    await expect(page.getByTestId(`hit-order-${cod.number}`)).toBeVisible();
    const csv = await page.request.get(`/api/admin/orders/export?q=${RUN}`);
    expect(csv.status()).toBe(200);
    expect(await csv.text()).toContain(`ord-${RUN}-cod@example.ro`);
  } finally {
    await deleteAdmin(admin.id);
  }
});

test('order pages, search and the CSV export refuse anonymous visitors', async ({
  page,
  request,
}) => {
  await page.goto('/admin/orders');
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto('/admin/search?q=test');
  await expect(page).toHaveURL(/\/admin\/login/);
  expect((await request.get('/api/admin/orders/export')).status()).toBe(401);
});
