import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const RUN = Date.now().toString(36).toUpperCase();

// The admin sign-in limit is per client address; give this spec its own.
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(90_000);

test.afterAll(async () => {
  await db.query(`DELETE FROM "Product" WHERE sku LIKE $1`, [`E2EI-${RUN}%`]);
});

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('import: upload, map columns, dry run, import, bad rows are listed, export round trip', async ({
  page,
}) => {
  const a = await createAdmin('OPERATOR', { enrolled: true });
  try {
    await login(page, a.email, a.secret);
    await page.goto('/admin/products');
    await page.getByRole('link', { name: 'Import', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/products\/import$/);

    const csv = [
      'Cikkszám;Márka;Ár;Név (ro);Név (hu);Megjegyzés',
      `E2EI-${RUN}-1;Zellia;129,99;Geantă import ${RUN};Import táska ${RUN};x`,
      `E2EI-${RUN}-2;Zellia;nem szám;Geantă greșită;;y`,
      `E2EI-${RUN}-3;Zellia;"49,90";Portofel import ${RUN};;z`,
    ].join('\r\n');
    await page.getByLabel('CSV-fájl (legfeljebb 4 MB, 2000 sor)').setInputFiles({
      name: 'products.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    await page.getByRole('button', { name: 'Fájl beolvasása' }).click();
    await expect(page.getByRole('heading', { name: 'Oszlopok leképezése' })).toBeVisible();

    // the headers are not the technical names, so the mapping is done by hand
    const fieldFor = (header: string) => page.getByLabel(`Termékmező: ${header}`);
    await fieldFor('Cikkszám').selectOption('sku');
    await fieldFor('Márka').selectOption('brand');
    await fieldFor('Ár').selectOption('price');
    await fieldFor('Név (ro)').selectOption('name_ro');
    await fieldFor('Név (hu)').selectOption('name_hu');
    await expect(fieldFor('Megjegyzés')).toHaveValue('');

    // dry run: reports, but does not write
    await page.getByRole('button', { name: 'Próbafuttatás' }).click();
    await expect(page.getByTestId('import-summary')).toContainText(
      'Próbafuttatás kész, nem történt módosítás: 2 új, 0 frissítés, 1 hibás sor.',
    );
    await expect(page.getByRole('row', { name: new RegExp(`3 E2EI-${RUN}-2 Hiba`) })).toContainText(
      'price: érvénytelen érték',
    );
    expect(
      (await db.query(`SELECT 1 FROM "Product" WHERE sku LIKE $1`, [`E2EI-${RUN}%`])).rowCount,
    ).toBe(0);

    // real import
    await page.getByRole('button', { name: 'Import indítása' }).click();
    await expect(page.getByTestId('import-summary')).toContainText(
      'Import kész: 2 új, 0 frissített termék, 1 hibás sor.',
    );
    expect(
      (await db.query(`SELECT 1 FROM "Product" WHERE sku LIKE $1`, [`E2EI-${RUN}%`])).rowCount,
    ).toBe(2);

    // imported as drafts: visible in the admin list
    await page.goto(`/admin/products?q=E2EI-${RUN}`);
    await expect(page.getByRole('link', { name: `Geantă import ${RUN}` })).toBeVisible();

    // export (filtered) is a CSV with the import column names, and the template too
    const res = await page.request.get(`/api/admin/products/export?q=E2EI-${RUN}`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/csv');
    const body = await res.text();
    expect(body.split('\r\n')[0]).toContain('sku;manufacturer_sku;brand;status');
    expect(body).toContain(`E2EI-${RUN}-1`);
    expect(body).toContain('129,99');
    expect(body).not.toContain(`E2EI-${RUN}-2`);
    const tpl = await page.request.get('/api/admin/products/export?template=1');
    expect(await tpl.text()).toContain('EXAMPLE-1');
  } finally {
    await deleteAdmin(a.id);
  }
});

test('the export refuses anonymous requests', async ({ request }) => {
  expect((await request.get('/api/admin/products/export')).status()).toBe(401);
});
