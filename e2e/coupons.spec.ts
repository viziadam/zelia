import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

const TROLLEY = '/p/troler-polipropilena-albastru-s-ppb088-alb-s'; // 349,99 lei
const COSMETIC = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg'; // 79,99 lei

async function addToCart(page: Page, path: string) {
  await page.goto(path);
  const button = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  await page.goto('/cos');
}

/** Applying the same code twice changes nothing, so the click may be retried until it shows. */
async function applyCode(page: Page, code: string, outcome: ReturnType<Page['getByTestId']>) {
  await page.getByRole('textbox', { name: 'Cod de reducere' }).fill(code);
  await clickUntil(page.getByRole('button', { name: 'Aplică' }), outcome, 4000);
}

test('a coupon lowers the cart and checkout totals and can be removed again', async ({ page }) => {
  await addToCart(page, TROLLEY);
  await expect(page.getByTestId('cart-total')).toHaveText('349,99 lei');
  await applyCode(page, ' welcome10 ', page.getByTestId('coupon-applied'));
  await expect(page.getByTestId('coupon-applied')).toContainText('WELCOME10');
  await expect(page.getByTestId('cart-coupon-line')).toContainText('−35,00 lei');
  await expect(page.getByTestId('cart-total')).toHaveText('314,99 lei');

  await page.goto('/checkout');
  await expect(page.getByTestId('checkout-coupon')).toContainText('WELCOME10');
  await expect(page.getByTestId('checkout-total')).toHaveText('314,99 lei');

  await page.goto('/cos');
  await expect(page.getByTestId('coupon-applied')).toBeVisible();
  // removing twice is harmless, so retrying the click is safe
  await clickUntil(
    page.getByRole('button', { name: 'Elimină codul' }),
    page.getByRole('button', { name: 'Aplică' }),
    4000,
  );
  await expect(page.getByTestId('cart-total')).toHaveText('349,99 lei');
});

test('a code that does not fit the cart is refused with the reason', async ({ page }) => {
  await addToCart(page, COSMETIC);
  await applyCode(page, 'WELCOME10', page.getByTestId('coupon-error'));
  await expect(page.getByTestId('coupon-error')).toContainText('Valoarea minimă a coșului');
  await page.getByRole('textbox', { name: 'Cod de reducere' }).fill('NU-EXISTA');
  await clickUntil(
    page.getByRole('button', { name: 'Aplică' }),
    page.getByTestId('coupon-error').filter({ hasText: 'Codul nu există' }),
    4000,
  );
  await expect(page.getByTestId('cart-total')).toHaveText('99,98 lei');
});

test('the owner creates a coupon in the admin and a shopper can use it', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const code = `E2E${Date.now().toString(36).toUpperCase()}`;
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/admin/coupons/new');
    await page.getByLabel('Kód', { exact: true }).fill(code);
    await page.getByLabel('Leírás (RO)').fill('Test E2E');
    await page.getByLabel('Kedvezmény (%)').fill('20');
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByText(code).first(),
      15_000,
    );
    await expect(page).toHaveURL(/\/admin\/coupons/);
    await expect(page.getByText('Aktív').first()).toBeVisible();

    await addToCart(page, TROLLEY);
    await applyCode(page, code, page.getByTestId('coupon-applied'));
    await expect(page.getByTestId('cart-coupon-line')).toContainText('−70,00 lei');
    // 349,99 − 70,00 = 279,99 is under the free-shipping threshold, so 19,99 shipping is added back
    await expect(page.getByTestId('cart-total')).toHaveText('299,98 lei');
  } finally {
    await db.query(`DELETE FROM "Coupon" WHERE code = $1`, [code]);
    await deleteAdmin(owner.id);
  }
});
