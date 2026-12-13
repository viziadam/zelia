import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const RUN = Date.now().toString(36);
const SKU = `E2E-${RUN}`.toUpperCase();
// 1×1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

// The admin sign-in limit is per client address; give this spec its own.
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(90_000);

test.afterAll(async () => {
  await db.query(`DELETE FROM "Product" WHERE sku LIKE $1`, [`E2E-${RUN.toUpperCase()}%`]);
});

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const lang = (page: Page, name: RegExp) => page.getByRole('group', { name });

test('operator creates a product, uploads an image and sees it in the shop in three languages', async ({
  page,
}) => {
  const a = await createAdmin('OPERATOR', { enrolled: true });
  try {
    await login(page, a.email, a.secret);
    await page.goto('/admin/products');
    await expect(page.getByRole('heading', { name: 'Termékek', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Új termék' }).click();
    await expect(page).toHaveURL(/\/admin\/products\/new$/);

    // validation: nothing filled in
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Néhány mező hibás' })).toBeVisible();
    await expect(page.getByText('Kötelező mező.').first()).toBeVisible();

    await page.getByRole('tab', { name: 'Alapadatok' }).click();
    await page.getByLabel('Cikkszám (SKU)').fill(SKU);
    await page.getByLabel('Márka', { exact: true }).fill('E2E Brand');
    await page.getByLabel('Állapot').selectOption('ACTIVE');
    await lang(page, /Román/).getByLabel('Név').fill(`Rucsac e2e ${RUN}`);
    await lang(page, /Magyar/)
      .getByLabel('Név')
      .fill(`Hátizsák e2e ${RUN}`);
    await lang(page, /Angol/).getByLabel('Név').fill(`Backpack e2e ${RUN}`);

    await page.getByRole('tab', { name: 'Leírás' }).click();
    await lang(page, /Román/).getByLabel('Rövid leírás').fill('Un rucsac pentru oraș.');

    await page.getByRole('tab', { name: 'Ár és árrés' }).click();
    await page.getByLabel('Eladási ár (lej, áfával)').fill('149,99');

    // margin calculator driven by the supplier price
    await page.getByRole('tab', { name: 'Beszállító' }).click();
    await page.getByLabel('Beszállítói bruttó ár (Ft)').fill('5000');
    await page.getByLabel('Beszállítói nettó ár (Ft)').fill('4000');
    await page.getByRole('tab', { name: 'Ár és árrés' }).click();
    await expect(page.getByTestId('margin-cost')).toContainText(/\d/);
    await expect(page.getByTestId('margin-suggested')).toContainText('Ajánlott ár');
    await page.getByRole('button', { name: 'Ajánlott ár használata' }).click();
    await expect(page.getByLabel('Eladási ár (lej, áfával)')).not.toHaveValue('149,99');
    await page.getByLabel('Eladási ár (lej, áfával)').fill('149,99');

    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page).toHaveURL(/\/admin\/products\/[^/]+\?created=1$/);
    await expect(page.getByText('A termék létrejött.')).toBeVisible();
    const id = /products\/([^/?]+)/.exec(page.url())![1]!;

    // duplicate SKU is reported on the basics tab
    await page.goto('/admin/products/new');
    await page.getByLabel('Cikkszám (SKU)').fill(SKU);
    await page.getByLabel('Márka', { exact: true }).fill('Other');
    await lang(page, /Román/).getByLabel('Név').fill(`Altceva ${RUN}`);
    await page.getByRole('tab', { name: 'Ár és árrés' }).click();
    await page.getByLabel('Eladási ár (lej, áfával)').fill('10');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('Ez a cikkszám már foglalt.')).toBeVisible();

    // images
    await page.goto(`/admin/products/${id}`);
    await page.getByRole('tab', { name: 'Képek' }).click();
    await page
      .getByLabel('Képfájl')
      .setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: PNG });
    await page.getByLabel('Alternatív szöveg (román)').last().fill('Rucsac negru');
    await page.getByRole('button', { name: 'Feltöltés' }).click();
    await expect(page.getByText('A kép feltöltve.')).toBeVisible();
    await expect(page.getByText('Fő kép')).toBeVisible();
    await page.getByLabel('Képfájl').setInputFiles({
      name: 'evil.png',
      mimeType: 'image/png',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    });
    await page.getByRole('button', { name: 'Feltöltés' }).click();
    await expect(page.getByText('Ez a fájl nem JPG, PNG vagy WebP kép.')).toBeVisible();

    // the list finds it by SKU
    await page.goto(`/admin/products?q=${SKU}`);
    await expect(page.getByRole('link', { name: `Rucsac e2e ${RUN}` })).toBeVisible();

    // the shop shows it in all three languages
    const slug = `rucsac-e2e-${RUN}`;
    await page.goto(`/p/${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Rucsac e2e ${RUN}`);
    await page.goto(`/hu/p/hatizsak-e2e-${RUN}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Hátizsák e2e ${RUN}`);
    await page.goto(`/en/p/backpack-e2e-${RUN}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Backpack e2e ${RUN}`);

    // uploaded files are served with the right type and cannot be traversed
    const row = await db.query<{ url: string }>(
      `SELECT url FROM "ProductImage" WHERE "productId" = $1`,
      [id],
    );
    const res = await page.request.get(row.rows[0]!.url);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');
    expect((await page.request.get('/files/products/..%2F..%2Fpackage.json')).status()).toBe(404);

    // bulk action from the list: archive the product
    await page.goto(`/admin/products?q=${SKU}`);
    await page.getByRole('checkbox', { name: `Kijelölés: Rucsac e2e ${RUN}` }).check();
    await page.getByLabel('Tömeges művelet', { exact: true }).selectOption('status');
    await page.getByLabel('Új állapot').selectOption('ARCHIVED');
    await page.getByRole('button', { name: 'Végrehajtás' }).click();
    await expect(page.getByRole('status').filter({ hasText: '1 termék módosítva' })).toBeVisible();
    await page.goto(`/admin/products?q=${SKU}&status=ARCHIVED`);
    await expect(page.getByRole('link', { name: `Rucsac e2e ${RUN}` })).toBeVisible();
  } finally {
    await deleteAdmin(a.id);
  }
});

test('products need a signed-in admin: the image upload endpoint refuses anonymous requests', async ({
  request,
}) => {
  const res = await request.post('/api/admin/products/anything/images', {
    multipart: { file: { name: 'x.png', mimeType: 'image/png', buffer: PNG } },
  });
  expect(res.status()).toBe(401);
});
