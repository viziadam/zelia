import { expect, test } from '@playwright/test';

type Page = import('@playwright/test').Page;

const TROLLEY = '/p/troler-polipropilena-albastru-s-ppb088-alb-s'; // 349,99 lei – above the free-shipping threshold
const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg'; // 79,99 lei
const SOLD_OUT = '/p/geanta-de-mana-elara-structurata-negru-elara-neg';

/** Clicks "Adaugă în coș" until the confirmation shows (the first click can land before hydration). */
async function addToCart(page: Page, name = 'Adaugă în coș', confirmation = /adăugat în coș/) {
  const button = page.getByRole('button', { name, exact: true }).first();
  await expect(async () => {
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: confirmation })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
}

test.describe('cart (ro)', () => {
  test('adding from the product page updates the header badge and the cart page', async ({
    page,
  }) => {
    await page.goto(TROLLEY);
    await addToCart(page);
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Coș, 1 produs' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Vezi coșul' }).click();
    await expect(page).toHaveURL(/\/cos$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău (1)' })).toBeVisible();
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: /Troler polipropilenă/ })
        .first(),
    ).toBeVisible();
    await expect(page.getByText('Albastru · S')).toBeVisible();
    await expect(page.getByTestId('cart-total')).toHaveText('349,99 lei');
  });

  test('the cart survives a reload and merges repeated adds into one line', async ({ page }) => {
    await page.goto(TROLLEY);
    await addToCart(page);
    // The confirmation from the first add is still showing, so wait for the badge instead.
    await page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first().click();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Coș, 2 produse' }),
    ).toBeVisible();
    await page.goto('/cos');
    await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău (2)' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău (2)' })).toBeVisible();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Coș, 2 produse' }),
    ).toBeVisible();
  });

  test('quantity changes recalculate the total; removing the last line empties the cart', async ({
    page,
  }) => {
    await page.goto(COSMETIC);
    await addToCart(page);
    await page.goto('/cos');
    const total = page.getByTestId('cart-total');
    // 79,99 + 19,99 shipping
    await expect(total).toHaveText('99,98 lei');
    const inc = page.getByRole('button', { name: 'Crește cantitatea' });
    await expect(async () => {
      await inc.click();
      await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău (2)' })).toBeVisible({
        timeout: 2000,
      });
    }).toPass();
    await expect(total).toHaveText('179,97 lei');
    await page.getByRole('button', { name: /Șterge din coș/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău este gol' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Descoperă produsele' })).toBeVisible();
  });

  test('the free-shipping bar shows what is missing, and shipping becomes free', async ({
    page,
  }) => {
    await page.goto(COSMETIC);
    await addToCart(page);
    await page.goto('/cos');
    await expect(page.getByText('Mai adaugă 220,01 lei pentru livrare gratuită')).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '26');
    await page.goto(TROLLEY);
    await addToCart(page);
    await page.goto('/cos');
    await expect(page.getByText('Ai livrare gratuită!')).toBeVisible();
    await expect(
      page.getByRole('complementary').getByText('Gratuit', { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId('cart-total')).toHaveText('429,98 lei');
  });

  test('the summary carries the VAT note and a checkout link', async ({ page }) => {
    await page.goto(TROLLEY);
    await addToCart(page);
    await page.goto('/cos');
    await expect(page.getByRole('complementary').getByText(/scutit de TVA/)).toBeVisible();
    await expect(
      page.getByRole('complementary').getByRole('link', { name: 'Finalizează comanda' }),
    ).toHaveAttribute('href', '/finalizare-comanda');
  });

  test('a sold-out product cannot be added', async ({ page }) => {
    await page.goto(SOLD_OUT);
    await expect(page.getByRole('button', { name: 'Stoc epuizat' }).first()).toBeDisabled();
  });

  test('an empty cart page invites the shopper to browse; it is not indexed', async ({ page }) => {
    await page.goto('/cos');
    await expect(page.getByRole('heading', { level: 1, name: 'Coșul tău este gol' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Coș, 0 produse' }),
    ).toBeVisible();
  });
});

test.describe('cart (hu / en)', () => {
  test('Hungarian', async ({ page }) => {
    await page.goto('/hu' + TROLLEY.replace('/p/', '/p/'));
    await addToCart(page, 'Kosárba', /kosárba tettük/);
    await page.goto('/hu/kosar');
    await expect(page.getByRole('heading', { level: 1, name: 'Kosarad (1)' })).toBeVisible();
    await expect(page.getByTestId('cart-total')).toHaveText('349,99 lej');
  });

  test('English', async ({ page }) => {
    await page.goto('/en' + TROLLEY);
    await addToCart(page, 'Add to cart', /added to your cart/);
    await page.goto('/en/cart');
    await expect(page.getByRole('heading', { level: 1, name: 'Your cart (1)' })).toBeVisible();
    await expect(page.getByTestId('cart-total')).toHaveText('RON 349.99');
    await expect(page.getByRole('link', { name: 'Proceed to checkout' }).first()).toBeVisible();
  });
});
