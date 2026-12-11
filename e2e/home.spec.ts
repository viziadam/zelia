import { expect, test } from '@playwright/test';

test.describe('home page blocks', () => {
  test('renders the blocks in order with real links (ro)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Genți create pentru fiecare zi',
    );
    const headings = await page.getByRole('heading', { level: 2 }).allInnerTexts();
    expect(headings.slice(0, 3)).toEqual([
      'Noutăți',
      'Ce încape în bagajul de cabină?',
      'Promoții',
    ]);
    await expect(page.getByRole('link', { name: 'Descoperă genți' })).toHaveAttribute(
      'href',
      '/genti',
    );
    await expect(page.getByRole('link', { name: 'Trolere de cabină' })).toHaveAttribute(
      'href',
      '/calatorie/trolere',
    );
    const tiles = page.getByRole('region', { name: 'Categorii' });
    await expect(tiles.getByRole('link')).toHaveCount(4);
    await expect(page.locator('section', { hasText: 'Noutăți' }).locator('article')).toHaveCount(4);
    await expect(page.getByText('Se termină în')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Avantaje' }).getByText('Retur în 14 zile'),
    ).toBeVisible();
  });

  test('travel block lists airline sizes from the database and links to the cabin filter', async ({
    page,
  }) => {
    await page.goto('/');
    const travel = page.locator('section', { hasText: 'Ce încape în bagajul de cabină?' });
    await expect(travel.getByText('55 × 40 × 23 cm')).toBeVisible();
    await expect(travel.getByRole('link', { name: 'Vezi trolerele de cabină' })).toHaveAttribute(
      'href',
      /\/calatorie\/trolere\?cabina=compania-aeriana-a/,
    );
  });

  test('hero slides can be switched and paused', async ({ page }) => {
    await page.goto('/');
    await expect(async () => {
      await page.getByRole('button', { name: 'Arată bannerul 2' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Trolere ușoare', {
        timeout: 1500,
      });
    }).toPass();
    await expect(page.getByRole('link', { name: 'Vezi trolerele', exact: true })).toHaveAttribute(
      'href',
      '/calatorie/trolere',
    );
    const toggle = page.getByRole('button', { name: /derularea$/ });
    const before = await toggle.getAttribute('aria-label');
    await toggle.click();
    await expect(toggle).not.toHaveAttribute('aria-label', before!);
  });

  test('product links from the home page open the product page', async ({ page }) => {
    await page.goto('/');
    const href = await page
      .locator('section', { hasText: 'Noutăți' })
      .locator('article a')
      .first()
      .getAttribute('href');
    expect(href).toMatch(/^\/p\//);
    expect((await page.goto(href!))?.status()).toBe(200);
  });

  test('hu and en home use translated content and prefixes', async ({ page }) => {
    await page.goto('/hu');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Táskák minden napra');
    await expect(page.getByRole('link', { name: 'Fedezd fel a táskákat' })).toHaveAttribute(
      'href',
      '/hu/taskak',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Újdonságok' })).toBeVisible();
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bags made for every day');
    await expect(page.getByRole('link', { name: 'Discover bags' })).toHaveAttribute(
      'href',
      '/en/bags',
    );
  });
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('stacks the hero and shows two-column tiles', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const box = await page
      .getByRole('region', { name: 'Categorii' })
      .getByRole('link')
      .nth(1)
      .boundingBox();
    expect(box!.x).toBeGreaterThan(150); // second tile sits in the right column
  });
});
