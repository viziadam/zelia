import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const RUN = Date.now().toString(36);

// The admin sign-in limit is per client address; give this spec its own.
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

test.afterAll(async () => {
  await db.query(
    `DELETE FROM "ProductAttributeValue" WHERE "attributeId" IN (SELECT id FROM "Attribute" WHERE key LIKE $1)`,
    [`e2e-${RUN}-%`],
  );
  await db.query(
    `DELETE FROM "ProductCategory" WHERE "categoryId" IN (SELECT id FROM "Category" WHERE key LIKE $1)`,
    [`e2e-${RUN}-%`],
  );
  // children first
  for (let i = 0; i < 3; i++) {
    await db.query(
      `DELETE FROM "Category" WHERE key LIKE $1 AND id NOT IN (SELECT "parentId" FROM "Category" WHERE "parentId" IS NOT NULL)`,
      [`e2e-${RUN}-%`],
    );
  }
  await db.query(`DELETE FROM "Attribute" WHERE key LIKE $1`, [`e2e-${RUN}-%`]);
});

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const parentOf = async (key: string) =>
  (
    await db.query<{ parent: string | null }>(
      `SELECT p.key AS parent FROM "Category" c LEFT JOIN "Category" p ON p.id = c."parentId" WHERE c.key = $1`,
      [key],
    )
  ).rows[0]?.parent;

