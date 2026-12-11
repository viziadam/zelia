import { expect, test } from '@playwright/test';

// The e2e server runs with CATALOG_PAGE_SIZE=4 against the seed (see playwright.config.ts).

type Page = import('@playwright/test').Page;
const cards = (page: Page) => page.locator('main article');

/** Clicks until the URL matches (the first click can land before hydration). */
async function clickUntilUrl(page: Page, locator: import('@playwright/test').Locator, url: RegExp) {
  await expect(async () => {
    await locator.click();
    await expect(page).toHaveURL(url, { timeout: 1500 });
  }).toPass();
}

test.describe('category page (ro)', () => {
  test('shows breadcrumb, H1, subcategory chips and structured data', async ({ page }) => {
    await page.goto('/genti/genti-de-umar');
    await expect(page.getByRole('heading', { level: 1, name: 'Genți de umăr' })).toBeVisible();
    const crumbs = page.getByRole('navigation', { name: 'Navigare', exact: true });
    await expect(crumbs.getByRole('link', { name: 'Genți' })).toBeVisible();
    await expect(crumbs.getByText('Genți de umăr')).toHaveAttribute('aria-current', 'page');
    const ld = await page.locator('script[type="application/ld+json"]').first().innerText();
    expect(JSON.parse(ld)['@type']).toBe('BreadcrumbList');
    // leaf: siblings are offered
    await expect(
      page
        .getByRole('navigation', { name: 'Subcategorii' })
        .getByRole('link', { name: 'Genți de mână' }),
    ).toBeVisible();
  });

  test('unknown slugs and slugs of another language are 404', async ({ page }) => {
    expect((await page.goto('/genti/nu-exista'))?.status()).toBe(404);
    expect((await page.goto('/hu/genti'))?.status()).toBe(404);
  });

  test('a colour filter lives in the URL and narrows the list', async ({ page }) => {
    await page.goto('/genti');
    const before = await cards(page).count();
    await clickUntilUrl(
      page,
      page.getByRole('button', { name: 'Negru', exact: true }),
      /culoare=negru/,
    );
    await expect(page.getByRole('button', { name: 'Elimină filtrul: Negru' })).toBeVisible();
    await expect(async () => {
      expect(await cards(page).count()).toBeLessThanOrEqual(before);
    }).toPass();
    // shareable: opening the URL directly gives the same active filter
    await page.reload();
    await expect(page.getByRole('button', { name: 'Elimină filtrul: Negru' })).toBeVisible();
    // a click before hydration is lost: repeat it until the filter is gone (removing is idempotent)
    await expect(async () => {
      if (page.url().includes('culoare'))
        await page.getByRole('button', { name: 'Elimină filtrul: Negru' }).click({ timeout: 2000 });
      expect(page.url()).not.toContain('culoare');
    }).toPass();
  });

  test('sorting by price works in both directions', async ({ page }) => {
    const prices = async () =>
      (await page.locator('main article .text-price').allInnerTexts()).map((s) =>
        Number(s.replace(/[^\d,]/g, '').replace(',', '.')),
      );
    await page.goto('/genti?sortare=pret-crescator');
    const asc = await prices();
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    await page.goto('/genti?sortare=pret-descrescator');
    const desc = await prices();
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    await page.goto('/genti');
    await page.getByLabel('Sortează după').selectOption({ label: 'Preț crescător' });
    await expect(page).toHaveURL(/sortare=pret-crescator/);
  });

  test('only-in-stock and price filters, then "clear filters"', async ({ page }) => {
    await page.goto('/genti');
    await page.locator('summary', { hasText: 'Disponibilitate' }).click();
    await expect(async () => {
      await page.getByLabel('Doar produse în stoc').check();
      await expect(page).toHaveURL(/stoc=1/, { timeout: 1500 });
    }).toPass();
    await page.getByRole('link', { name: 'Șterge filtrele' }).click();
    await expect(page).not.toHaveURL(/stoc=/);
    await page.goto('/genti?pret-min=100000');
    await expect(page.getByText('Niciun produs nu corespunde filtrelor.')).toBeVisible();
    await expect(
      page.locator('section').getByRole('link', { name: 'Șterge filtrele' }),
    ).toBeVisible();
  });

  test('pagination has real links and "load more" appends the next page', async ({ page }) => {
    await page.goto('/genti');
    await expect(cards(page)).toHaveCount(4);
    const next = page
      .getByRole('navigation', { name: 'Paginare' })
      .getByRole('link', { name: 'Pagina 2' });
    await expect(next).toHaveAttribute('href', /pagina=2/);
    await page.getByRole('button', { name: 'Încarcă mai multe' }).click();
    await expect(cards(page)).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Încarcă mai multe' })).toHaveCount(0);
    await page.goto('/genti?pagina=2');
    await expect(cards(page)).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'Pagina 1' })).toBeVisible();
  });

  test('cabin filter keeps only suitcases that fit the chosen airline', async ({ page }) => {
    await page.goto('/calatorie/trolere');
    await page.locator('summary', { hasText: 'Bagaj de cabină' }).click();
    await expect(async () => {
      await page.getByLabel('Bagaj de cabină').selectOption({ index: 1 });
      await expect(page).toHaveURL(/cabina=/, { timeout: 1500 });
    }).toPass();
    await expect(
      page.getByRole('button', { name: /Elimină filtrul: Se potrivește/ }),
    ).toBeVisible();
  });

  test('filtered lists are noindex, the base category is canonical', async ({ page }) => {
    await page.goto('/genti?culoare=negru');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/genti$/);
    await page.goto('/genti');
    await expect(page.locator('link[rel="alternate"][hreflang="hu-RO"]')).toHaveAttribute(
      'href',
      /\/hu\/taskak$/,
    );
  });
});

test('the language switcher keeps the category page (slugs differ per language)', async ({
  page,
}) => {
  await page.goto('/genti/genti-de-umar');
  await expect(async () => {
    await page.getByRole('button', { name: 'Schimbă limba' }).click();
    await expect(page.getByRole('menuitem', { name: 'Magyar' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('menuitem', { name: 'Magyar' }).click();
  await expect(page).toHaveURL(/\/hu\/taskak\/valltaskak$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Női válltáska' })).toBeVisible();
});

test('Hungarian and English category pages use their own slugs and texts', async ({ page }) => {
  await page.goto('/hu/taskak/valltaskak');
  await expect(page.getByRole('heading', { level: 1, name: 'Női válltáska' })).toBeVisible();
  await expect(page.getByLabel('Rendezés')).toBeVisible();
  await page.goto('/en/bags/shoulder-bags');
  await expect(page.getByRole('heading', { level: 1, name: 'Shoulder bags' })).toBeVisible();
  await expect(page.getByLabel('Sort by')).toBeVisible();
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('filters open in a bottom sheet and apply', async ({ page }) => {
    await page.goto('/genti');
    await expect(page.getByRole('complementary')).toBeHidden();
    await expect(async () => {
      await page.getByRole('button', { name: /^Filtre/ }).click();
      await expect(page.getByRole('dialog', { name: 'Filtre' })).toBeVisible({ timeout: 1000 });
    }).toPass();
    const sheet = page.getByRole('dialog', { name: 'Filtre' });
    await clickUntilUrl(
      page,
      sheet.getByRole('button', { name: 'Negru', exact: true }),
      /culoare=negru/,
    );
    await sheet.getByRole('button', { name: /^Afișează/ }).click();
    await expect(sheet).toBeHidden();
  });
});
