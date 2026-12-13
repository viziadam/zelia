import { expect, test, type Page } from '@playwright/test';

/** The language button is a plain look-alike until the dropdown has loaded: click again until the menu is open. */
async function openLanguageMenu(page: Page, buttonName: string, itemName: string) {
  const item = page.getByRole('menuitem', { name: itemName });
  await expect(async () => {
    if (!(await item.isVisible()))
      await page.getByRole('button', { name: buttonName }).click({ timeout: 2000 });
    await expect(item).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

test.describe('storefront shell in three languages', () => {
  const cases = [
    {
      path: '/',
      lang: 'ro',
      h1: 'Genți create pentru fiecare zi și fiecare drum',
      nav: 'Călătorie',
    },
    { path: '/hu', lang: 'hu', h1: 'Táskák minden napra és minden útra', nav: 'Utazás' },
    { path: '/en', lang: 'en', h1: 'Bags made for every day and every journey', nav: 'Travel' },
  ];
  for (const c of cases) {
    test(`home renders in ${c.lang}`, async ({ page }) => {
      await page.goto(c.path);
      await expect(page.locator('html')).toHaveAttribute('lang', c.lang);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(c.h1);
      await expect(page.getByRole('navigation').first()).toContainText(c.nav);
      await expect(page.getByRole('contentinfo')).toBeVisible();
    });
  }

  test('language switcher keeps the same page (not the home page)', async ({ page }) => {
    await page.goto('/hu/kereses'); // 404 page inside the shell still has the switcher
    await openLanguageMenu(page, 'Nyelv váltása', 'English');
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/en\/search$/);
    await openLanguageMenu(page, 'Change language', 'Română');
    await page.getByRole('menuitem', { name: 'Română' }).click();
    await expect(page).toHaveURL(/\/cautare$/);
  });

  test('mega menu opens on hover and lists subcategories', async ({ page }) => {
    await page.goto('/');
    // The interactive menu replaces the plain links after hydration (its code loads lazily): a hover that
    // happened before the swap is lost, so move the pointer away and hover again until the panel opens.
    await expect(async () => {
      await page.mouse.move(0, 0);
      await page.getByRole('link', { name: 'Călătorie' }).first().hover();
      await expect(page.getByRole('link', { name: 'Bagaj de cabină', exact: true })).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Bagaj de cabină', exact: true })).toBeHidden();
  });

  test('cookie banner defaults to necessary only and remembers the choice', async ({ page }) => {
    await page.goto('/');
    const banner = page.getByRole('dialog', { name: 'Folosim cookie-uri' });
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Doar necesare' }).click();
    await expect(banner).toBeHidden();
    await page.reload();
    await expect(banner).toBeHidden();
    const cookie = (await page.context().cookies()).find((c) => c.name === 'cookie_consent');
    expect(decodeURIComponent(cookie!.value)).toContain('"statistics":false');
  });
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('drawer menu with accordion and language chips', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Doar necesare' }).click();
    await page.getByRole('button', { name: 'Meniu', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Genți' }).click();
    await expect(dialog.getByRole('link', { name: 'Genți de umăr' })).toBeVisible();
    await dialog.getByRole('link', { name: 'Magyar' }).click();
    await expect(page).toHaveURL(/\/hu$/);
  });
});
