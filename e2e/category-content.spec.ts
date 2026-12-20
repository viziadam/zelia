import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(150_000);
// Edits category content rows that other specs read: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** The collapsible SEO text block (the page has other <details>, e.g. filters). */
const seoText = (page: Page, title: string) =>
  page.locator('details', { has: page.locator('summary', { hasText: title }) });

type Snapshot = { id: string; related: string[]; rows: Record<string, unknown>[] };

async function snapshot(key: string): Promise<Snapshot> {
  const c = (
    await db.query<{ id: string; related: string[] }>(
      `SELECT id, "relatedCategoryIds" AS related FROM "Category" WHERE key = $1`,
      [key],
    )
  ).rows[0]!;
  const rows = (
    await db.query(
      `SELECT locale, "categoryBottomText", "popularSearches" FROM "CategoryTranslation" WHERE "categoryId" = $1`,
      [c.id],
    )
  ).rows;
  return { id: c.id, related: c.related, rows };
}

async function restore(s: Snapshot) {
  await db.query(`UPDATE "Category" SET "relatedCategoryIds" = $2 WHERE id = $1`, [
    s.id,
    s.related,
  ]);
  for (const r of s.rows) {
    await db.query(
      `UPDATE "CategoryTranslation" SET "categoryBottomText" = $3, "popularSearches" = $4 WHERE "categoryId" = $1 AND locale = $2::"Locale"`,
      [s.id, r.locale, r.categoryBottomText, r.popularSearches],
    );
  }
}

test('an operator writes category content; it shows in all three languages, and empty blocks never render', async ({
  page,
}) => {
  const before = await snapshot('shoulder-bags');
  const admin = await createAdmin('OPERATOR', { enrolled: true });
  try {
    // Nothing configured yet: no empty blocks on the category page.
    await page.goto('/genti/genti-de-umar');
    await expect(page.getByRole('heading', { level: 1, name: 'Genți de umăr' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Categorii înrudite' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Căutări populare' })).toHaveCount(0);
    await expect(seoText(page, 'Despre')).toHaveCount(0);

    // Romanian content through the admin editor.
    await login(page, admin.email, admin.secret);
    await page.goto(`/admin/categories/${before.id}`);
    await page
      .getByLabel('Alsó SEO-szöveg (a lista alatt, lenyitható)')
      .first()
      .fill('Primul paragraf e2e.\n\nAl doilea paragraf e2e.');
    await page.getByLabel('Népszerű keresések').first().fill('geantă e2e\n\ngeantă e2e\nplic e2e');
    await page.getByRole('checkbox', { name: 'Călătorie', exact: true }).check();
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('A kategória mentve.')).toBeVisible();

    const saved = await snapshot('shoulder-bags');
    expect(saved.related).toHaveLength(1);
    const ro = saved.rows.find((r) => r.locale === 'ro')!;
    expect(ro.popularSearches).toEqual(['geantă e2e', 'plic e2e']);

    // Hungarian and English content straight in the database (the editor shows the same fields).
    await db.query(
      `UPDATE "CategoryTranslation" SET "categoryBottomText" = 'Első bekezdés e2e.', "popularSearches" = ARRAY['válltáska e2e'] WHERE "categoryId" = $1 AND locale = 'hu'`,
      [before.id],
    );
    await db.query(
      `UPDATE "CategoryTranslation" SET "categoryBottomText" = 'First paragraph e2e.', "popularSearches" = ARRAY['shoulder bag e2e'] WHERE "categoryId" = $1 AND locale = 'en'`,
      [before.id],
    );

    const cases = [
      {
        url: '/genti/genti-de-umar',
        about: 'Despre Genți de umăr',
        text: 'Al doilea paragraf e2e.',
        related: 'Categorii înrudite',
        relatedName: 'Călătorie',
        popular: 'Căutări populare',
        term: 'geantă e2e',
        search: /\/cautare\?q=/,
      },
      {
        url: '/hu/taskak/valltaskak',
        about: 'Tudnivalók: Női válltáska',
        text: 'Első bekezdés e2e.',
        related: 'Kapcsolódó kategóriák',
        relatedName: 'Utazás',
        popular: 'Népszerű keresések',
        term: 'válltáska e2e',
        search: /\/hu\/kereses\?q=/,
      },
      {
        url: '/en/bags/shoulder-bags',
        about: 'About Shoulder bags',
        text: 'First paragraph e2e.',
        related: 'Related categories',
        relatedName: 'Travel',
        popular: 'Popular searches',
        term: 'shoulder bag e2e',
        search: /\/en\/search\?q=/,
      },
    ];
    for (const c of cases) {
      await page.goto(c.url);
      // The text is in the HTML even while collapsed; opening it shows it.
      await expect(seoText(page, c.about)).toHaveCount(1);
      await page.locator('details summary', { hasText: c.about }).click();
      await expect(page.getByText(c.text)).toBeVisible();
      const related = page.getByRole('region', { name: c.related });
      await expect(related.getByRole('link', { name: c.relatedName })).toBeVisible();
      const popular = page.getByRole('region', { name: c.popular });
      await expect(popular.getByRole('link', { name: c.term })).toHaveAttribute('href', c.search);
    }
    // The duplicate term was dropped.
    await page.goto('/genti/genti-de-umar');
    await expect(
      page.getByRole('region', { name: 'Căutări populare' }).getByRole('link'),
    ).toHaveCount(2);

    // A product in this category offers links to related, sub- and sibling categories.
    const product = (
      await db.query<{ slug: string }>(
        `SELECT t.slug FROM "ProductTranslation" t
           JOIN "ProductCategory" pc ON pc."productId" = t."productId"
          WHERE pc."categoryId" = $1 AND t.locale = 'ro' AND pc."isPrimary" = true LIMIT 1`,
        [before.id],
      )
    ).rows[0];
    expect(product, 'a product with this primary category').toBeTruthy();
    {
      await page.goto(`/p/${product!.slug}`);
      const more = page.getByRole('region', { name: 'Mai multe în această categorie' });
      await expect(more.getByRole('link', { name: 'Călătorie' })).toBeVisible();
    }
  } finally {
    await restore(before);
    await deleteAdmin(admin.id);
  }
});
