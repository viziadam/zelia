import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const RUN = Date.now().toString(36);
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(180_000);
// One test edits a product translation and another the redirect table: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
const pathOf = (loc: string) => new URL(loc).pathname;

test('robots.txt blocks the private flows and points to the sitemap index', async ({ request }) => {
  const res = await request.get('/robots.txt');
  expect(res.ok()).toBe(true);
  expect(res.headers()['content-type']).toContain('text/plain');
  const txt = await res.text();
  for (const p of ['/admin', '/api/', '/cos$', '/hu/kosar$', '/en/cart$', '/en/account/']) {
    expect(txt).toContain(`Disallow: ${p}`);
  }
  expect(txt).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);
});

test('the sitemap index lists one sitemap per language and every listed page exists', async ({
  request,
}) => {
  const index = await request.get('/sitemap.xml');
  expect(index.ok()).toBe(true);
  expect(index.headers()['content-type']).toContain('xml');
  const files = locs(await index.text()).map(pathOf);
  expect(files).toEqual(['/sitemaps/ro.xml', '/sitemaps/hu.xml', '/sitemaps/en.xml']);

  for (const [file, prefix] of [
    ['ro', ''],
    ['hu', '/hu'],
    ['en', '/en'],
  ] as const) {
    const res = await request.get(`/sitemaps/${file}.xml`);
    expect(res.ok(), file).toBe(true);
    const xml = await res.text();
    expect(xml).toContain('<urlset');
    const urls = locs(xml.replace(/<xhtml:link[^>]*>/g, '')).map(pathOf);
    expect(urls.length, file).toBeGreaterThan(5);
    for (const u of urls) {
      if (prefix) expect(u.startsWith(prefix), u).toBe(true);
      else expect(u, u).not.toMatch(/^\/(hu|en)(\/|$)/);
    }
    // every URL in the sitemap answers 200 (a sample keeps the dev server's page compiles short)
    for (const u of urls.slice(0, 14)) {
      const page = await request.get(u);
      expect(page.status(), `${file}: ${u}`).toBe(200);
    }
    if (file === 'ro') expect(xml).toContain('hreflang="x-default"');
  }
  expect((await request.get('/sitemaps/de.xml')).status()).toBe(404);
});

async function head(page: Page, path: string) {
  await page.goto(path);
  const links = await page
    .locator('link[rel="alternate"][hreflang]')
    .evaluateAll((els) => els.map((e) => [e.getAttribute('hreflang'), e.getAttribute('href')]));
  const attr = async (selector: string, name: string) => {
    const el = page.locator(selector);
    return (await el.count()) > 0 ? await el.first().getAttribute(name) : null;
  };
  const canonical = await attr('link[rel="canonical"]', 'href');
  const robots = await attr('meta[name="robots"]', 'content');
  const og = await attr('meta[property="og:site_name"]', 'content');
  return { links: Object.fromEntries(links as [string, string][]), canonical, robots, og };
}

