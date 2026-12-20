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
// The GLS template is a global setting and the COD report totals are shared: one worker.
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const PASSWORD = 'correct horse battery';
// A month no other test uses, so the report holds exactly the orders of this spec.
const MONTH = '2032-05';

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email LIKE $1`, [`ord-${RUN}-%`]);
  await db.query(`DELETE FROM "Customer" WHERE email LIKE $1`, [`e2e-${RUN}-sc-%`]);
  await db.query(`DELETE FROM "Setting" WHERE key = 'shipping.glsTrackingUrl'`);
});

async function loginOwner(page: Page) {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(ADMIN_PASSWORD);
  await page.getByLabel('E-mail').fill(owner.email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  return owner;
}

test('the account shows a GLS tracking link built from the tracking number, and the owner can change the link', async ({
  page,
}) => {
  const customerId = randomUUID();
  const email = `e2e-${RUN}-sc-acc@example.test`;
  await db.query(
    `INSERT INTO "Customer" (id, email, "passwordHash", "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, $3, 'Ana', 'Pop', 'ro', '{}', false, now())`,
    [customerId, email, await bcrypt.hash(PASSWORD, 4)],
  );
  const gls = await seedOrder(RUN, 'gls', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
    trackingNumber: `GLS${RUN}77`,
  });
  const other = await seedOrder(RUN, 'oth', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
    trackingNumber: `FAN${RUN}55`,
  });
  await db.query(`UPDATE "Order" SET "customerId" = $2, carrier = 'GLS' WHERE id = $1`, [
    gls.id,
    customerId,
  ]);
  await db.query(`UPDATE "Order" SET "customerId" = $2 WHERE id = $1`, [other.id, customerId]);
  const publicIdOf = async (id: string) =>
    (await db.query<{ p: string }>(`SELECT "publicId" AS p FROM "Order" WHERE id = $1`, [id]))
      .rows[0]!.p;

  await page.goto('/cont/autentificare');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/cont$/);

  // GLS parcel: the number is a link built from the default GLS address
  await page.goto(`/cont/comenzi/${await publicIdOf(gls.id)}`);
  const link = page.getByRole('link', { name: `GLS${RUN}77` });
  await expect(link).toHaveAttribute('href', new RegExp(`gls-group\\.com.*GLS${RUN}77`));
  // another carrier without a link of its own: plain text, no link
  await page.goto(`/cont/comenzi/${await publicIdOf(other.id)}`);
  await expect(page.getByText(`FAN${RUN}55`)).toBeVisible();
  await expect(page.getByRole('link', { name: `FAN${RUN}55` })).toHaveCount(0);

  // the owner changes the GLS address; the account follows
  const owner = await loginOwner(page);
  try {
    await page.goto('/admin/settings/shipping');
    const form = page.getByRole('form', { name: 'Ünnepnapok és készletjelzés' });
    await expect(async () => {
      await form
        .getByLabel('GLS csomagkövetési link')
        .fill(`https://track.example/${RUN}?parcel={number}`);
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByRole('status')).toContainText('A beállítások mentve.', {
        timeout: 6000,
      });
    }).toPass();
  } finally {
    await deleteAdmin(owner.id);
  }
  await page.goto(`/cont/comenzi/${await publicIdOf(gls.id)}`);
  await expect(page.getByRole('link', { name: `GLS${RUN}77` })).toHaveAttribute(
    'href',
    `https://track.example/${RUN}?parcel=GLS${RUN}77`,
  );
});

test('the COD reconciliation lists delivered COD orders, totals them and marks them received', async ({
  page,
}) => {
  const deliver = async (tag: string, totalBani: number, method: 'COD' | 'CARD', day: string) => {
    const o = await seedOrder(RUN, tag, {
      method,
      status: 'DELIVERED',
      paymentStatus: method === 'COD' ? 'COD' : 'PAID',
      trackingNumber: `T${RUN}${tag}`,
    });
    await db.query(
      `UPDATE "Order" SET "totalBani" = $2, "deliveredAt" = $3::timestamptz WHERE id = $1`,
      [o.id, totalBani, `${MONTH}-${day}T10:00:00Z`],
    );
    return o;
  };
  const a = await deliver('c1', 24_990, 'COD', '03');
  await deliver('c2', 15_050, 'COD', '14');
  await deliver('c3', 9_900, 'COD', '20');
  await deliver('k1', 50_000, 'CARD', '10');

  const owner = await loginOwner(page);
  try {
    await page.goto(`/admin/reports?tab=cod&month=${MONTH}`);
    // known dataset: 3 COD orders = 499.40 RON (the card order is not counted)
    await expect(page.getByTestId('cod-sum-total')).toContainText('499,40');
    await expect(page.getByTestId('cod-sum-received')).toContainText('0,00');
    await expect(page.getByTestId('cod-sum-outstanding')).toContainText('499,40');
    await expect(page.getByTestId('cod-table').locator('tbody tr')).toHaveCount(3);

    // mark the first order received
    const row = page.getByTestId('cod-table').locator('tbody tr', { hasText: `#${a.number}` });
    await expect(async () => {
      // once the click went through the button turns into "undo": only click while it is there
      const mark = row.getByRole('button', { name: `Megjelölés: beérkezett #${a.number}` });
      if (await mark.count()) await mark.click({ timeout: 2000 });
      await expect(page.getByTestId('cod-sum-received')).toContainText('249,90', {
        timeout: 6000,
      });
    }).toPass();
    await expect(page.getByTestId('cod-sum-outstanding')).toContainText('249,50');
    await expect(row).toContainText('Beérkezett (');

    // select the other two and mark them received too
    await page.goto(`/admin/reports?tab=cod&month=${MONTH}&status=outstanding`);
    await expect(page.getByTestId('cod-table').locator('tbody tr')).toHaveCount(2);
    await page.getByLabel('Összes kijelölése').check();
    await expect(async () => {
      await page
        .getByRole('button', { name: 'Megjelölés: beérkezett', exact: true })
        .click({ timeout: 2000 });
      await expect(page.getByTestId('cod-sum-outstanding')).toContainText('0,00', {
        timeout: 6000,
      });
    }).toPass();
    await expect(page.getByTestId('cod-sum-received')).toContainText('499,40');

    // the CSV has the three orders
    const csv = await page.request.get(`/api/admin/reports/cod?month=${MONTH}`);
    expect(csv.ok()).toBe(true);
    const lines = (await csv.text()).trim().split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain('249.90');
  } finally {
    await deleteAdmin(owner.id);
  }
});
