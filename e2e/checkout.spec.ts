import { expect, test } from '@playwright/test';
import pg from 'pg';

// Own pool (never ended here: workers can run a spec's tests in several rounds; the process exit closes it).
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

type Page = import('@playwright/test').Page;

const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg'; // 79,99 lei – below free shipping
const RUN = Date.now().toString(36);
const emailFor = (tag: string) => `e2e-${RUN}-${tag}@example.test`;

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email LIKE $1`, [`e2e-${RUN}-%@example.test`]);
});

/** The confirmation mail is sent after the response; wait for its order event (mock transport in e2e). */
async function confirmationMail(email: string) {
  let data: { status: string; subject: string; to: string; locale: string } | undefined;
  await expect(async () => {
    const { rows } = await db.query(
      `SELECT e.data FROM "OrderEvent" e JOIN "Order" o ON o.id = e."orderId"
        WHERE o.email = $1 AND e.type = 'EMAIL'`,
      [email],
    );
    expect(rows).toHaveLength(1);
    data = rows[0].data;
  }).toPass();
  return data!;
}

async function addToCart(page: Page, path: string, name: string, confirmation: RegExp) {
  await page.goto(path);
  const button = page.getByRole('button', { name, exact: true }).first();
  await expect(async () => {
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: confirmation })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
}

type Labels = {
  first: string;
  last: string;
  email: string;
  phone: string;
  county: string;
  city: string;
  street: string;
  postal: string;
  terms: RegExp;
  submit: string;
};
const RO: Labels = {
  first: 'Prenume',
  last: 'Nume',
  email: 'E-mail',
  phone: 'Telefon',
  county: 'Județ',
  city: 'Localitate',
  street: 'Stradă și număr',
  postal: 'Cod poștal',
  terms: /Am citit și accept/,
  submit: 'Plasează comanda cu obligație de plată',
};

async function fill(page: Page, l: Labels, email: string) {
  await page.getByLabel(l.first, { exact: true }).fill('Ana');
  await page.getByLabel(l.last, { exact: true }).fill('Popescu');
  await page.getByLabel(l.email, { exact: true }).fill(email);
  await page.getByLabel(l.phone, { exact: true }).fill('0721 234 567');
  await page.getByLabel(l.county).selectOption('Cluj');
  await page.getByLabel(l.city, { exact: true }).fill('Cluj-Napoca');
  await page.getByLabel(l.street, { exact: true }).fill('Strada Memorandumului 10');
  await page.getByLabel(l.postal, { exact: true }).fill('400114');
  await page.getByRole('radio', { name: /Ramburs|Utánvét|Cash on delivery/ }).check();
  await page.getByLabel(l.terms).check();
}

test.describe('checkout (ro)', () => {
  test('a cash-on-delivery order is placed and confirmed', async ({ page }) => {
    const email = emailFor('ro');
    await addToCart(page, COSMETIC, 'Adaugă în coș', /adăugat în coș/);
    await page.goto('/finalizare-comanda');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Finalizează comanda' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: /Ramburs/ }).check();
    // 79,99 + 19,99 shipping + 9,99 cash-on-delivery fee
    await expect(page.getByTestId('checkout-total')).toHaveText('109,97 lei');
    await fill(page, RO, email);
    await page.getByRole('button', { name: RO.submit }).click();
    await expect(page).toHaveURL(/\/comanda\/[\w-]+\/confirmare$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mulțumim pentru comandă!' }),
    ).toBeVisible();
    await expect(page.getByTestId('order-number')).toContainText(/Comanda nr\. \d{4,}/);
    await expect(page.getByTestId('order-total')).toHaveText('109,97 lei');
    await expect(page.getByText('Geantă cosmetică de călătorie – Negru')).toBeVisible();
    await expect(page.getByText('Plată la livrare: 109,97 lei')).toBeVisible();
    await expect(page.getByText(`Vei primi confirmarea pe e-mail la ${email}`)).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Formular de retragere' }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

    const { rows } = await db.query(
      `SELECT status, "paymentMethod", "paymentStatus", "totalBani", "shipCounty", phone, "vatMode"
         FROM "Order" WHERE email = $1`,
      [email],
    );
    expect(rows).toEqual([
      {
        status: 'CONFIRMED',
        paymentMethod: 'COD',
        paymentStatus: 'COD',
        totalBani: 10997,
        shipCounty: 'Cluj',
        phone: '+40721234567',
        vatMode: 'HU_SUBJECT_EXEMPT',
      },
    ]);

    const mail = await confirmationMail(email);
    expect(mail).toMatchObject({ status: 'sent', to: email, locale: 'ro' });
    expect(mail.subject).toMatch(/^Comanda ta nr\. \d{4,} a fost primită$/);

    // the cart is empty afterwards and the badge is reset
    await page.goto('/cos');
    await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău este gol' })).toBeVisible();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Coș, 0 produse' }),
    ).toBeVisible();
  });

  test('the form explains what is missing or wrong and places nothing', async ({ page }) => {
    await addToCart(page, COSMETIC, 'Adaugă în coș', /adăugat în coș/);
    await page.goto('/finalizare-comanda');
    const submit = page.getByRole('button', { name: RO.submit });
    await expect(async () => {
      await submit.click();
      await expect(page.getByText('Completează acest câmp.').first()).toBeVisible({
        timeout: 1500,
      });
    }).toPass();
    await expect(page.getByText('Completează acest câmp.')).toHaveCount(8);
    await expect(page.getByText(/trebuie să accepți termenii/)).toBeVisible();
    await expect(page).toHaveURL(/finalizare-comanda/);

    await page.getByLabel(RO.phone, { exact: true }).fill('+36 30 123 4567');
    await page.getByLabel(RO.postal, { exact: true }).fill('123');
    await page.getByLabel(RO.email, { exact: true }).fill('nu-e-email');
    await submit.click();
    await expect(page.getByText('Verifică valoarea introdusă.')).toHaveCount(3);
  });

  test('there is no company, CUI or legal-entity field', async ({ page }) => {
    await addToCart(page, COSMETIC, 'Adaugă în coș', /adăugat în coș/);
    await page.goto('/finalizare-comanda');
    await expect(page.getByLabel('Prenume', { exact: true })).toBeVisible();
    for (const re of [
      /CUI|CIF|cod fiscal/i,
      /firm|societate|companie|company/i,
      /persoan[ăa] juridic/i,
    ])
      await expect(page.getByLabel(re)).toHaveCount(0);
    expect(
      await page
        .locator('form input[name], form select[name]')
        .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).name)),
    ).toEqual(expect.not.arrayContaining(['company', 'companyName', 'cui', 'vatId', 'taxId']));
    await expect(page.getByRole('radio', { name: /Ramburs/ })).not.toBeChecked();
    // card is offered next to cash on delivery (offline test provider in development)
    await expect(page.getByRole('radio', { name: /Card bancar/ })).toBeChecked();
  });

  test('an empty cart is sent back to the cart page', async ({ page }) => {
    await page.goto('/finalizare-comanda');
    await expect(page).toHaveURL(/\/cos$/);
  });
});

test.describe('checkout (hu / en)', () => {
  test('Hungarian cash-on-delivery order', async ({ page }) => {
    await addToCart(page, '/hu' + COSMETIC, 'Kosárba', /kosárba tettük/);
    await page.goto('/hu/penztar');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rendelés véglegesítése' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: /Utánvét/ }).check();
    await expect(page.getByTestId('checkout-total')).toHaveText('109,97 lej');
    await fill(
      page,
      {
        first: 'Keresztnév',
        last: 'Vezetéknév',
        email: 'E-mail',
        phone: 'Telefon',
        county: 'Megye',
        city: 'Település',
        street: 'Utca és házszám',
        postal: 'Irányítószám',
        terms: /Elolvastam és elfogadom/,
        submit: '',
      },
      emailFor('hu'),
    );
    await page.getByRole('button', { name: 'Megrendelés fizetési kötelezettséggel' }).click();
    await expect(page).toHaveURL(/\/hu\/rendeles\/[\w-]+\/visszaigazolas$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Köszönjük a rendelésedet!' }),
    ).toBeVisible();
    const { rows } = await db.query(`SELECT locale FROM "Order" WHERE email = $1`, [
      emailFor('hu'),
    ]);
    expect(rows).toEqual([{ locale: 'hu' }]);
    expect((await confirmationMail(emailFor('hu'))).subject).toMatch(
      /^A\(z\) \d{4,}\. számú rendelésedet megkaptuk$/,
    );
  });

  test('English cash-on-delivery order', async ({ page }) => {
    await addToCart(page, '/en' + COSMETIC, 'Add to cart', /added to your cart/);
    await page.goto('/en/checkout');
    await page.getByRole('radio', { name: /Cash on delivery/ }).check();
    await expect(page.getByTestId('checkout-total')).toHaveText('RON 109.97');
    await fill(
      page,
      {
        first: 'First name',
        last: 'Last name',
        email: 'E-mail',
        phone: 'Phone',
        county: 'County',
        city: 'City / town',
        street: 'Street and number',
        postal: 'Postal code',
        terms: /I have read and accept/,
        submit: '',
      },
      emailFor('en'),
    );
    await page.getByRole('button', { name: 'Place order with obligation to pay' }).click();
    await expect(page).toHaveURL(/\/en\/order\/[\w-]+\/confirmation$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Thank you for your order!' }),
    ).toBeVisible();
    await expect(page.getByText('Pay on delivery: RON 109.97')).toBeVisible();
    expect((await confirmationMail(emailFor('en'))).subject).toMatch(
      /^We received your order no\. \d{4,}$/,
    );
  });
});