test('operator manages attributes and categories; the category attribute set drives the shop filter', async ({
  page,
}) => {
  const a = await createAdmin('OPERATOR', { enrolled: true });
  try {
    await login(page, a.email, a.secret);

    // ── attribute with two options
    await page.goto('/admin/attributes');
    await expect(page.getByRole('heading', { name: 'Tulajdonságok', level: 1 })).toBeVisible();
    await expect(page.getByTestId('attr-color')).toBeVisible(); // seeded
    await page.getByRole('link', { name: 'Új tulajdonság' }).click();
    await page.getByLabel('Kulcs (gépi azonosító)').fill(`e2e-${RUN}-model`);
    await page.getByLabel('Román (alap, kötelező)').fill(`Model e2e ${RUN}`);
    await page.getByRole('button', { name: 'Érték hozzáadása' }).click();
    await page.getByRole('button', { name: 'Érték hozzáadása' }).click();
    const rows = page.getByTestId('option-row');
    await rows.nth(0).getByLabel('Kulcs', { exact: true }).fill('plain');
    await rows.nth(0).getByLabel('Név (RO)').fill('Uni e2e');
    await rows.nth(1).getByLabel('Kulcs', { exact: true }).fill('striped');
    await rows.nth(1).getByLabel('Név (RO)').fill('Vărgat e2e');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page).toHaveURL(/\/admin\/attributes\/[^/]+\?created=1$/);
    await expect(page.getByText('A tulajdonság létrejött.')).toBeVisible();
    await expect(page.getByTestId('option-row')).toHaveCount(2);

    // a bad colour is reported on the option
    await page.getByLabel('Típus', { exact: true }).selectOption('COLOR');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('Kötelező mező.').first()).toBeVisible();
    await page.getByLabel('Típus', { exact: true }).selectOption('SELECT');

    // ── categories: create two top-level ones
    await page.goto('/admin/categories');
    await expect(page.getByTestId('cat-bags')).toBeVisible(); // seeded
    for (const tag of ['one', 'two']) {
      await page.goto('/admin/categories/new');
      await page.getByLabel('Kulcs (gépi azonosító)').fill(`e2e-${RUN}-${tag}`);
      await page.getByLabel('Név').first().fill(`Categorie e2e ${RUN} ${tag}`);
      if (tag === 'one') {
        await page.getByLabel(`Model e2e ${RUN}`).check();
      }
      await page.getByRole('button', { name: 'Mentés' }).click();
      await expect(page).toHaveURL(/\/admin\/categories\/[^/]+\?created=1$/);
      await expect(page.getByText('A kategória létrejött.')).toBeVisible();
    }

    // reorder with the arrows: "two" moves before "one"
    await page.goto('/admin/categories');
    const order = async () =>
      (
        await db.query<{ key: string }>(
          `SELECT key FROM "Category" WHERE key LIKE $1 ORDER BY position`,
          [`e2e-${RUN}-%`],
        )
      ).rows.map((r) => r.key);
    expect(await order()).toEqual([`e2e-${RUN}-one`, `e2e-${RUN}-two`]);
    const up = page.getByRole('button', { name: `Feljebb: Categorie e2e ${RUN} two` });
    // click exactly once: a retried click would move "two" past the seeded roots too
    await expect(up).toBeEnabled();
    await up.click();
    await expect(async () =>
      expect(await order()).toEqual([`e2e-${RUN}-two`, `e2e-${RUN}-one`]),
    ).toPass();

    // wait until the tree itself shows the new order (the move is saved before the page refreshes)
    await expect(page.locator(`[data-testid^="cat-e2e-${RUN}-"]`).first()).toHaveAttribute(
      'data-testid',
      `cat-e2e-${RUN}-two`,
    );

    // indent: "one" (now second) goes under "two"
    await page
      .getByRole('button', { name: `Beljebb (az előző testvér alá): Categorie e2e ${RUN} one` })
      .click();
    await expect(async () =>
      expect(await parentOf(`e2e-${RUN}-one`)).toBe(`e2e-${RUN}-two`),
    ).toPass();
    // outdent brings it back to the top level
    await page.getByRole('button', { name: `Kijjebb: Categorie e2e ${RUN} one` }).click();
    await expect(async () => expect(await parentOf(`e2e-${RUN}-one`)).toBeNull()).toPass();

    // drag and drop onto the middle of a row makes it a child
    await page.reload();
    await page.getByTestId(`cat-e2e-${RUN}-one`).dragTo(page.getByTestId(`cat-e2e-${RUN}-two`));
    await expect(async () =>
      expect(await parentOf(`e2e-${RUN}-one`)).toBe(`e2e-${RUN}-two`),
    ).toPass();

    // ── the filter shows up in the shop for products of the category
    await page.getByRole('button', { name: `Kijjebb: Categorie e2e ${RUN} one` }).click();
    await expect(async () => expect(await parentOf(`e2e-${RUN}-one`)).toBeNull()).toPass();
    await db.query(
      `INSERT INTO "ProductCategory" ("productId", "categoryId", "isPrimary")
       SELECT p.id, c.id, false FROM "Product" p, "Category" c WHERE p.sku = 'MILA-NEG' AND c.key = $1`,
      [`e2e-${RUN}-one`],
    );
    await db.query(
      `INSERT INTO "ProductAttributeValue" (id, "productId", "attributeId", "optionId")
       SELECT 'e2e' || substr(md5(random()::text), 1, 10), p.id, o."attributeId", o.id
       FROM "Product" p, "AttributeOption" o JOIN "Attribute" a ON a.id = o."attributeId"
       WHERE p.sku = 'MILA-NEG' AND a.key = $1 AND o.key = 'striped'`,
      [`e2e-${RUN}-model`],
    );
    const slug = `categorie-e2e-${RUN}-one`;
    await page.goto(`/${slug}`);
    await expect(
      page.getByRole('heading', { level: 1, name: `Categorie e2e ${RUN} one` }),
    ).toBeVisible();
    await expect(page.getByText(`Model e2e ${RUN}`).first()).toBeVisible();
    await expect(page.getByText('Vărgat e2e').first()).toBeVisible();

    // a used attribute cannot be deleted; an empty category can
    await page.goto('/admin/attributes');
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: `Törlés: Model e2e ${RUN}` }).click();
    await expect(
      page.getByText('termékek használják, ezért nem törölhető', { exact: false }),
    ).toBeVisible();

    await page.goto('/admin/categories');
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: `Törlés: Categorie e2e ${RUN} two` }).click();
    await expect(page.getByText('A kategória törölve.')).toBeVisible();
    expect(
      (await db.query(`SELECT 1 FROM "Category" WHERE key = $1`, [`e2e-${RUN}-two`])).rowCount,
    ).toBe(0);
  } finally {
    await deleteAdmin(a.id);
  }
});

test('category and attribute admin pages refuse anonymous visitors', async ({ page, request }) => {
  await page.goto('/admin/categories');
  await expect(page).toHaveURL(/\/admin\/login$/);
  const res = await request.post('/api/admin/categories/x/image', {
    multipart: { file: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('x') } },
  });
  expect(res.status()).toBe(401);
});
