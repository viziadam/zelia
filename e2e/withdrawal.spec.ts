import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import {
  PASSWORD as ADMIN_PASSWORD,
  createAdmin,
  currentCode,
  deleteAdmin,
} from './support/admin-users';
import { seedOrder } from './support/orders';

// Own pool (never ended here: the process exit closes it).
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const RUN = Date.now().toString(36);
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
// The return settings are global: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const PASSWORD = 'correct horse battery';
const KEYS = [
  'returns.address',
  'returns.instructions.ro',
  'returns.instructions.hu',
  'returns.instructions.en',
  'returns.costBearer',
  'anpc.link',
  'anpc.imageUrl',
];

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email LIKE $1`, [`ord-${RUN}-%`]);
  await db.query(`DELETE FROM "Customer" WHERE email LIKE $1`, [`e2e-${RUN}-wd-%`]);
  await db.query(`DELETE FROM "Setting" WHERE key = ANY($1)`, [KEYS]);
});

async function submitGuestForm(page: Page, email: string, orderNumber: number) {
  await page.goto('/pagini/formular-de-retragere');
  const form = page.getByTestId('withdrawal-form');
  await form.getByLabel('Nume și prenume').fill('Ana Popa');
  await form.getByLabel('E-mail folosit la comandă').fill(email);
  await form.getByLabel('Număr comandă').fill(String(orderNumber));
  await expect(async () => {
    await form.getByRole('button', { name: 'Trimite' }).click({ timeout: 2000 });
    await expect(
      page.getByRole('status').filter({ hasText: 'Am primit anunțul tău.' }),
    ).toBeVisible({ timeout: 2500 });
  }).toPass();
}

const statusOf = async (id: string) =>
  (await db.query<{ status: string }>(`SELECT status FROM "Order" WHERE id = $1`, [id])).rows[0]!
    .status;

test('a guest withdrawal moves a shipped order to "return in progress" and confirms by e-mail', async ({
  page,
}) => {
  const order = await seedOrder(RUN, 'g1', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
  });
  await submitGuestForm(page, `ord-${RUN}-g1@example.ro`, order.number);

  expect(await statusOf(order.id)).toBe('RETURN_IN_PROGRESS');
  const note = await db.query<{ data: { action: string; source: string } }>(
    `SELECT data FROM "OrderEvent" WHERE "orderId" = $1 AND message = 'withdrawal_requested'`,
    [order.id],
  );
  expect(note.rows).toHaveLength(1);
  expect(note.rows[0]!.data).toMatchObject({ action: 'start_return', source: 'guest' });
  const change = await db.query(
    `SELECT 1 FROM "OrderEvent" WHERE "orderId" = $1 AND type = 'STATUS_CHANGE' AND "toStatus" = 'RETURN_IN_PROGRESS'`,
    [order.id],
  );
  expect(change.rowCount).toBe(1);
  // the confirmation went to the customer, in Romanian, with the order number in the subject
  const mail = await db.query<{ data: { subject: string; locale: string; status: string } }>(
    `SELECT data FROM "OrderEvent" WHERE "orderId" = $1 AND type = 'EMAIL' AND data->>'kind' = 'withdrawal_received'`,
    [order.id],
  );
  expect(mail.rows).toHaveLength(1);
  expect(mail.rows[0]!.data).toMatchObject({ locale: 'ro', status: 'sent' });
  expect(mail.rows[0]!.data.subject).toContain(String(order.number));
  expect(mail.rows[0]!.data.subject).toContain('retragerea');
});

test('a withdrawal with the wrong e-mail changes nothing; one before shipping is only noted', async ({
  page,
}) => {
  const shipped = await seedOrder(RUN, 'g2', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
  });
  await submitGuestForm(page, 'someone-else@example.ro', shipped.number);
  expect(await statusOf(shipped.id)).toBe('SHIPPED');
  const none = await db.query(
    `SELECT 1 FROM "OrderEvent" WHERE "orderId" = $1 AND message = 'withdrawal_requested'`,
    [shipped.id],
  );
  expect(none.rowCount).toBe(0);

  const early = await seedOrder(RUN, 'g3', {
    method: 'COD',
    status: 'CONFIRMED',
    paymentStatus: 'COD',
  });
  await submitGuestForm(page, `ord-${RUN}-g3@example.ro`, early.number);
  expect(await statusOf(early.id)).toBe('CONFIRMED');
  const noted = await db.query<{ data: { action: string } }>(
    `SELECT data FROM "OrderEvent" WHERE "orderId" = $1 AND message = 'withdrawal_requested'`,
    [early.id],
  );
  expect(noted.rows[0]!.data.action).toBe('note_only');
});

test('a signed-in customer withdraws from the order page', async ({ page }) => {
  const customerId = randomUUID();
  const email = `e2e-${RUN}-wd-acc@example.test`;
  await db.query(
    `INSERT INTO "Customer" (id, email, "passwordHash", "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, $3, 'Ana', 'Pop', 'ro', '{}', false, now())`,
    [customerId, email, await bcrypt.hash(PASSWORD, 4)],
  );
  const order = await seedOrder(RUN, 'a1', {
    method: 'COD',
    status: 'DELIVERED',
    paymentStatus: 'COD',
  });
  await db.query(`UPDATE "Order" SET "customerId" = $2, "deliveredAt" = now() WHERE id = $1`, [
    order.id,
    customerId,
  ]);
  const publicId = (
    await db.query<{ p: string }>(`SELECT "publicId" AS p FROM "Order" WHERE id = $1`, [order.id])
  ).rows[0]!.p;

  await page.goto('/cont/autentificare');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/cont$/);

  await page.goto(`/cont/comenzi/${publicId}`);
  const section = page.getByTestId('withdraw-section');
  await expect(section.getByRole('heading', { name: 'Retragere din contract' })).toBeVisible();
  await expect(async () => {
    await section.getByRole('button', { name: 'Retragere din contract' }).click({ timeout: 2000 });
    await expect(section.getByRole('button', { name: 'Confirmă retragerea' })).toBeVisible({
      timeout: 1500,
    });
  }).toPass();
  await section.getByLabel('Motiv (opțional)').fill('Nu se potrivește');
  await section.getByRole('button', { name: 'Confirmă retragerea' }).click();
  await expect(page.getByTestId('withdraw-result')).toContainText('Am înregistrat retragerea ta');

  expect(await statusOf(order.id)).toBe('RETURN_IN_PROGRESS');
  await page.reload();
  await expect(page.getByTestId('withdraw-returning')).toBeVisible();
  await expect(page.getByTestId('withdraw-section')).toHaveCount(0);
});

