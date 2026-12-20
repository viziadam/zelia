import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(150_000);
// The templates live in one global Setting row: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

const OG_LOCALE = { ro: 'ro_RO', hu: 'hu_HU', en: 'en_GB' } as const;
const PREFIX = { ro: '', hu: '/hu', en: '/en' } as const;

async function meta(page: Page, path: string) {
  await page.goto(path);
  const content = async (sel: string) =>
    (await page.locator(sel).count()) > 0
      ? await page.locator(sel).first().getAttribute('content')
      : null;
  return {
    title: await page.title(),
    description: await content('meta[name="description"]'),
    ogTitle: await content('meta[property="og:title"]'),
    ogLocale: await content('meta[property="og:locale"]'),
    ogAlternates: await page
      .locator('meta[property="og:locale:alternate"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('content'))),
    twitterCard: await content('meta[name="twitter:card"]'),
  };
}

test('every language has a unique, non-empty title and description on the main page types', async ({
  page,
}) => {
  const product = (
    await db.query<{ ro: string; hu: string; en: string }>(
      `SELECT ro.slug AS ro, hu.slug AS hu, en.slug AS en
       FROM "Product" p
       JOIN "ProductTranslation" ro ON ro."productId" = p.id AND ro.locale = 'ro'
       JOIN "ProductTranslation" hu ON hu."productId" = p.id AND hu.locale = 'hu'
       JOIN "ProductTranslation" en ON en."productId" = p.id AND en.locale = 'en'
       WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
    )
  ).rows[0]!;
  const category = (
    await db.query<{ ro: string; hu: string; en: string }>(
      `SELECT ro.slug AS ro, hu.slug AS hu, en.slug AS en
       FROM "Category" c
       JOIN "CategoryTranslation" ro ON ro."categoryId" = c.id AND ro.locale = 'ro'
       JOIN "CategoryTranslation" hu ON hu."categoryId" = c.id AND hu.locale = 'hu'
       JOIN "CategoryTranslation" en ON en."categoryId" = c.id AND en.locale = 'en'
       WHERE c."parentId" IS NULL ORDER BY c.position LIMIT 1`,
    )
  ).rows[0]!;

  for (const l of ['ro', 'hu', 'en'] as const) {
    const pages = {
      home: `${PREFIX[l]}/`,
      category: `${PREFIX[l]}/${category[l]}`,
      product: `${PREFIX[l]}/p/${product[l]}`,
    };
    const seen = new Set<string>();
    for (const [type, path] of Object.entries(pages)) {
      const m = await meta(page, path);
      expect(m.title.trim().length, `${l} ${type} title`).toBeGreaterThan(5);
      expect((m.description ?? '').trim().length, `${l} ${type} description`).toBeGreaterThan(20);
      expect(m.ogTitle, `${l} ${type} og:title`).toBe(m.title);
      expect(m.ogLocale, `${l} ${type} og:locale`).toBe(OG_LOCALE[l]);
      expect(m.twitterCard).toBe('summary_large_image');
      // the store name is in the title exactly once
      expect(m.title.split('|').length, `${l} ${type} title: ${m.title}`).toBeLessThanOrEqual(2);
      expect(seen.has(m.title), `${l}: duplicate title ${m.title}`).toBe(false);
      seen.add(m.title);
      if (type === 'home') {
        expect([...m.ogAlternates].sort()).toEqual(
          (['ro', 'hu', 'en'] as const)
            .filter((x) => x !== l)
            .map((x) => OG_LOCALE[x])
            .sort(),
        );
      }
    }
  }
});

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('the owner edits a template with a live preview and the shop uses it; an own SEO title still wins', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const before = await db.query(`SELECT * FROM "Setting" WHERE key = 'seo.templates'`);
  const product = (
    await db.query<{ id: string; ro: string; name: string; t: string | null; d: string | null }>(
      `SELECT p.id, ro.slug AS ro, ro.name, ro."seoTitle" AS t, ro."seoDescription" AS d FROM "Product" p
       JOIN "ProductTranslation" ro ON ro."productId" = p.id AND ro.locale = 'ro'
       WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
    )
  ).rows[0]!;
  // the seed gives products their own SEO fields, which (rightly) win over a template: clear them here
  await db.query(
    `UPDATE "ProductTranslation" SET "seoTitle" = NULL, "seoDescription" = NULL WHERE "productId" = $1 AND locale = 'ro'`,
    [product.id],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/settings/seo');
    const form = page.getByRole('form', { name: 'SEO-sablonok' });
    await expect(form).toBeVisible();
    const row = form.getByTestId('ro.product');
    const title = row.getByLabel('Cím sablonja');
    await expect(async () => {
      await title.fill('{name} – cumpără acum | {store}');
      await expect(row.getByTestId('seo-snippet-title')).toContainText('cumpără acum', {
        timeout: 1500,
      });
    }).toPass();
    // an unknown variable is refused with a field error
    await row.getByLabel('Leírás sablonja').fill('{name} {colour}');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('Ismeretlen változó')).toBeVisible({ timeout: 2500 });
    }).toPass();
    await row.getByLabel('Leírás sablonja').fill('{name} – livrare rapidă. {excerpt}');
    await expect(async () => {
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByText('A beállítások mentve.')).toBeVisible({ timeout: 2500 });
    }).toPass();

    const stored = await db.query<{ value: unknown }>(
      `SELECT value FROM "Setting" WHERE key = 'seo.templates'`,
    );
    expect(stored.rows[0]?.value).toEqual({
      ro: {
        product: {
          title: '{name} – cumpără acum | {store}',
          description: '{name} – livrare rapidă. {excerpt}',
        },
      },
    });

    await expect(async () => {
      await page.goto(`/p/${product.ro}`);
      await expect(page).toHaveTitle(
        new RegExp(`^${product.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} – cumpără acum \\| `),
      );
    }).toPass();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /livrare rapidă\./,
    );
    // the other page types keep their defaults
    await page.goto('/');
    await expect(page).not.toHaveTitle(/cumpără acum/);
    // the page's own SEO title wins over the template (and still gets the store name appended)
    await db.query(
      `UPDATE "ProductTranslation" SET "seoTitle" = 'Titlu propriu 123' WHERE "productId" = $1 AND locale = 'ro'`,
      [product.id],
    );
    await page.goto(`/p/${product.ro}`);
    await expect(page).toHaveTitle(/^Titlu propriu 123 \| /);
    await expect(page).not.toHaveTitle(/cumpără acum/);
  } finally {
    await db.query(
      `UPDATE "ProductTranslation" SET "seoTitle" = $2, "seoDescription" = $3 WHERE "productId" = $1 AND locale = 'ro'`,
      [product.id, product.t, product.d],
    );
    await db.query(`DELETE FROM "Setting" WHERE key = 'seo.templates'`);
    for (const r of before.rows) {
      await db.query(
        `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ($1, $2, $3, now())
         ON CONFLICT (key) DO NOTHING`,
        [r.key, JSON.stringify(r.value), r.encrypted],
      );
    }
    await deleteAdmin(owner.id);
  }
});

test('the product editor shows a Google preview that follows the SEO fields', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    const id = (
      await db.query<{ id: string }>(
        `SELECT id FROM "Product" WHERE status = 'ACTIVE' ORDER BY sku LIMIT 1`,
      )
    ).rows[0]!.id;
    await page.goto(`/admin/products/${id}`);
    await page.getByRole('tab', { name: 'SEO' }).click();
    const panel = page.getByRole('tabpanel', { name: 'SEO' });
    const snippet = panel.getByTestId('seo-snippet').first();
    await expect(snippet).toBeVisible();
    const input = panel.getByLabel('SEO-cím').first();
    await expect(async () => {
      await input.fill('Egyedi próbacím');
      await expect(snippet.getByTestId('seo-snippet-title')).toContainText('Egyedi próbacím', {
        timeout: 1500,
      });
    }).toPass();
    // a custom title gets the shop name appended, exactly as the storefront does
    await expect(snippet.getByTestId('seo-snippet-title')).toContainText('|');
  } finally {
    await deleteAdmin(owner.id);
  }
});
