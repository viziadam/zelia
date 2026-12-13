import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(150_000);

const TAG = `E2E${Date.now().toString(36)}`;

async function login(page: Page, owner: { email: string; secret: string }) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(owner.email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('the owner adds and edits a homepage block, reorders it and sees it per language', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const known = (await db.query(`SELECT id FROM "HomepageBlock"`)).rows.map((r) => r.id as string);
  try {
    await login(page, owner);
    await page.goto('/admin/homepage');
    const rows = page.getByTestId('block-row');
    await expect(rows.first()).toBeVisible();
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(5);

    // a new "new arrivals" block starts disabled and opens its editor
    await page.getByLabel('Új blokk típusa').selectOption('new_products');
    await clickUntil(
      page.getByRole('button', { name: 'Blokk hozzáadása' }),
      page.getByRole('heading', { name: 'Újdonságok' }),
      3000,
    );
    await expect(page).toHaveURL(/\/admin\/homepage\/[a-z0-9]+$/);

    await page.getByLabel('Cím (RO)', { exact: true }).fill(`${TAG} selecție`);
    await page.getByLabel('Cím (HU)', { exact: true }).fill(`${TAG} válogatás`);
    await page.getByLabel('Termékek száma').fill('2');
    await page.getByLabel('Bekapcsolva').check();
    // an invalid count is refused with a message next to the field
    await page.getByLabel('Termékek száma').fill('40');
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByText('Az érték a megengedett tartományon kívül van.'),
    );
    await page.getByLabel('Termékek száma').fill('2');
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByRole('status').filter({ hasText: 'mentve' }),
      3000,
    );

    // visible in Romanian, in Hungarian with its own title, and in English falling back to Romanian
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 2, name: `${TAG} selecție` })).toBeVisible();
    await page.goto('/hu');
    await expect(page.getByRole('heading', { level: 2, name: `${TAG} válogatás` })).toBeVisible();
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 2, name: `${TAG} selecție` })).toBeVisible();

    // moving the block up changes the stored order
    await page.goto('/admin/homepage');
    const mine = page.getByTestId('block-row').last();
    await expect(mine).toContainText(`Újdonságok`);
    const posBefore = await db.query(
      `SELECT b.id FROM "HomepageBlock" b ORDER BY b.position DESC LIMIT 2`,
    );
    await mine.getByRole('button', { name: /^Feljebb/ }).click({ timeout: 5000 });
    await expect(async () => {
      const r = await db.query(
        `SELECT b.id FROM "HomepageBlock" b ORDER BY b.position DESC LIMIT 2`,
      );
      expect(r.rows[1].id).toBe(posBefore.rows[0].id);
    }).toPass({ timeout: 15_000 });
  } finally {
    // also removes a block left empty when the test failed before saving it
    await db.query(`DELETE FROM "HomepageBlock" WHERE NOT (id = ANY($1::text[]))`, [known]);
    await deleteAdmin(owner.id);
  }
});

test('the owner manages announcement-bar lines; they show in the shop and respect the language', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner);
    await page.goto('/admin/homepage/topbar');
    const form = page.getByRole('form', { name: 'Új üzenet' });
    // Romanian is required
    await clickUntil(
      form.getByRole('button', { name: 'Üzenet hozzáadása' }),
      form.getByText('Kötelező.'),
    );
    await form.getByLabel('Szöveg (RO)').fill(`${TAG} anunț`);
    await form.getByLabel('Szöveg (HU)').fill(`${TAG} hirdetés`);
    await clickUntil(
      form.getByRole('button', { name: 'Üzenet hozzáadása' }),
      page.getByTestId('topbar-row').first(),
      3000,
    );
    await expect(page.getByTestId('topbar-row')).toHaveCount(1);

    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Anunțuri' })).toContainText(`${TAG} anunț`);
    await page.goto('/hu');
    await expect(page.getByRole('region', { name: 'Közlemények' })).toContainText(
      `${TAG} hirdetés`,
    );

    // switching the line off brings the built-in lines back
    await page.goto('/admin/homepage/topbar');
    const row = page.getByTestId('topbar-row').first();
    await row.getByLabel('Bekapcsolva').uncheck();
    await clickUntil(
      row.getByRole('button', { name: 'Mentés' }),
      row.getByRole('status').filter({ hasText: 'mentve' }),
      3000,
    );
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Anunțuri' })).not.toContainText(TAG);
  } finally {
    await db.query(
      `DELETE FROM "TopbarMessage" WHERE id IN (
         SELECT "messageId" FROM "TopbarMessageTranslation" WHERE text LIKE $1)`,
      [`${TAG}%`],
    );
    await deleteAdmin(owner.id);
  }
});

test('banners: a scheduled banner is listed with its status; a non-image upload is refused', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const heroId = (await db.query(`SELECT id FROM "HomepageBlock" WHERE type = 'hero' LIMIT 1`))
    .rows[0].id as string;
  try {
    await login(page, owner);
    await page.goto(`/admin/homepage/${heroId}`);
    const before = await page.getByTestId('banner-row').count();
    await page.getByRole('link', { name: 'Banner hozzáadása' }).click();
    await expect(page).toHaveURL(/banners\/new/);

    const form = page.getByRole('form', { name: 'Banner' });
    await form.getByLabel('Cím (RO)', { exact: true }).fill(`${TAG} banner`);
    await form.getByLabel('Kezdet').fill('2099-01-01T10:00');
    await form.getByLabel('Kép feltöltése').setInputFiles({
      name: 'not-an-image.txt',
      mimeType: 'image/png',
      buffer: Buffer.from('hello'),
    });
    await clickUntil(
      form.getByRole('button', { name: 'Mentés' }),
      form.getByText('Ez a fájl nem JPG, PNG vagy WebP kép.'),
      3000,
    );
    await form.getByLabel('Kép feltöltése').setInputFiles([]);
    // without the image the save goes through (not repeatable once it did, hence the DB check)
    await form.getByRole('button', { name: 'Mentés' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/homepage/${heroId}\\?saved=1`), {
      timeout: 15_000,
    });
    const rows = page.getByTestId('banner-row');
    await expect(rows).toHaveCount(before + 1);
    await expect(rows.last()).toContainText(`${TAG} banner`);
    await expect(rows.last()).toContainText('Időzítve');
    // scheduled in the future: the shop's hero does not show it
    await page.goto('/');
    await expect(page.getByText(`${TAG} banner`)).toHaveCount(0);

    await page.goto(`/admin/homepage/${heroId}`);
    page.once('dialog', (d) => void d.accept());
    await page
      .getByTestId('banner-row')
      .last()
      .getByRole('button', { name: /^Törlés/ })
      .click({ timeout: 5000 });
    await expect(page.getByTestId('banner-row')).toHaveCount(before, { timeout: 15_000 });
  } finally {
    await db.query(
      `DELETE FROM "Banner" WHERE id IN (
         SELECT "bannerId" FROM "BannerTranslation" WHERE title LIKE $1)`,
      [`${TAG}%`],
    );
    await deleteAdmin(owner.id);
  }
});