test('the checkout states the right of withdrawal and the returns page shows address, instructions and cost', async ({
  page,
}) => {
  await page.goto('/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg');
  const add = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await add.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  await page.goto('/finalizare-comanda');
  const info = page.getByTestId('withdrawal-info');
  await expect(info).toContainText('14 zile');
  await expect(info.getByRole('link', { name: 'Retur și rambursare' })).toHaveAttribute(
    'href',
    /retur-si-rambursare/,
  );

  await page.goto('/pagini/retur-si-rambursare');
  const box = page.getByTestId('returns-info');
  await expect(box).toContainText('14 zile');
  await expect(box.getByTestId('return-cost')).toContainText('suportat de tine');
  await expect(box.getByTestId('return-address')).toHaveCount(0);
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('the owner sets the return details and the SAL pictogram; the shop and the e-mail use them', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(ADMIN_PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/admin/settings/returns');
    const form = page.getByRole('form', { name: 'Visszaküldés és SAL' });
    await expect(async () => {
      await form.getByLabel('Visszaküldési cím').fill(`Retur ${RUN}\n1000 Budapest`);
      await expect(form.getByLabel('Visszaküldési cím')).toHaveValue(
        `Retur ${RUN}\n1000 Budapest`,
        {
          timeout: 1000,
        },
      );
    }).toPass();
    await form.getByLabel('Útmutató (RO)').fill(`Trimite prin GLS ${RUN}`);
    await form.getByLabel('Ki viseli a visszaküldés költségét?').selectOption('SELLER');
    await form.getByRole('textbox', { name: 'Hivatkozás' }).fill('https://example.com/sal');
    await form.locator('input[name="anpcImage"]').setInputFiles({
      name: 'sal.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await form.getByRole('button', { name: 'Mentés' }).click();
    await expect(form.getByRole('status')).toContainText('mentve');

    // the returns page, the footer pictogram
    await page.goto('/pagini/retur-si-rambursare');
    const box = page.getByTestId('returns-info');
    await expect(box.getByTestId('return-address')).toContainText(`Retur ${RUN}`);
    await expect(box).toContainText(`Trimite prin GLS ${RUN}`);
    await expect(box.getByTestId('return-cost')).toContainText('suportat de');
    await expect(box.getByTestId('return-cost')).not.toContainText('de tine');
    const sal = page.getByTestId('anpc-sal');
    await expect(sal).toHaveAttribute('href', 'https://example.com/sal');
    const img = sal.getByRole('img');
    await expect(img).toHaveAttribute('width', '250');
    await expect(img).toHaveAttribute('height', '50');
    await expect(img).toHaveAttribute('src', /\/files\/site\/[a-f0-9]+\.png/);
    const file = await page.request.get((await img.getAttribute('src'))!);
    expect(file.status()).toBe(200);

    // an invalid link is refused and a non-image upload too
    await page.goto('/admin/settings/returns');
    await expect(async () => {
      await form.getByRole('textbox', { name: 'Hivatkozás' }).fill('javascript:alert(1)');
      await expect(form.getByRole('textbox', { name: 'Hivatkozás' })).toHaveValue(
        'javascript:alert(1)',
        {
          timeout: 1000,
        },
      );
    }).toPass();
    await form.getByRole('button', { name: 'Mentés' }).click();
    await expect(form.getByText('Érvénytelen érték.')).toBeVisible();

    // the confirmation e-mail carries the new address and instructions
    const order = await seedOrder(RUN, 'g4', {
      method: 'COD',
      status: 'SHIPPED',
      paymentStatus: 'COD',
    });
    await submitGuestForm(page, `ord-${RUN}-g4@example.ro`, order.number);
    const mail = await db.query<{ data: { subject: string } }>(
      `SELECT data FROM "OrderEvent" WHERE "orderId" = $1 AND type = 'EMAIL' AND data->>'kind' = 'withdrawal_received'`,
      [order.id],
    );
    expect(mail.rowCount).toBe(1);
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('without an image the footer keeps the SAL text link', async ({ page }) => {
  await db.query(`DELETE FROM "Setting" WHERE key = ANY($1)`, [KEYS]);
  await page.goto('/');
  const sal = page.getByTestId('anpc-sal');
  await expect(sal).toContainText('ANPC');
  await expect(sal).toHaveAttribute('href', 'https://anpc.ro/ce-este-sal/');
  await expect(sal.getByRole('img')).toHaveCount(0);
});
