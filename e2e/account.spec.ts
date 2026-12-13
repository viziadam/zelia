import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { clickUntil } from './support/hydration';

// Own pool (never ended here: workers can run a spec's tests in several rounds; the process exit closes it).
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const RUN = Date.now().toString(36);
const mail = (tag: string) => `e2e-${RUN}-acc-${tag}@example.test`;
const PASSWORD = 'correct horse battery';
const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg';

type Page = import('@playwright/test').Page;

// The sign-in and registration limits are per client address; give this spec its own.
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });

test.afterAll(async () => {
  await db.query(`DELETE FROM "Order" WHERE email LIKE $1`, [`e2e-${RUN}-acc-%`]);
  await db.query(
    `DELETE FROM "Cart" WHERE "customerId" IN (SELECT id FROM "Customer" WHERE email LIKE $1)`,
    [`e2e-${RUN}-acc-%`],
  );
  await db.query(
    `DELETE FROM "ConsentLog" WHERE subject IN (SELECT id FROM "Customer" WHERE email LIKE $1)`,
    [`e2e-${RUN}-acc-%`],
  );
  await db.query(`DELETE FROM "Customer" WHERE email LIKE $1`, [`e2e-${RUN}-acc-%`]);
});

/** Creates an account directly (the registration form is covered by its own test). */
async function seedCustomer(tag: string, extra: { address?: boolean } = {}) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO "Customer" (id, email, "passwordHash", "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, $3, 'Ana', 'Pop', 'ro', '{}', false, now())`,
    [id, mail(tag), await bcrypt.hash(PASSWORD, 4)],
  );
  if (extra.address) {
    await db.query(
      `INSERT INTO "Address" (id, "customerId", "firstName", "lastName", phone, county, city, street, "postalCode", "isDefault")
       VALUES ($1, $2, 'Ana', 'Pop', '+40721234567', 'Cluj', 'Cluj-Napoca', 'Strada Memorandumului 10', '400114', true)`,
      [randomUUID(), id],
    );
  }
  return { id, email: mail(tag) };
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/cont/autentificare');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
}

/** Signs in with the right password and waits until the account page is shown. */
async function login(page: Page, email: string) {
  await signIn(page, email);
  await expect(page).toHaveURL(/\/cont$/);
}

async function addToCart(page: Page) {
  await page.goto(COSMETIC);
  const button = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
}

