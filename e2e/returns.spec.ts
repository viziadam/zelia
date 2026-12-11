import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  PASSWORD,
  auditActions,
  createAdmin,
  currentCode,
  db,
  deleteAdmin,
} from './support/admin-users';
import { seedOrder } from './support/orders';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(180_000);

const RUN = Date.now().toString(36);
const orderIds: string[] = [];
const customerIds: string[] = [];

test.afterAll(async () => {
  if (orderIds.length) await db.query(`DELETE FROM "Order" WHERE id = ANY($1::text[])`, [orderIds]);
  if (customerIds.length)
    await db.query(`DELETE FROM "Customer" WHERE id = ANY($1::text[])`, [customerIds]);
});

async function signIn(page: Page, admin: { email: string; secret: string }) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(admin.email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(admin.secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Moves the claim to `label`'s state; a click before hydration is lost, so it repeats until the badge changes. */
async function moveTo(page: Page, testId: string, status: string) {
  const badge = page.locator(`[data-testid="return-title"] ~ [data-status]`);
  await expect(async () => {
    if ((await badge.getAttribute('data-status')) !== status)
      await page.getByTestId(testId).click({ timeout: 2000 });
    await expect(badge).toHaveAttribute('data-status', status, { timeout: 3000 });
  }).toPass();
}

test('an operator records a return, approves it, receives it and refunds it; the order goes back to delivered', async ({
  page,
}) => {
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const order = await seedOrder(RUN, 'ret', {
    method: 'COD',
    status: 'DELIVERED',
    paymentStatus: 'COD',
  });
  orderIds.push(order.id);
  page.on('dialog', (d) => void d.accept());
  try {
    await signIn(page, operator);

    await page.goto(`/admin/orders/${order.id}`);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('new-return').getByText('Visszaküldés rögzítése').click();
    const form = page.getByRole('form', { name: 'Új visszaküldés' });
    // a claim needs at least one unit
    await form.getByLabel('Ok').fill('Nem megfelelő méret');
    await form.getByRole('button', { name: 'Igény rögzítése' }).click();
    await expect(page.getByTestId('return-items-error')).toContainText(
      'Adj meg legalább egy darabot',
    );
    await form.getByLabel('Darab: Geantă de test').fill('1');
    await form.getByRole('button', { name: 'Igény rögzítése' }).click();
    await expect(page).toHaveURL(/\/admin\/returns\/[^/]+$/, { timeout: 30_000 });

    await expect(page.getByTestId('return-reason')).toHaveText('Nem megfelelő méret');
    await page.waitForLoadState('networkidle');
    await moveTo(page, 'return-move-APPROVED', 'APPROVED');
    await moveTo(page, 'return-move-RECEIVED', 'RECEIVED');

    // refund: the suggestion is what was paid for the returned unit
    const amount = page.getByLabel('Összeg (RON)');
    await expect(amount).toHaveValue('180,00');
    await expect(async () => {
      if ((await page.getByTestId('return-refund').count()) > 0)
        await page.getByTestId('return-refund').click({ timeout: 2000 });
      await expect(page.getByTestId('return-refunded')).toContainText('180,00', { timeout: 3000 });
    }).toPass();
    await expect(page.getByTestId('return-points')).toBeVisible();

    // the order is delivered again, partly refunded, and the timeline tells the story
    await page.goto(`/admin/orders/${order.id}`);
    await expect(page.locator('[data-status="DELIVERED"]').first()).toBeVisible();
    const timeline = page.getByTestId('order-timeline');
    await expect(timeline).toContainText('Visszaküldési igény rögzítve');
    await expect(timeline).toContainText('A visszaküldött csomag megérkezett');
    await expect(timeline).toContainText('Visszaküldés visszatérítve');
    await expect(page.getByTestId('order-returns')).toContainText('Nem megfelelő méret');

    // the list finds it
    await page.goto(`/admin/returns?q=%23${order.number}`);
    await expect(page.getByTestId(`return-${order.number}`)).toBeVisible();
    const actions = await auditActions(operator.id);
    expect(actions).toEqual(
      expect.arrayContaining(['return.create', 'return.status', 'return.refund']),
    );
  } finally {
    await deleteAdmin(operator.id);
  }
});

test('a rejected return gives the order back; an order that is not delivered cannot get one', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const shipped = await seedOrder(RUN, 'shipped', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
    trackingNumber: 'TRK1',
  });
  const delivered = await seedOrder(RUN, 'rej', {
    method: 'COD',
    status: 'DELIVERED',
    paymentStatus: 'COD',
  });
  orderIds.push(shipped.id, delivered.id);
  const retId = randomUUID();
  await db.query(
    `INSERT INTO "ReturnRequest" (id, "orderId", status, reason) VALUES ($1, $2, 'REQUESTED', 'Defect')`,
    [retId, delivered.id],
  );
  await db.query(`UPDATE "Order" SET status = 'RETURN_IN_PROGRESS' WHERE id = $1`, [delivered.id]);
  page.on('dialog', (d) => void d.accept());
  try {
    await signIn(page, owner);
    await page.goto(`/admin/orders/${shipped.id}`);
    await expect(page.getByTestId('order-returns')).toContainText('csak kézbesített rendelésre');
    await expect(page.getByTestId('new-return')).toHaveCount(0);

    await page.goto(`/admin/returns/${retId}`);
    await page.waitForLoadState('networkidle');
    await moveTo(page, 'return-move-REJECTED', 'REJECTED');
    await expect(page.getByTestId('return-move-APPROVED')).toHaveCount(0);
    const status = await db.query<{ status: string }>(`SELECT status FROM "Order" WHERE id = $1`, [
      delivered.id,
    ]);
    expect(status.rows[0]?.status).toBe('DELIVERED');
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('the customer list shows spend, tags can be set, the data exported and the account anonymised', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const email = `cust-${RUN}@example.ro`;
  const customerId = randomUUID();
  customerIds.push(customerId);
  await db.query(
    `INSERT INTO "Customer" (id, email, "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, 'Ioana', $3, 'ro', '{}', false, now())`,
    [customerId, email, `Test${RUN}`],
  );
  const order = await seedOrder(RUN, 'cust', {
    method: 'COD',
    status: 'DELIVERED',
    paymentStatus: 'COD',
  });
  orderIds.push(order.id);
  await db.query(`UPDATE "Order" SET "customerId" = $1 WHERE id = $2`, [customerId, order.id]);
  try {
    await signIn(page, owner);
    await page.goto(`/admin/customers?q=${email}`);
    const row = page.getByTestId('customer-table').locator('tr', { hasText: email });
    await expect(row).toContainText('200,00');
    await page.getByTestId(`customer-${email}`).click();
    await expect(page.getByTestId('customer-title')).toContainText(`Ioana Test${RUN}`);
    await expect(page.getByTestId('customer-orders')).toHaveText('1');
    await expect(page.getByTestId('customer-spent')).toContainText('200,00');
    await expect(page.getByTestId('customer-orders-table')).toContainText(`#${order.number}`);
    await page.waitForLoadState('networkidle');

    // tags
    await page.getByRole('textbox', { name: 'Címkék' }).fill(' VIP, ajándék ,vip');
    await expect(async () => {
      await page.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(page.getByTestId('customer-message')).toContainText('A címkék mentve', {
        timeout: 3000,
      });
    }).toPass();
    await page.goto(`/admin/customers?q=${email}&tag=vip`);
    await expect(page.getByTestId(`customer-${email}`)).toBeVisible();
    await page.goto(`/admin/customers?q=${email}&tag=nincs`);
    await expect(page.getByTestId(`customer-${email}`)).toHaveCount(0);

    // GDPR export is a download that carries the signed-in session and is audited
    const res = await page.request.get(`/api/admin/customers/${customerId}/export`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('application/json');
    expect((await res.json()).account.email).toBe(email);
    expect(await auditActions(owner.id)).toContain('customer.export');

    // anonymise
    page.on('dialog', (d) => void d.accept());
    await page.goto(`/admin/customers/${customerId}`);
    await page.waitForLoadState('networkidle');
    await expect(async () => {
      if ((await page.getByTestId('customer-anonymize').count()) > 0)
        await page.getByTestId('customer-anonymize').click({ timeout: 2000 });
      await expect(page.getByTestId('customer-title')).toHaveText('Anonimizált vásárló', {
        timeout: 3000,
      });
    }).toPass();
    const gone = await db.query<{ email: string; anonymizedAt: Date | null }>(
      `SELECT email, "anonymizedAt" FROM "Customer" WHERE id = $1`,
      [customerId],
    );
    expect(gone.rows[0]?.email).toContain('anonymized.invalid');
    expect(gone.rows[0]?.anonymizedAt).not.toBeNull();
    const kept = await db.query<{ customerId: string | null }>(
      `SELECT "customerId" FROM "Order" WHERE id = $1`,
      [order.id],
    );
    expect(kept.rows[0]?.customerId).toBeNull();
    const audit = await db.query(
      `SELECT before::text AS b, after::text AS a FROM "AuditLog" WHERE "adminUserId" = $1`,
      [owner.id],
    );
    expect(JSON.stringify(audit.rows)).not.toContain(email);
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('the customer export needs an admin session', async ({ request }) => {
  expect((await request.get('/api/admin/customers/none/export')).status()).toBe(401);
});
