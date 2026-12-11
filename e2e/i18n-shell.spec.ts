import { expect, test } from '@playwright/test';

test.describe('storefront shell in three languages', () => {
  const cases = [
    { path: '/', lang: 'ro', h1: 'Genți pentru fiecare zi și fiecare drum', nav: 'Călătorie' },
    { path: '/hu', lang: 'hu', h1: 'Táskák minden napra és minden útra', nav: 'Utazás' },
    { path: '/en', lang: 'en', h1: 'Bags for every day and every journey', nav: 'Travel' },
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
    await page.getByRole('button', { name: 'Nyelv váltása' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/en\/search$/);
    await page.getByRole('button', { name: 'Change language' }).click();
    await page.getByRole('menuitem', { name: 'Română' }).click();
    await expect(page).toHaveURL(/\/cautare$/);
  });

  test('mega menu opens on hover and lists subcategories', async ({ page }) => {
    await page.goto('/');
    // Hover handlers attach on hydration; retry until the panel opens.
    await expect(async () => {
      await page.getByRole('link', { name: 'Călătorie' }).first().hover();
      await expect(page.getByRole('link', { name: 'Trolere' }).first()).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: 'Bagaj de cabină' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Bagaj de cabină' })).toBeHidden();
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