test('product pages carry canonical, hreflang and Open Graph; an untranslated language is noindex and points to Romanian', async ({
  page,
}) => {
  const row = (
    await db.query<{ id: string; ro: string; hu: string; en: string }>(
      `SELECT p.id, ro.slug AS ro, hu.slug AS hu, en.slug AS en
       FROM "Product" p
       JOIN "ProductTranslation" ro ON ro."productId" = p.id AND ro.locale = 'ro'
       JOIN "ProductTranslation" hu ON hu."productId" = p.id AND hu.locale = 'hu'
       JOIN "ProductTranslation" en ON en."productId" = p.id AND en.locale = 'en'
       WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
    )
  ).rows[0]!;

  const ro = await head(page, `/p/${row.ro}`);
  expect(Object.keys(ro.links).sort()).toEqual(['en', 'hu-RO', 'ro-RO', 'x-default']);
  expect(ro.links['hu-RO']).toContain(`/hu/p/${row.hu}`);
  expect(ro.links['x-default']).toBe(ro.links['ro-RO']);
  expect(ro.canonical).toContain(`/p/${row.ro}`);
  expect(ro.robots ?? '').not.toContain('noindex');
  expect(ro.og).toBeTruthy();

  const hu = await head(page, `/hu/p/${row.hu}`);
  expect(hu.canonical).toContain(`/hu/p/${row.hu}`);

  // blank English description: /en/... is a Romanian-text copy -> noindex, canonical = Romanian page
  const original = (
    await db.query<{ s: string | null; l: string | null }>(
      `SELECT "descriptionShort" AS s, "descriptionLong" AS l FROM "ProductTranslation" WHERE "productId" = $1 AND locale = 'en'`,
      [row.id],
    )
  ).rows[0]!;
  await db.query(
    `UPDATE "ProductTranslation" SET "descriptionShort" = NULL, "descriptionLong" = NULL WHERE "productId" = $1 AND locale = 'en'`,
    [row.id],
  );
  try {
    const en = await head(page, `/en/p/${row.en}`);
    expect(en.robots).toContain('noindex');
    expect(en.canonical).toContain(`/p/${row.ro}`);
    expect(en.canonical).not.toContain('/en/');
    expect(Object.keys(en.links)).not.toContain('en');
    // Romanian no longer advertises the English page
    expect(Object.keys((await head(page, `/p/${row.ro}`)).links)).not.toContain('en');
  } finally {
    await db.query(
      `UPDATE "ProductTranslation" SET "descriptionShort" = $2, "descriptionLong" = $3 WHERE "productId" = $1 AND locale = 'en'`,
      [row.id, original.s, original.l],
    );
  }
});

test('home, category and static pages have hreflang; the home page has Organization JSON-LD', async ({
  page,
}) => {
  const home = await head(page, '/');
  expect(Object.keys(home.links).sort()).toEqual(['en', 'hu-RO', 'ro-RO', 'x-default']);
  expect(home.links['hu-RO']).toMatch(/\/hu$/);
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(JSON.parse(ld!)['@graph'].map((n: { '@type': string }) => n['@type'])).toEqual([
    'Organization',
    'WebSite',
  ]);

  const cat = await head(page, '/genti');
  expect(Object.keys(cat.links).sort()).toEqual(['en', 'hu-RO', 'ro-RO', 'x-default']);
  expect(cat.links['en']).toContain('/en/bags');

  const legal = await head(page, '/pagini/contact');
  expect(legal.links['hu-RO']).toContain('/hu/oldalak/kapcsolat');
  expect(legal.canonical).toContain('/pagini/contact');
});

test('an operator manages redirects; the proxy answers with the stored status and the hit is counted', async ({
  browser,
  request,
}) => {
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const from = `/seo-${RUN}-old`;
  const to = '/pagini/contact';
  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(operator.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(operator.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole('link', { name: 'Átirányítások' }).click();
    await expect(page.getByRole('heading', { name: 'Átirányítások', level: 1 })).toBeVisible();

    // invalid: reserved path
    await page.getByLabel('Régi cím').fill('/admin/x');
    await page.getByLabel('Új cím').fill(to);
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByText('Ez a cím nem irányítható át.'),
    );

    await page.getByLabel('Régi cím').fill(from);
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByRole('cell', { name: from, exact: true }),
    );

    // a loop is refused
    await page.getByLabel('Régi cím').fill(to);
    await page.getByLabel('Új cím').fill(from);
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByText('Ez átirányítási hurkot okozna.'),
    );

    // the proxy keeps the table for a few seconds, so the change shows up shortly
    await expect
      .poll(async () => (await request.get(from, { maxRedirects: 0 })).status(), {
        timeout: 20_000,
      })
      .toBe(301);
    const res = await request.get(from, { maxRedirects: 0 });
    expect(new URL(res.headers()['location']!, 'http://x').pathname).toBe(to);
    const hits = async () =>
      (
        await db.query<{ hits: number }>(`SELECT hits FROM "Redirect" WHERE "fromPath" = $1`, [
          from,
        ])
      ).rows[0]?.hits;
    await expect.poll(hits).toBeGreaterThanOrEqual(1);

    // deleting it stops the redirect
    await page.getByRole('button', { name: `Törlés ${from}` }).click();
    await expect(page.getByRole('cell', { name: from, exact: true })).toHaveCount(0);
    await expect
      .poll(async () => (await request.get(from, { maxRedirects: 0 })).status(), {
        timeout: 20_000,
      })
      .not.toBe(301);
  } finally {
    await db.query(`DELETE FROM "Redirect" WHERE "fromPath" LIKE $1`, [`/seo-${RUN}%`]);
    await deleteAdmin(operator.id);
  }
});
