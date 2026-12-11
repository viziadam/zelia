import { expect, test } from '@playwright/test';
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
test.setTimeout(180_000);
// The tests share global settings (feed switches, token) and `afterAll` resets them, so they must not run in
// parallel workers (`fullyParallel` would let one worker's reset hit another's toggle).
test.describe.configure({ mode: 'serial' });

const storedToken = async () =>
  (await db.query<{ value: string }>(`SELECT value FROM "Setting" WHERE key = 'feeds.token'`))
    .rows[0]?.value;

test.afterAll(async () => {
  await db.query(`DELETE FROM "Setting" WHERE key LIKE 'feeds.enabled.%'`);
});

test('feeds are served only with the right key, for known files and languages', async ({
  request,
}) => {
  // the first call creates the key
  expect((await request.get('/api/feeds/google.xml?lang=ro&token=wrong')).status()).toBe(404);
  const token = (await storedToken())!;
  expect(token.length).toBeGreaterThanOrEqual(32);

  expect((await request.get('/api/feeds/google.xml?lang=ro')).status()).toBe(404);
  expect((await request.get(`/api/feeds/unknown.xml?lang=ro&token=${token}`)).status()).toBe(404);
  expect((await request.get(`/api/feeds/google.xml?lang=xx&token=${token}`)).status()).toBe(404);

  const google = await request.get(`/api/feeds/google.xml?lang=ro&token=${token}`, {
    timeout: 60_000,
  });
  expect(google.status()).toBe(200);
  expect(google.headers()['content-type']).toContain('application/xml');
  expect(google.headers()['x-robots-tag']).toContain('noindex');
  const xml = await google.text();
  expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
  expect(xml).toMatch(/<g:price>\d+\.\d{2} RON<\/g:price>/);
  expect(xml).toMatch(/<g:image_link>https?:\/\//);
  expect(xml).not.toContain(token);

  const meta = await request.get(`/api/feeds/meta.csv?lang=ro&token=${token}`);
  expect(meta.status()).toBe(200);
  expect(meta.headers()['content-type']).toContain('text/csv');
  expect((await meta.text()).split(/\r?\n/)[0]).toMatch(/^id,title,description,/);

  const compari = await request.get(`/api/feeds/compari.xml?lang=ro&token=${token}`);
  expect(compari.status()).toBe(200);
  expect(await compari.text()).toContain('<products>');

  // another language lists no more products than Romanian
  const count = (s: string) => (s.match(/<item>/g) ?? []).length;
  const hu = await request.get(`/api/feeds/google.xml?lang=hu&token=${token}`);
  expect(hu.status()).toBe(200);
  expect(count(await hu.text())).toBeLessThanOrEqual(count(xml));
});

test('the owner sees the addresses, switches a feed off and regenerates the key', async ({
  page,
  request,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/admin/feeds');
    await expect(page.getByRole('heading', { name: 'Termékfeedek', level: 1 })).toBeVisible();
    const token = (await storedToken())!;
    const input = page.getByTestId('feed-url-google-ro');
    await expect(input).toHaveValue(
      new RegExp(`/api/feeds/google\\.xml\\?lang=ro&token=${token}$`),
    );
    await expect(page.getByTestId('feed-url-meta-hu')).toHaveValue(/meta\.csv\?lang=hu/);
    await expect(page.getByTestId('feeds-published-ro')).toContainText('termék a feedben');

    // switch compari.ro off: the address stops answering
    await page.getByTestId('feed-toggle-compari').click();
    await expect(page.getByTestId('feed-compari')).toContainText('Kikapcsolva');
    await expect
      .poll(
        async () => (await request.get(`/api/feeds/compari.xml?lang=ro&token=${token}`)).status(),
        {
          timeout: 15_000,
        },
      )
      .toBe(404);
    await page.getByTestId('feed-toggle-compari').click();
    await expect(page.getByTestId('feed-compari')).toContainText('Bekapcsolva');
    await expect
      .poll(
        async () => (await request.get(`/api/feeds/compari.xml?lang=ro&token=${token}`)).status(),
        {
          timeout: 15_000,
        },
      )
      .toBe(200);

    // a fetch shows up as the last-fetched time
    await page.reload();
    await expect(page.getByTestId('feed-compari')).toContainText('Utoljára lekérve');

    // regenerate: the old address dies, the new one works
    let asked = false;
    page.on('dialog', (d) => {
      asked = true;
      void d.accept();
    });
    await expect(async () => {
      if (!asked) await page.getByTestId('feeds-regenerate').click({ timeout: 2000 });
      await expect.poll(() => asked, { timeout: 1500 }).toBe(true);
    }).toPass();
    await expect.poll(storedToken, { timeout: 15_000 }).not.toBe(token);
    const next = (await storedToken())!;
    expect((await request.get(`/api/feeds/meta.csv?lang=ro&token=${token}`)).status()).toBe(404);
    expect((await request.get(`/api/feeds/meta.csv?lang=ro&token=${next}`)).status()).toBe(200);

    const actions = await auditActions(owner.id);
    expect(actions).toEqual(expect.arrayContaining(['feeds.toggle', 'feeds.token.regenerate']));
    const audit = await db.query(
      `SELECT before::text AS b, after::text AS a FROM "AuditLog" WHERE "adminUserId" = $1`,
      [owner.id],
    );
    expect(JSON.stringify(audit.rows)).not.toContain(next);
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('the admin page needs a signed-in admin', async ({ page }) => {
  await page.goto('/admin/feeds');
  await expect(page).toHaveURL(/\/admin\/login/);
});
