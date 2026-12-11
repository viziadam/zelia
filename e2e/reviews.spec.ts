import { createHmac, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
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
test.setTimeout(150_000);

const RUN = Date.now().toString(36);
const TROLLEY_SKU = 'PPB088-ALB-S';
const orders: string[] = [];
const customers: string[] = [];

/** The signed review link for an order line (same HMAC as the shop's `signToken`). */
const reviewToken = (itemId: string) =>
  `${itemId}.${createHmac('sha256', process.env.AUTH_SECRET!).update(`review:${itemId}`).digest('base64url')}`;

async function deliveredOrder(tag: string, opts: { status?: string; customerId?: string } = {}) {
  const o = await seedOrder(RUN, tag, {
    method: 'COD',
    status: opts.status ?? 'DELIVERED',
    paymentStatus: 'COD',
  });
  orders.push(o.id);
  const product = (
    await db.query<{ id: string }>(`SELECT id FROM "Product" WHERE sku = $1`, [TROLLEY_SKU])
  ).rows[0]!;
  await db.query(`UPDATE "OrderItem" SET "productId" = $2 WHERE "orderId" = $1`, [
    o.id,
    product.id,
  ]);
  await db.query(
    `UPDATE "Order" SET "deliveredAt" = now() - interval '8 days', "customerId" = $2 WHERE id = $1`,
    [o.id, opts.customerId ?? null],
  );
  const item = (
    await db.query<{ id: string }>(`SELECT id FROM "OrderItem" WHERE "orderId" = $1`, [o.id])
  ).rows[0]!;
  return { ...o, itemId: item.id, productId: product.id, publicId: `e2e-${RUN}-${tag}` };
}

test.afterAll(async () => {
  await db.query(
    `DELETE FROM "Review" WHERE "orderItemId" IN (SELECT id FROM "OrderItem" WHERE "orderId" = ANY($1::text[]))`,
    [orders],
  );
  await db.query(`DELETE FROM "Order" WHERE id = ANY($1::text[])`, [orders]);
  await db.query(`DELETE FROM "Customer" WHERE id = ANY($1::text[])`, [customers]);
});

/** Picks a star rating; the readout next to the stars only appears once React has taken over the page. */
async function rate(page: Page, stars: number) {
  await expect(async () => {
    await page.getByLabel(`${stars} din 5`, { exact: true }).check({ force: true, timeout: 2000 });
    await expect(page.getByText(`${stars} din 5`, { exact: true }).last()).toBeVisible({
      timeout: 1500,
    });
  }).toPass();
}

test('a verified buyer writes a review; the owner approves and replies; the stars show on the product', async ({
  page,
}) => {
  const order = await deliveredOrder('flow');
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    // ── the buyer
    await page.goto(`/recenzie?token=${encodeURIComponent(reviewToken(order.itemId))}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByTestId('review-product')).toHaveText('Geantă de test');
    await rate(page, 1);
    await page.getByLabel('Titlu (opțional)').fill('Foarte bun');
    await page.getByLabel('Recenzia ta').fill('scurt');
    await page.getByLabel('Numele tău').fill('Maria Ionescu');
    await page.getByRole('button', { name: 'Trimite recenzia' }).click();
    await expect(page.getByText('Prea scurt.')).toBeVisible();
    await rate(page, 4);
    await page.getByLabel('Recenzia ta').fill('Geanta e ușoară, spațioasă și bine făcută.');
    await page.getByRole('button', { name: 'Trimite recenzia' }).click();
    await expect(page.getByTestId('review-success')).toContainText('va apărea după verificare');

    const row = (
      await db.query(
        `SELECT status, rating, "customerId", "authorName" FROM "Review" WHERE "orderItemId" = $1`,
        [order.itemId],
      )
    ).rows;
    expect(row).toEqual([
      { status: 'PENDING', rating: 4, customerId: null, authorName: 'Maria Ionescu' },
    ]);
    // a pending review shows nowhere and the link works once
    await page.goto(`/recenzie?token=${encodeURIComponent(reviewToken(order.itemId))}`);
    await expect(page.getByTestId('review-blocked')).toHaveText(
      'Ai trimis deja o recenzie pentru acest produs.',
    );
    const slug = (
      await db.query<{ slug: string }>(
        `SELECT slug FROM "ProductTranslation" WHERE "productId" = $1 AND locale = 'ro'`,
        [order.productId],
      )
    ).rows[0]!.slug;
    await page.goto(`/p/${slug}`);
    await expect(page.getByTestId('reviews')).not.toContainText('Foarte bun');

    // ── the owner
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/admin/reviews');
    const item = page.getByTestId('review-item').filter({ hasText: 'Geanta e ușoară' });
    await expect(item).toContainText('Maria Ionescu');
    await expect(item).toContainText('Igazolt vásárló');
    await expect(async () => {
      if (await item.isVisible())
        await item.getByRole('button', { name: 'Jóváhagyás' }).click({ timeout: 2000 });
      await expect(item).toHaveCount(0, { timeout: 3000 });
    }).toPass();
    expect(
      (await db.query(`SELECT status FROM "Review" WHERE "orderItemId" = $1`, [order.itemId]))
        .rows[0]!.status,
    ).toBe('APPROVED');

    await page.goto('/admin/reviews?status=APPROVED');
    const approved = page.getByTestId('review-item').filter({ hasText: 'Geanta e ușoară' });
    await approved.getByLabel('A webshop válasza (nyilvános)').fill('Köszönjük, örülünk!');
    const saved = approved.getByRole('status').filter({ hasText: /mentve/i });
    await expect(async () => {
      if (!(await saved.isVisible()))
        await approved.getByRole('button', { name: 'Válasz mentése' }).click({ timeout: 2000 });
      await expect(saved).toBeVisible({ timeout: 3000 });
    }).toPass();
    const actions = await auditActions(owner.id);
    expect(actions).toEqual(expect.arrayContaining(['review.approve', 'review.reply']));

    // ── the shop
    await page.goto(`/p/${slug}`);
    const reviews = page.getByTestId('reviews');
    await expect(reviews).toContainText('Geanta e ușoară, spațioasă și bine făcută.');
    await expect(reviews).toContainText('Maria I.');
    await expect(reviews).not.toContainText('Ionescu');
    await expect(reviews).toContainText('Răspunsul magazinului');
    await expect(reviews.getByTestId('reviews-average')).toHaveText('4');
    await expect(page.getByRole('link', { name: /1 recenzie/ })).toBeVisible();
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
      '\n',
    );
    expect(ld).toContain('"aggregateRating"');
    expect(ld).toContain('"reviewCount":1');

    // the product card in a listing carries the stars too
    await page.goto('/cautare?q=troler+polipropilena');
    // the group's card (the L size) carries the stars of the whole model
    const card = page.locator('article').filter({ hasText: 'Troler polipropilenă' }).first();
    await expect(card.getByRole('img', { name: /4 din 5, 1 recenzie/ })).toBeVisible();
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('an order that has not arrived and a forged link cannot be reviewed', async ({ page }) => {
  const early = await deliveredOrder('early', { status: 'SHIPPED' });
  await page.goto(`/recenzie?token=${encodeURIComponent(reviewToken(early.itemId))}`);
  await expect(page.getByTestId('review-blocked')).toHaveText(
    'Poți scrie o recenzie după ce primești comanda.',
  );
  await page.goto(`/recenzie?token=${early.itemId}.forged`);
  await expect(page.getByTestId('review-blocked')).toHaveText('Linkul nu este valabil.');
  await page.goto('/ertekeles?token=nope'.replace('/ertekeles', '/hu/ertekeles'));
  await expect(page.getByTestId('review-blocked')).toHaveText('A link nem érvényes.');
});

test('a signed-in customer finds the review link on the delivered order and it turns into "sent"', async ({
  page,
}) => {
  const customerId = randomUUID();
  const email = `e2e-${RUN}-rev@example.test`;
  await db.query(
    `INSERT INTO "Customer" (id, email, "passwordHash", "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, $3, 'Ana', 'Popa', 'ro', '{}', false, now())`,
    [customerId, email, await bcrypt.hash('correct horse battery', 4)],
  );
  customers.push(customerId);
  const order = await deliveredOrder('acct', { customerId });
  await page.goto('/cont/autentificare');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill('correct horse battery');
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/cont$/);
  await page.goto(`/cont/comenzi/${order.publicId}`);
  // a click before hydration is lost: repeat the (idempotent) navigation click
  await expect(async () => {
    await page.getByTestId('write-review-link').click({ timeout: 2000 });
    await expect(page).toHaveURL(/\/recenzie\?token=/, { timeout: 4000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByLabel('Numele tău')).toHaveValue(/Ana Popa/);
  await db.query(
    `INSERT INTO "Review" (id, "productId", "orderItemId", "customerId", rating, body, locale, "authorName", status)
     VALUES ($1, $2, $3, $4, 5, 'Foarte mulțumită de geantă.', 'ro', 'Ana Popa', 'PENDING')`,
    [randomUUID(), order.productId, order.itemId, customerId],
  );
  await page.goto(`/cont/comenzi/${order.publicId}`);
  await expect(page.getByText('Recenzie trimisă')).toBeVisible();
  await expect(page.getByTestId('write-review-link')).toHaveCount(0);
});
