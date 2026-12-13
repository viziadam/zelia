import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  PASSWORD,
  auditActions,
  createAdmin,
  currentCode,
  db,
  deleteAdmin,
} from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

const RUN = Date.now().toString(36);
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const emails: string[] = [];

test.afterAll(async () => {
  if (!emails.length) return;
  await db.query(`DELETE FROM "NewsletterSubscriber" WHERE email = ANY($1::text[])`, [emails]);
  await db.query(`DELETE FROM "ConsentLog" WHERE subject = ANY($1::text[])`, [emails]);
});

const statusOf = async (email: string) =>
  (
    await db.query<{ status: string }>(
      `SELECT status FROM "NewsletterSubscriber" WHERE email = $1`,
      [email],
    )
  ).rows[0]?.status;

/** Fills the form and submits until the "check your inbox" answer shows (a click before hydration is lost). */
async function subscribeVia(page: Page, formTestId: string, email: string) {
  const form = page.getByTestId(formTestId);
  await expect(async () => {
    await form.getByLabel('Adresa ta de e-mail').fill(email);
    await form.getByRole('button', { name: 'Abonează-te' }).click({ timeout: 2000 });
    await expect(form.getByText('Verifică-ți e-mailul')).toBeVisible({ timeout: 3000 });
  }).toPass();
}

test('footer sign-up: pending until the link is opened, then active; repeated and bad links are harmless', async ({
  page,
}) => {
  const email = `e2e-${RUN}-footer@example.test`;
  emails.push(email);
  await page.goto('/');
  await page.getByTestId('newsletter-form-footer').getByLabel('Adresa ta de e-mail').fill('nope');
  await expect(async () => {
    await page
      .getByTestId('newsletter-form-footer')
      .getByRole('button', { name: 'Abonează-te' })
      .click({ timeout: 2000 });
    await expect(page.getByText('Introdu o adresă de e-mail validă.')).toBeVisible({
      timeout: 1500,
    });
  }).toPass();

  await subscribeVia(page, 'newsletter-form-footer', email);
  await expect.poll(() => statusOf(email)).toBe('PENDING');

  // the mail itself is checked in the DB tests; here the stored token is replaced by one we know
  const token = `e2e-${RUN}-confirm-token-abcdefghijkl`;
  await db.query(`UPDATE "NewsletterSubscriber" SET "doubleOptInToken" = $2 WHERE email = $1`, [
    email,
    sha256(token),
  ]);
  await page.goto(`/newsletter/confirmare?token=${token}`);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByTestId('newsletter-result')).toHaveText(
    'Mulțumim! Abonarea ta este confirmată.',
  );
  expect(await statusOf(email)).toBe('ACTIVE');
  await page.reload();
  await expect(page.getByTestId('newsletter-result')).toContainText('confirmată');

  await page.goto('/newsletter/confirmare?token=not-a-real-token-at-all-0000');
  await expect(page.getByTestId('newsletter-result')).toHaveText('Linkul nu mai este valabil.');
  await page.goto('/newsletter/dezabonare?token=1.forged');
  await expect(page.getByTestId('newsletter-result')).toHaveText('Linkul nu este valabil.');
  await page.goto('/hu/hirlevel/leiratkozas?token=1.forged');
  await expect(page.getByTestId('newsletter-result')).toHaveText('A link nem érvényes.');
});

test('the homepage block signs up too, in Hungarian', async ({ page }) => {
  const email = `e2e-${RUN}-home@example.test`;
  emails.push(email);
  await page.goto('/hu');
  const form = page.getByTestId('newsletter-form-homepage');
  await expect(page.getByRole('heading', { name: 'Maradj naprakész' })).toBeVisible();
  await expect(async () => {
    await form.getByLabel('E-mail-címed').fill(email);
    await form.getByRole('button', { name: 'Feliratkozom' }).click({ timeout: 2000 });
    await expect(form.getByText('Nézd meg a postaládádat')).toBeVisible({ timeout: 3000 });
  }).toPass();
  await expect.poll(() => statusOf(email)).toBe('PENDING');
  const row = await db.query<{ locale: string; source: string }>(
    `SELECT locale, source FROM "NewsletterSubscriber" WHERE email = $1`,
    [email],
  );
  expect(row.rows[0]).toEqual({ locale: 'hu', source: 'homepage' });
});

test('the owner sees the list, filters it, exports a CSV and sets the reminder delay', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const active = `e2e-${RUN}-adm-active@example.test`;
  const pending = `e2e-${RUN}-adm-pending@example.test`;
  emails.push(active, pending);
  await db.query(
    `INSERT INTO "NewsletterSubscriber" (id, email, status, locale, "consentAt", "confirmedAt", source)
     VALUES (gen_random_uuid()::text, $1, 'ACTIVE', 'ro', now(), now(), 'footer'),
            (gen_random_uuid()::text, $2, 'PENDING', 'hu', now(), NULL, 'homepage')`,
    [active, pending],
  );
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto(`/admin/newsletter?q=${RUN}-adm`);
    const table = page.getByTestId('newsletter-subscribers');
    await expect(table).toContainText(active);
    await expect(table).toContainText(pending);
    await expect(page.getByTestId('count-ACTIVE')).not.toHaveText('0');

    await page.goto(`/admin/newsletter?q=${RUN}-adm&status=PENDING`);
    await expect(page.getByTestId('newsletter-subscribers')).not.toContainText(active);
    await expect(page.getByTestId('newsletter-subscribers')).toContainText(pending);

    // the CSV export carries the signed-in session, is audited and holds only the asked status
    const res = await page.request.get('/api/admin/newsletter/export?status=ACTIVE');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/csv');
    const csv = await res.text();
    expect(csv).toContain(`${active};ACTIVE;ro;footer;`);
    expect(csv).not.toContain(pending);
    expect(await auditActions(owner.id)).toContain('newsletter.export');

    // the reminder delay
    await page.goto('/admin/newsletter');
    const field = page.getByLabel('Várakozás az emlékeztető előtt (óra)');
    await expect(field).toHaveValue('24');
    await field.fill('999');
    const save = page.getByRole('button', { name: 'Mentés' });
    await expect(async () => {
      await save.click({ timeout: 2000 });
      await expect(page.getByText('Az érték a megengedett tartományon kívül van.')).toBeVisible({
        timeout: 3000,
      });
    }).toPass();
    await field.fill('36');
    await expect(async () => {
      if (
        !(await page
          .getByRole('status')
          .filter({ hasText: /mentve/i })
          .isVisible())
      )
        await save.click({ timeout: 2000 });
      await expect(page.getByRole('status').filter({ hasText: /mentve/i })).toBeVisible({
        timeout: 3000,
      });
    }).toPass();
    await page.reload();
    await expect(page.getByLabel('Várakozás az emlékeztető előtt (óra)')).toHaveValue('36');
    expect(await auditActions(owner.id)).toContain('newsletter.settings');
  } finally {
    await db.query(`DELETE FROM "Setting" WHERE key = 'newsletter.abandonedCartHours'`);
    await deleteAdmin(owner.id);
  }
});

test('the export needs an admin session', async ({ request }) => {
  // no session at all
  const res = await request.get('/api/admin/newsletter/export');
  expect(res.status()).toBe(401);
});
