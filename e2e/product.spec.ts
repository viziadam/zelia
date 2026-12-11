import { expect, test } from '@playwright/test';

const SUITCASE = '/p/troler-polipropilena-albastru-s-ppb088-alb-s';
const BAG = '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg';
const SOLD_OUT = '/p/geanta-de-mana-elara-structurata-negru-elara-neg';

test.describe('product page (ro)', () => {
  test('shows the main data, price, VAT note, stock and delivery window', async ({ page }) => {
    await page.goto(SUITCASE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Troler polipropilenă – Albastru – S',
    );
    await expect(page.getByText('Cod produs: PPB088-ALB-S')).toBeVisible();
    await expect(page.getByText('349,99 lei').first()).toBeVisible();
    await expect(
      page.getByText('Cel mai mic preț din ultimele 30 de zile: 399,99 lei'),
    ).toBeVisible();
    await expect(page.getByText(/Prețul nu include TVA/)).toBeVisible();
    await expect(page.getByText('În stoc')).toBeVisible();
    await expect(page.getByText(/Livrare estimată: .+ – .+/)).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Navigare', exact: true })
        .getByRole('link', { name: 'Trolere' }),
    ).toBeVisible();
  });

  test('colour and size switches open the variant URL', async ({ page }) => {
    await page.goto(SUITCASE);
    await expect(async () => {
      await page.getByRole('link', { name: 'Negru', exact: true }).click();
      await expect(page).toHaveURL(/negru-s-ppb088-neg-s$/, { timeout: 1500 });
    }).toPass();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Troler polipropilenă – Negru – S',
    );
    await page.getByRole('link', { name: 'M – 65 cm' }).click();
    await expect(page).toHaveURL(/negru-m-ppb088-neg-m$/);
    await expect(page.getByText('Cod produs: PPB088-NEG-M')).toBeVisible();
    // switching colour keeps the size
    await page.getByRole('link', { name: 'Albastru', exact: true }).click();
    await expect(page).toHaveURL(/albastru-m-ppb088-alb-m$/);
  });

  test('structured data: Product with RON price and availability, plus BreadcrumbList', async ({
    page,
  }) => {
    await page.goto(SUITCASE);
    const blocks = await page.locator('script[type="application/ld+json"]').allInnerTexts();
    const data = blocks.map((b) => JSON.parse(b));
    const product = data.find((d) => d['@type'] === 'Product');
    expect(product.offers).toMatchObject({
      priceCurrency: 'RON',
      price: '349.99',
      availability: 'https://schema.org/InStock',
    });
    expect(product.offers.priceSpecification.valueAddedTaxIncluded).toBe(false);
    expect(product.sku).toBe('PPB088-ALB-S');
    expect(product.image.length).toBe(3);
    expect(product.brand.name).toBe('Zellia');
    const crumbs = data.find((d) => d['@type'] === 'BreadcrumbList');
    expect(crumbs.itemListElement.at(-1).name).toContain('Troler');
  });

  test('cabin checker only on suitcases', async ({ page }) => {
    await page.goto(SUITCASE);
    await expect(page.getByRole('heading', { name: 'Încape în bagajul de cabină?' })).toBeVisible();
    await expect(page.getByText('Compania aeriană A')).toBeVisible();
    await expect(
      page.locator('section', { hasText: 'Încape în bagajul de cabină?' }).getByText('Da'),
    ).toBeVisible();
    await page.goto(BAG);
    await expect(page.getByRole('heading', { name: 'Încape în bagajul de cabină?' })).toHaveCount(
      0,
    );
  });

  test('accordion: specifications and product safety (GPSR)', async ({ page }) => {
    await page.goto(SUITCASE);
    await expect(page.getByText('55 × 40 × 20 cm')).toBeVisible();
    await expect(async () => {
      await page.getByRole('button', { name: 'Siguranța produsului' }).click();
      await expect(page.getByText('Producător', { exact: true })).toBeVisible({ timeout: 1500 });
    }).toPass();
    await expect(page.getByText('Zellia Bag Store Kft.')).toBeVisible();
  });

  test('a sold-out product cannot be bought and has no delivery date', async ({ page }) => {
    await page.goto(SOLD_OUT);
    await expect(page.getByText('Stoc epuizat').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stoc epuizat' }).first()).toBeDisabled();
    await expect(page.getByText(/Livrare estimată/)).toHaveCount(0);
    const ld = JSON.parse(
      await page.locator('script[type="application/ld+json"]').first().innerText(),
    );
    expect(ld.offers.availability).toBe('https://schema.org/OutOfStock');
  });

  test('related products are shown and unknown slugs are 404', async ({ page }) => {
    await page.goto(BAG);
    await expect(page.getByRole('heading', { name: 'Produse similare' })).toBeVisible();
    expect((await page.goto('/p/nu-exista'))?.status()).toBe(404);
  });

  test('recently viewed shows the previously opened product', async ({ page }) => {
    await page.goto(BAG);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('recently-viewed')))
      .toContain('"');
    await page.goto(SUITCASE);
    await expect(page.getByRole('heading', { name: 'Văzute recent' })).toBeVisible();
  });

  test('the language switcher keeps the product', async ({ page }) => {
    await page.goto(BAG);
    await expect(async () => {
      await page.getByRole('button', { name: 'Schimbă limba' }).click();
      await expect(page.getByRole('menuitem', { name: 'Magyar' })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByRole('menuitem', { name: 'Magyar' }).click();
    await expect(page).toHaveURL(/\/hu\/p\/.*lina/);
    await expect(page.getByText(/Cikkszám: LINA/)).toBeVisible();
  });

  test('hreflang alternates and canonical are present', async ({ page }) => {
    await page.goto(SUITCASE);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`${SUITCASE}$`),
    );
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
      'href',
      /\/en\/p\//,
    );
  });
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('sticky add-to-cart bar carries price and button', async ({ page }) => {
    await page.goto(SUITCASE);
    const bar = page.getByRole('region', { name: 'Comandă rapidă' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Adaugă în coș' })).toBeVisible();
    // the in-flow desktop button is not rendered on mobile
    await expect(page.getByRole('button', { name: 'Adaugă în coș' })).toHaveCount(1);
  });
});
