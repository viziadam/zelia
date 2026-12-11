import { expect, test } from '@playwright/test';

// The e2e server runs with CATALOG_PAGE_SIZE=4 against the seed (see playwright.config.ts).

type Page = import('@playwright/test').Page;

const headerSearch = (page: Page) =>
  page.getByRole('banner').getByRole('combobox', { name: 'Caută' });

/** Types into the box; the first keystrokes can land before hydration, so retry until suggestions show. */
async function typeQuery(page: Page, text: string) {
  const box = headerSearch(page);
  await expect(async () => {
    await box.fill('');
    await box.pressSequentially(text);
    await expect(page.getByRole('listbox', { name: 'Sugestii de căutare' })).toBeVisible({
      timeout: 2500,
    });
  }).toPass();
}

test.describe('search (ro)', () => {
  test('instant suggestions are accent-insensitive and link to products', async ({ page }) => {
    await page.goto('/');
    await typeQuery(page, 'geanta');
    const list = page.getByRole('listbox', { name: 'Sugestii de căutare' });
    await expect(list.getByRole('option').first()).toBeVisible();
    await expect(list.getByRole('option', { name: /Geantă/ }).first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Vezi toate rezultatele pentru „geanta”/ }),
    ).toBeVisible();
    await list
      .getByRole('option', { name: /Geantă/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/p\//);
  });

  test('suggestions list matching categories too', async ({ page }) => {
    await page.goto('/');
    await typeQuery(page, 'troler');
    await expect(
      page.getByRole('listbox').getByRole('option', { name: 'Trolere', exact: true }),
    ).toBeVisible();
  });

  test('keyboard: arrows pick a suggestion, Escape closes, Enter opens the results page', async ({
    page,
  }) => {
    await page.goto('/');
    await typeQuery(page, 'rucsac');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toBeHidden();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(headerSearch(page)).toHaveAttribute('aria-activedescendant', /.+/);
    await page.keyboard.press('ArrowUp'); // back to no selection
    await expect(headerSearch(page)).not.toHaveAttribute('aria-activedescendant', /.+/);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/cautare\?q=rucsac/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rezultate pentru „rucsac”' }),
    ).toBeVisible();
  });

  test('"geanta" finds "geantă": results, sorting, category filter and paging', async ({
    page,
  }) => {
    await page.goto('/cautare?q=geanta');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rezultate pentru „geanta”');
    const cards = page.locator('main article');
    await expect(cards).toHaveCount(4); // page size 4
    for (const name of await cards.locator('h3, h2, a').allInnerTexts())
      if (name.trim()) expect(name.toLowerCase()).toMatch(/gean|zellia|peterson|\d|lei|%/);
    await expect(page.getByRole('status').filter({ hasText: /produse/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pagina 2' })).toBeVisible();

    // category chips narrow the result
    const nav = page.getByRole('navigation', { name: 'Restrânge după categorie' });
    await expect(nav.getByRole('link', { name: 'Toate' })).toHaveAttribute('aria-current', 'true');
    const chip = nav.getByRole('link').nth(1);
    await expect(async () => {
      await chip.click();
      await expect(page).toHaveURL(/categorie=/, { timeout: 1500 });
    }).toPass();
    await expect(nav.getByRole('link', { name: 'Toate' })).not.toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  test('sort order is part of the URL', async ({ page }) => {
    await page.goto('/cautare?q=geanta');
    await expect(async () => {
      await page.getByLabel('Sortează după').selectOption('price-asc');
      await expect(page).toHaveURL(/sortare=pret-crescator/, { timeout: 1500 });
    }).toPass();
    await expect(page.locator('main article').first()).toBeVisible();
  });

  test('a typo in a longer word still finds the product', async ({ page }) => {
    await page.goto('/cautare?q=rucsak');
    await expect(page.locator('main article').first()).toBeVisible();
  });

  test('no results shows a helpful empty state; results page is noindex', async ({ page }) => {
    await page.goto('/cautare?q=xyzabc');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Nu am găsit nimic pentru „xyzabc”' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Înapoi la prima pagină' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Produse populare' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('an empty query asks what to look for', async ({ page }) => {
    await page.goto('/cautare');
    await expect(page.getByRole('heading', { level: 1, name: 'Căutare' })).toBeVisible();
    await expect(page.getByText('Scrie în caseta de căutare')).toBeVisible();
  });

  test('hostile input is harmless', async ({ page }) => {
    const res = await page.goto('/cautare?q=%27%3B%20DROP%20TABLE%20%22Product%22%3B--%25_%5C');
    expect(res?.status()).toBe(200);
    await page.goto('/cautare?q=%25');
    await expect(page.getByRole('heading', { level: 1, name: 'Căutare' })).toBeVisible();
  });
});

test.describe('search (hu / en)', () => {
  test('the Hungarian search finds Hungarian product names', async ({ page }) => {
    await page.goto('/hu/kereses?q=oldaltaska');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Találatok: „oldaltaska”');
    await expect(page.locator('main article').first()).toBeVisible();
  });

  test('the English results page uses English UI and falls back to Romanian names', async ({
    page,
  }) => {
    await page.goto('/en/search?q=geanta');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results for “geanta”');
    await expect(page.getByLabel('Sort by')).toBeVisible();
    await expect(page.locator('main article').first()).toBeVisible();
  });
});
