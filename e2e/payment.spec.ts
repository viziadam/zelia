import { expect, test } from '@playwright/test';
import pg from 'pg';
import Stripe from 'stripe';

// Own pool (never ended here: workers can run a spec's tests in several rounds; the process exit closes it).
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const RUN = Date.now().toString(36);
const emailFor = (tag: string) => `e2e-${RUN}-pay-${tag}@example.test`;

type Page = import('@playwright/test').Page;
const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg';

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email LIKE $1`, [`e2e-${RUN}-pay-%@example.test`]);
});

async function placeCardOrder(page: Page, email: string) {
  await page.goto(COSMETIC);
  const add = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await add.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  await page.goto('/finalizare-comanda');
  await page.getByLabel('Prenume', { exact: true }).fill('Ion');
  await page.getByLabel('Nume', { exact: true }).fill('Ionescu');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Telefon', { exact: true }).fill('0722 333 444');
  await page.getByLabel('Județ').selectOption('Iași');
  await page.getByLabel('Localitate', { exact: true }).fill('Iași');
  await page.getByLabel('Stradă și număr', { exact: true }).fill('Strada Lăpușneanu 1');
  await page.getByLabel('Cod poștal', { exact: true }).fill('700001');
  await page.getByRole('radio', { name: /Card bancar/ }).check();
  // card: no cash-on-delivery fee → 79,99 + 19,99
  await expect(page.getByTestId('checkout-total')).toHaveText('99,98 lei');
  await page.getByLabel(/Am citit și accept/).check();
  await page.getByRole('button', { name: 'Plasează comanda cu obligație de plată' }).click();
  await expect(page).toHaveURL(/\/comanda\/[\w-]+\/confirmare$/);
}

const status = async (email: string) =>
  (await db.query(`SELECT status, "paymentStatus" FROM "Order" WHERE email = $1`, [email])).rows[0];

const mailCount = async (email: string) =>
  Number(
    (
      await db.query(
        `SELECT count(*) FROM "OrderEvent" e JOIN "Order" o ON o.id = e."orderId"
          WHERE o.email = $1 AND e.type = 'EMAIL' AND e.data->>'status' = 'sent'`,
        [email],
      )
    ).rows[0].count,
  );

test.describe('card payment (offline test provider)', () => {
  test('a declined card keeps the order open; a good card then confirms it', async ({ page }) => {
    const email = emailFor('flow');
    await placeCardOrder(page, email);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mai e un pas: plătește comanda' }),
    ).toBeVisible();
    await expect(page.getByText('Mod de test')).toBeVisible();
    expect(await status(email)).toEqual({ status: 'AWAITING_PAYMENT', paymentStatus: 'PENDING' });

    const card = page.getByLabel('Număr card (test)');
    const pay = page.getByRole('button', { name: /^Plătește / });
    await expect(async () => {
      await card.fill('4000 0000 0000 0002');
      await pay.click();
      await expect(page.getByText('Plata nu a reușit').first()).toBeVisible({ timeout: 2500 });
    }).toPass();
    expect(await status(email)).toEqual({ status: 'AWAITING_PAYMENT', paymentStatus: 'FAILED' });
    expect(await mailCount(email)).toBe(0); // no confirmation while the order is unpaid

    await card.fill('4242 4242 4242 4242');
    await pay.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mulțumim pentru comandă!' }),
    ).toBeVisible();
    await expect(page.getByText('Plătit cu cardul.')).toBeVisible();
    await expect(page.getByLabel('Număr card (test)')).toHaveCount(0);
    expect(await status(email)).toEqual({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(await mailCount(email)).toBe(1);
  });

  test('the cash-on-delivery order page has no payment form', async ({ page }) => {
    await page.goto('/');
    const { rows } = await db.query(
      `SELECT "publicId" FROM "Order" WHERE "paymentMethod" = 'COD' LIMIT 1`,
    );
    await page.goto(`/comanda/${rows[0].publicId}/confirmare`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mulțumim pentru comandă!' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Plătește cu cardul' })).toHaveCount(0);
  });
});

test.describe('Stripe webhook endpoint', () => {
  const MOCK_SECRET = 'whsec_mock_development_only';
  const body = (orderId: string, intent: string) =>
    JSON.stringify({
      id: 'evt_e2e',
      object: 'event',
      type: 'payment_intent.succeeded',
      data: { object: { id: intent, object: 'payment_intent', metadata: { orderId } } },
    });

  test('rejects missing and wrong signatures, accepts a valid one and confirms the order', async ({
    page,
    request,
  }) => {
    const email = emailFor('hook');
    await placeCardOrder(page, email);
    const { rows } = await db.query(
      `SELECT id, "stripePaymentIntentId" AS pi FROM "Order" WHERE email = $1`,
      [email],
    );
    const payload = body(rows[0].id, rows[0].pi);

    const none = await request.post('/api/webhooks/stripe', { data: payload });
    expect(none.status()).toBe(400);
    const stripe = new Stripe('sk_test_e2e');
    const wrong = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_wrong' });
    const bad = await request.post('/api/webhooks/stripe', {
      data: payload,
      headers: { 'stripe-signature': wrong },
    });
    expect(bad.status()).toBe(400);
    expect(await status(email)).toEqual({ status: 'AWAITING_PAYMENT', paymentStatus: 'PENDING' });

    const good = stripe.webhooks.generateTestHeaderString({ payload, secret: MOCK_SECRET });
    const ok = await request.post('/api/webhooks/stripe', {
      data: payload,
      headers: { 'stripe-signature': good },
    });
    expect(ok.status()).toBe(200);
    expect(await status(email)).toEqual({ status: 'CONFIRMED', paymentStatus: 'PAID' });
  });
});
