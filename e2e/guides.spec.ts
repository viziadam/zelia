import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(150_000);
// Guides, the airline switch and the sitemap are global state: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

const RUN = randomBytes(3).toString('hex');

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const jsonLd = async (page: Page) =>
  (await page.locator('script[type="application/ld+json"]').allInnerTexts()).map(
    (t) => JSON.parse(t) as Record<string, unknown>,
  );

test('an operator writes a guide in three languages; it is public, valid and drops out when unpublished', async ({
  page,
  request,
}) => {
  const admin = await createAdmin('OPERATOR', { enrolled: true });
  let guideId = '';
  try {
    await login(page, admin.email, admin.secret);
    await page.goto('/admin/guides/new');
    const langs = [
      { tab: 'Román', l: 'ro', title: `Ghid e2e ${RUN}`, body: '<p>Conținut ghid e2e.</p>' },
      {
        tab: 'Magyar',
        l: 'hu',
        title: `Útmutató e2e ${RUN}`,
        body: '<p>Útmutató tartalom e2e.</p>',
      },
      { tab: 'Angol', l: 'en', title: `Guide e2e ${RUN}`, body: '<p>Guide content e2e.</p>' },
    ];
    for (const x of langs) {
      await page.getByRole('tab', { name: x.tab }).click();
      await page.locator(`[name="${x.l}.title"]`).fill(x.title);
      await page.locator(`[name="${x.l}.excerpt"]`).fill(`Excerpt ${x.l} e2e`);
      await page.locator(`[name="${x.l}.body"]`).fill(x.body);
    }
    await page.locator('[name="author"]').fill('Ana e2e');
    await page.locator('[name="relatedSkus"]').fill('PPB088-NEG-S\nNOPE-NOT-A-SKU');
    await page.locator('[name="published"]').check();

    // An unknown SKU is reported and nothing is saved.
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('Ismeretlen cikkszám a listában.')).toBeVisible();
    await page.locator('[name="relatedSkus"]').fill('PPB088-NEG-S');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page).toHaveURL(/\/admin\/guides\/[^/?]+\?created=1$/);
    guideId = new URL(page.url()).pathname.split('/').pop()!;
    await expect(page.getByText('Az útmutató létrejött.')).toBeVisible();

    const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const pages = [
      {
        url: `/ghiduri/${slug(`Ghid e2e ${RUN}`)}`,
        h1: `Ghid e2e ${RUN}`,
        lang: 'ro',
        body: 'Conținut ghid e2e.',
        home: 'Acasă',
      },
      {
        url: `/hu/utmutatok/${slug(`Utmutato e2e ${RUN}`)}`,
        h1: `Útmutató e2e ${RUN}`,
        lang: 'hu',
        body: 'Útmutató tartalom e2e.',
        home: 'Főoldal',
      },
      {
        url: `/en/guides/${slug(`Guide e2e ${RUN}`)}`,
        h1: `Guide e2e ${RUN}`,
        lang: 'en',
        body: 'Guide content e2e.',
        home: 'Home',
      },
    ];
    for (const p of pages) {
      const res = await page.goto(p.url);
      expect(res?.status(), p.url).toBe(200);
      await expect(page.getByRole('heading', { level: 1, name: p.h1 })).toBeVisible();
      await expect(page.getByTestId('guide-body')).toContainText(p.body);
      // Article and BreadcrumbList data are valid JSON with the required fields.
      const nodes = await jsonLd(page);
      const article = nodes.find((n) => n['@type'] === 'Article')!;
      expect(article.headline).toBe(p.h1);
      expect(article.inLanguage).toBe(p.lang);
      expect((article.author as { name: string }).name).toBe('Ana e2e');
      expect(article.datePublished).toBeTruthy();
      expect(nodes.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true);
      // All three language versions are linked as alternates.
      expect(await page.locator('link[rel="alternate"][hreflang]').count()).toBeGreaterThanOrEqual(
        3,
      );
    }
    // The related product shows as a card.
    await page.goto(pages[0]!.url);
    await expect(page.getByRole('region', { name: 'Produse menționate' })).toContainText('Troler');

    // The index lists it; the sitemap carries the guide in its language.
    await page.goto('/ghiduri');
    await expect(page.getByRole('link', { name: `Ghid e2e ${RUN}` })).toBeVisible();
    const xml = await (await request.get('/sitemaps/hu.xml')).text();
    expect(xml).toContain(`/hu/utmutatok/${slug(`Utmutato e2e ${RUN}`)}`);

    // Unpublished: 404 in every language and gone from the sitemap.
    await page.goto(`/admin/guides/${guideId}`);
    await page.locator('[name="published"]').uncheck();
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('A beállítások mentve.')).toBeVisible();
    for (const p of pages) expect((await request.get(p.url)).status(), p.url).toBe(404);
    expect(await (await request.get('/sitemaps/hu.xml')).text()).not.toContain(
      slug(`Utmutato e2e ${RUN}`),
    );
  } finally {
    if (guideId) await db.query(`DELETE FROM "Guide" WHERE id = $1`, [guideId]);
    await deleteAdmin(admin.id);
  }
});