test.describe('customer account (ro)', () => {
  // Several page loads and a server round trip per step: allow for a busy machine.
  test.setTimeout(90_000);

  test('registration → order → the order shows up in the account', async ({ page }) => {
    const email = mail('flow');
    await page.goto('/cont/inregistrare');
    await expect(page.getByRole('heading', { level: 1, name: 'Creează un cont' })).toBeVisible();
    // validation first
    await expect(async () => {
      await page.getByRole('button', { name: 'Creează contul' }).click();
      await expect(page.getByText('Completează acest câmp.').first()).toBeVisible({
        timeout: 2000,
      });
    }).toPass();
    await page.getByLabel('Prenume', { exact: true }).fill('Ana');
    await page.getByLabel('Nume', { exact: true }).fill('Popescu');
    await page.getByLabel('E-mail', { exact: true }).fill(email);
    await page.getByLabel('Parolă', { exact: true }).fill('short');
    await page.getByLabel(/Am citit și accept/).check();
    await page.getByRole('button', { name: 'Creează contul' }).click();
    await expect(page.getByText('Parola trebuie să aibă cel puțin 10 caractere.')).toBeVisible();
    await page.getByLabel('Parolă', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Creează contul' }).click();
    await expect(page).toHaveURL(/\/cont$/);
    await expect(page.getByTestId('account-hello')).toHaveText('Bună, Ana!');

    // the consent was logged with the text the visitor saw
    const consent = await db.query(
      `SELECT c.kind, c.text FROM "ConsentLog" c JOIN "Customer" u ON u.id = c.subject WHERE u.email = $1 ORDER BY c.kind`,
      [email],
    );
    expect(consent.rows.map((r) => r.kind).sort()).toEqual(['PRIVACY', 'TERMS']);
    expect(consent.rows[0]?.text).toContain('Am citit și accept');

    // a saved address pre-fills the checkout, and the order is tied to the account
    await page.goto('/cont/adrese');
    const form = page.getByRole('form', { name: 'Adaugă o adresă' });
    // the click can land before hydration; retry only while the form is still closed
    await expect(async () => {
      if (!(await form.isVisible())) {
        await page.getByRole('button', { name: 'Adaugă o adresă' }).click();
      }
      await expect(form).toBeVisible({ timeout: 2000 });
    }).toPass();
    await form.getByLabel('Prenume', { exact: true }).fill('Ana');
    await form.getByLabel('Nume', { exact: true }).fill('Popescu');
    await form.getByLabel('Telefon', { exact: true }).fill('0721 234 567');
    await form.getByLabel('Județ').selectOption('Cluj');
    await form.getByLabel('Localitate', { exact: true }).fill('Cluj-Napoca');
    await form.getByLabel('Stradă și număr', { exact: true }).fill('Strada Memorandumului 10');
    await form.getByLabel('Cod poștal', { exact: true }).fill('400114');
    await form.getByRole('button', { name: 'Salvează adresa' }).click();
    await expect(page.getByTestId('address-list')).toContainText('Strada Memorandumului 10');

    await addToCart(page);
    await page.goto('/finalizare-comanda');
    await expect(page.getByLabel('E-mail', { exact: true })).toHaveValue(email);
    await expect(page.getByLabel('Stradă și număr', { exact: true })).toHaveValue(
      'Strada Memorandumului 10',
    );
    await expect(page.getByLabel('Județ')).toHaveValue('Cluj');
    await page.getByRole('radio', { name: /Ramburs/ }).check();
    await page.getByLabel(/Am citit și accept/).check();
    await page.getByRole('button', { name: 'Plasează comanda cu obligație de plată' }).click();
    await expect(page).toHaveURL(/\/comanda\/[\w-]+\/confirmare$/);
    const publicId = page.url().split('/').at(-2)!;

    await page.goto('/cont/comenzi');
    const list = page.getByTestId('order-list');
    await expect(list).toContainText(/Comanda nr\. \d{4,}/);
    await expect(list).toContainText('Confirmată');
    await list.getByRole('link', { name: 'Vezi detalii' }).click();
    await expect(page.getByTestId('order-detail-title')).toContainText(/Comanda nr\. \d{4,}/);
    await expect(page.getByText('Geantă cosmetică de călătorie – Negru')).toBeVisible();
    await expect(page.getByText('Strada Memorandumului 10')).toBeVisible();

    // someone else's order id is "not found" for another customer
    await page.context().clearCookies();
    const other = await seedCustomer('other');
    await login(page, other.email);
    const res = await page.goto(`/cont/comenzi/${publicId}`);
    expect(res?.status()).toBe(404);
  });

  test('account pages need a sign-in and the form refuses wrong passwords', async ({ page }) => {
    for (const path of [
      '/cont',
      '/cont/comenzi',
      '/cont/adrese',
      '/cont/favorite',
      '/cont/setari',
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/cont\/autentificare$/);
    }
    expect((await page.request.get('/api/account/export')).status()).toBe(401);
    const user = await seedCustomer('login');
    await signIn(page, user.email, 'a wrong password!');
    await expect(page.getByText('E-mailul sau parola nu sunt corecte.')).toBeVisible();
    await login(page, user.email);
    await expect(page.getByTestId('account-hello')).toHaveText('Bună, Ana!');
    // already signed in: the sign-in page forwards to the account
    await page.goto('/cont/autentificare');
    await expect(page).toHaveURL(/\/cont$/);
    const signOut = page
      .getByRole('navigation', { name: 'Contul meu' })
      .getByRole('button', { name: 'Ieși din cont' });
    await expect(async () => {
      if (new URL(page.url()).pathname !== '/') await signOut.click({ timeout: 1000 });
      await expect(page).toHaveURL(/\/$/, { timeout: 3000 });
    }).toPass();
    await page.goto('/cont');
    await expect(page).toHaveURL(/\/cont\/autentificare$/);
  });

  test('the guest cart follows the customer after signing in', async ({ page }) => {
    const user = await seedCustomer('cart');
    await addToCart(page);
    await login(page, user.email);
    await page.goto('/cos');
    await expect(page.getByText('Geantă cosmetică de călătorie').first()).toBeVisible();
    const row = await db.query(`SELECT "customerId" FROM "Cart" WHERE "customerId" = $1`, [
      user.id,
    ]);
    expect(row.rowCount).toBe(1);
    // a second browser (no cookies) signing in gets the same cart
    const second = await page
      .context()
      .browser()!
      .newContext({ baseURL: test.info().project.use.baseURL });
    const p2 = await second.newPage();
    await signIn(p2, user.email);
    await expect(p2).toHaveURL(/\/cont$/);
    await p2.goto('/cos');
    await expect(p2.getByText('Geantă cosmetică de călătorie').first()).toBeVisible();
    await second.close();
  });

  test('favorites: guests are asked to sign in, customers can save, see and move products', async ({
    page,
  }) => {
    const user = await seedCustomer('fav');
    await page.goto(COSMETIC);
    const heart = page.getByRole('button', { name: 'Adaugă la favorite' }).first();
    await expect(async () => {
      await heart.click();
      await expect(
        page.getByRole('alert').filter({ hasText: 'Intră în cont ca să salvezi' }),
      ).toBeVisible({
        timeout: 2000,
      });
    }).toPass();

    await login(page, user.email);
    await page.goto(COSMETIC);
    const save = page.getByRole('button', { name: 'Adaugă la favorite' }).first();
    await expect(async () => {
      await save.click();
      await expect(page.getByRole('button', { name: 'Șterge din favorite' }).first()).toBeVisible({
        timeout: 2000,
      });
    }).toPass();

    await page.goto('/cont/favorite');
    const grid = page.getByTestId('favorites-grid');
    await expect(grid).toContainText('Geantă cosmetică de călătorie');
    // the card heart shows the saved state, and removing it works
    await page.getByRole('button', { name: 'Șterge din favorite' }).first().click();
    await expect(page.getByRole('button', { name: 'Adaugă la favorite' }).first()).toBeVisible();
    const left = await db.query(
      `SELECT count(*)::int AS n FROM "WishlistItem" i JOIN "Wishlist" w ON w.id = i."wishlistId" WHERE w."customerId" = $1`,
      [user.id],
    );
    expect(left.rows[0].n).toBe(0);

    // cart → favorites
    await addToCart(page);
    await page.goto('/cos');
    const empty = page.getByRole('heading', { level: 1, name: 'Coșul tău este gol' });
    await expect(async () => {
      if (!(await empty.isVisible())) {
        await page.getByRole('button', { name: 'Mută la favorite' }).click({ timeout: 2000 });
      }
      await expect(empty).toBeVisible({ timeout: 3000 });
    }).toPass();
    await page.goto('/cont/favorite');
    await expect(page.getByTestId('favorites-grid')).toContainText('Geantă cosmetică de călătorie');
  });

  test('addresses can be edited, set as default and deleted', async ({ page }) => {
    const user = await seedCustomer('addr', { address: true });
    await login(page, user.email);
    await page.goto('/cont/adrese');
    const list = page.getByTestId('address-list');
    await expect(list).toContainText('Strada Memorandumului 10');
    await expect(list).toContainText('Implicită');
    const form = page.getByRole('form', { name: 'Modifică' });
    // clicks before hydration are lost: retry until the form is open
    await expect(async () => {
      if (!(await form.isVisible())) await list.getByRole('button', { name: 'Modifică' }).click();
      await expect(form).toBeVisible({ timeout: 1000 });
    }).toPass();
    await form.getByLabel('Stradă și număr', { exact: true }).fill('Strada Noua 5');
    await form.getByLabel('Cod poștal', { exact: true }).fill('12');
    await expect(async () => {
      await form.getByRole('button', { name: 'Salvează adresa' }).click();
      await expect(form.getByText('Verifică valoarea introdusă.')).toBeVisible({ timeout: 1000 });
    }).toPass();
    await form.getByLabel('Cod poștal', { exact: true }).fill('400115');
    await form.getByRole('button', { name: 'Salvează adresa' }).click();
    await expect(list).toContainText('Strada Noua 5');
    page.once('dialog', (d) => d.accept());
    await list.getByRole('button', { name: 'Șterge' }).click();
    await expect(page.getByText('Nu ai nicio adresă salvată.')).toBeVisible();
  });

  test('password reset with a one-time link', async ({ page }) => {
    const user = await seedCustomer('reset');
    // asking for a link never reveals whether the address has an account
    await page.goto('/cont/parola-uitata');
    await page.getByLabel('E-mail', { exact: true }).fill('nobody-here@example.test');
    const notice = 'Dacă există un cont cu această adresă';
    const send = page.getByRole('button', { name: 'Trimite linkul' });
    await clickUntil(send, page.getByRole('status').filter({ hasText: notice }), 3000);
    await page.goto('/cont/parola-uitata');
    await page.getByLabel('E-mail', { exact: true }).fill(user.email);
    await clickUntil(send, page.getByRole('status').filter({ hasText: notice }), 3000);
    await expect
      .poll(
        async () =>
          (await db.query(`SELECT 1 FROM "PasswordResetToken" WHERE "customerId" = $1`, [user.id]))
            .rowCount,
      )
      .toBe(1);

    // the mail itself is checked in the unit/DB tests; here we use a token we know
    const token = `e2e-token-${RUN}-reset-abcdefghijklmnop`;
    await db.query(`DELETE FROM "PasswordResetToken" WHERE "customerId" = $1`, [user.id]);
    await db.query(
      `INSERT INTO "PasswordResetToken" (id, "customerId", "tokenHash", "expiresAt") VALUES ($1, $2, $3, now() + interval '1 hour')`,
      [randomUUID(), user.id, createHash('sha256').update(token).digest('hex')],
    );
    await page.goto(`/cont/resetare-parola?token=${token}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.getByLabel('Parolă nouă').fill('short');
    await clickUntil(
      page.getByRole('button', { name: 'Salvează parola' }),
      page.getByText('Parola trebuie să aibă cel puțin 10 caractere.'),
    );
    await page.getByLabel('Parolă nouă').fill('a completely new password');
    await page.getByRole('button', { name: 'Salvează parola' }).click();
    await expect(page.getByText('Parola a fost schimbată.')).toBeVisible();
    // the link works only once
    await page.goto(`/cont/resetare-parola?token=${token}`);
    await expect(page.getByText('Linkul nu mai este valabil.').first()).toBeVisible();
    await signIn(page, user.email, PASSWORD);
    await expect(page.getByText('E-mailul sau parola nu sunt corecte.')).toBeVisible();
    await signIn(page, user.email, 'a completely new password');
    await expect(page).toHaveURL(/\/cont$/);
  });

  test('settings: language and data export, deletion request', async ({ page }) => {
    const user = await seedCustomer('set');
    await login(page, user.email);
    await page.goto('/cont/setari');
    await page.getByLabel('Telefon (opțional)').fill('0722 111 222');
    await page.getByLabel(/Vreau să primesc oferte/).check();
    await page.getByRole('button', { name: 'Salvează', exact: true }).click();
    await expect(page.getByText('Modificările au fost salvate.')).toBeVisible();
    const saved = await db.query(`SELECT phone, "newsletterOptIn" FROM "Customer" WHERE id = $1`, [
      user.id,
    ]);
    expect(saved.rows[0]).toEqual({ phone: '+40722111222', newsletterOptIn: true });
    const consent = await db.query(
      `SELECT granted FROM "ConsentLog" WHERE subject = $1 AND kind = 'NEWSLETTER'`,
      [user.id],
    );
    expect(consent.rows).toEqual([{ granted: true }]);

    // GDPR export: the customer's own data as JSON, not cached
    const exportRes = await page.request.get('/api/account/export');
    expect(exportRes.status()).toBe(200);
    expect(exportRes.headers()['cache-control']).toContain('no-store');
    expect(exportRes.headers()['content-disposition']).toContain('attachment');
    const dump = await exportRes.json();
    expect(dump.account.email).toBe(user.email);
    expect(JSON.stringify(dump)).not.toContain('passwordHash');

    await page.getByRole('button', { name: 'Cere ștergerea contului' }).click();
    await expect(page.getByText(/Ai cerut ștergerea contului/)).toBeVisible();
    await page.getByRole('button', { name: 'Retrage cererea' }).click();
    await expect(page.getByRole('button', { name: 'Cere ștergerea contului' })).toBeVisible();

    // switching the language moves the page to Hungarian
    await page.getByLabel('Limba preferată').selectOption('hu');
    await page.getByRole('button', { name: 'Salvează', exact: true }).click();
    await expect(page).toHaveURL(/\/hu\/fiok\/beallitasok$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Fiókbeállítások' })).toBeVisible();
    const lang = await db.query(`SELECT locale FROM "Customer" WHERE id = $1`, [user.id]);
    expect(lang.rows[0].locale).toBe('hu');
  });

  test('Hungarian and English sign-in pages', async ({ page }) => {
    await page.goto('/hu/fiok/belepes');
    await expect(page.getByRole('heading', { level: 1, name: 'Belépés' })).toBeVisible();
    await page.goto('/en/account/register');
    await expect(page.getByRole('heading', { level: 1, name: 'Create an account' })).toBeVisible();
  });
});