test('airline pages stay off until switched on, then show the sizes and only the suitcases that fit', async ({
  page,
  request,
}) => {
  const airlineId = `e2eair${RUN}`;
  const name = `Air E2E ${RUN}`;
  const airlineSlug = `air-e2e-${RUN}`;
  const settingBefore = (
    await db.query(`SELECT value FROM "Setting" WHERE key = 'guides.airlinePages'`)
  ).rows[0];
  try {
    await db.query(
      `INSERT INTO "AirlineCabinSize" (id, airline, "bagType", "maxHeightCm", "maxWidthCm", "maxDepthCm", "maxWeightKg", position, enabled)
       VALUES ($1, $2, 'cabin', 55, 40, 23, 10, 999, true)`,
      [airlineId, name],
    );
    await db.query(`DELETE FROM "Setting" WHERE key = 'guides.airlinePages'`);

    const pages = [
      {
        url: `/ghiduri/bagaj-de-mana-${airlineSlug}`,
        h1: `Bagaj de mână ${name}: dimensiuni și greutate`,
      },
      {
        url: `/hu/utmutatok/kezipoggyasz-${airlineSlug}`,
        h1: `${name} kézipoggyász: méretek és súly`,
      },
      {
        url: `/en/guides/cabin-baggage-${airlineSlug}`,
        h1: `${name} cabin baggage: size and weight`,
      },
    ];
    // Off by default.
    for (const p of pages) expect((await request.get(p.url)).status(), p.url).toBe(404);

    await db.query(
      `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ('guides.airlinePages', 'true'::jsonb, false, now())
       ON CONFLICT (key) DO UPDATE SET value = 'true'::jsonb`,
    );
    for (const p of pages) {
      expect((await request.get(p.url)).status(), p.url).toBe(200);
    }
    await page.goto(pages[0]!.url);
    await expect(page.getByRole('heading', { level: 1, name: pages[0]!.h1 })).toBeVisible();
    await expect(page.getByTestId('airline-sizes')).toContainText('55 × 40 × 23 cm');
    await expect(page.getByTestId('airline-sizes')).toContainText('10 kg');
    await expect(page.getByTestId('airline-updated')).toContainText('Ultima actualizare');
    // 55×40×20 (size S) fits the 55×40×23 allowance; the M (65 cm) and L (75 cm) sizes do not.
    const fit = page.getByTestId('airline-fit');
    await expect(fit).toContainText('– S');
    await expect(fit).not.toContainText('– M');
    await expect(fit).not.toContainText('– L');
    await page.goto(pages[1]!.url);
    await expect(page.getByRole('heading', { level: 1, name: pages[1]!.h1 })).toBeVisible();
    await page.goto(pages[2]!.url);
    await expect(page.getByRole('heading', { level: 1, name: pages[2]!.h1 })).toBeVisible();

    // Sitemap and index list it; an incomplete row is not a page.
    expect(await (await request.get('/sitemaps/ro.xml')).text()).toContain(
      `/ghiduri/bagaj-de-mana-${airlineSlug}`,
    );
    await page.goto('/ghiduri');
    await expect(page.getByRole('link', { name })).toBeVisible();
    await db.query(`UPDATE "AirlineCabinSize" SET "maxDepthCm" = 0 WHERE id = $1`, [airlineId]);
    expect((await request.get(pages[0]!.url)).status()).toBe(404);
  } finally {
    await db.query(`DELETE FROM "AirlineCabinSize" WHERE id = $1`, [airlineId]);
    await db.query(`DELETE FROM "Setting" WHERE key = 'guides.airlinePages'`);
    if (settingBefore) {
      await db.query(
        `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ('guides.airlinePages', $1::jsonb, false, now())`,
        [JSON.stringify(settingBefore.value)],
      );
    }
  }
});

test('guide admin pages refuse anonymous visitors', async ({ request }) => {
  for (const path of ['/admin/guides', '/admin/guides/new']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()['location']).toContain('/admin/login');
  }
});
