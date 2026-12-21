import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, deleteAdmin } from './support/admin-users';

// Accessibility rounds (S1.18, S3.7): axe WCAG 2.1 A/AA must report no violation of any impact.
test.setTimeout(120_000);

const BAG = '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg';

async function scan(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  // The consent banner is part of the first visit: scan with it open, the way a visitor sees it.
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return result.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
  }));
}

const PAGES: [string, string][] = [
  ['home', '/'],
  ['category', '/genti'],
  ['product', BAG],
  ['cart', '/cos'],
  ['sign-in', '/cont/autentificare'],
  ['legal page', '/pagini/contact'],
  ['Hungarian home', '/hu'],
  ['English home', '/en'],
  ['Hungarian category', '/hu/taskak'],
  ['English cart', '/en/cart'],
  ['Hungarian sign-in', '/hu/fiok/bejelentkezes'],
  ['search', '/cautare?q=geanta'],
];

for (const [name, path] of PAGES) {
  test(`no axe violations: ${name}`, async ({ page }) => {
    expect(await scan(page, path)).toEqual([]);
  });
}

test('no axe violations: checkout with a product in the cart', async ({ page }) => {
  await page.goto(BAG);
  const add = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await add.click({ timeout: 2000 });
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  expect(await scan(page, '/finalizare-comanda')).toEqual([]);
});

test('no axe violations: the admin (Hungarian and English)', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    expect(await scan(page, '/admin/login')).toEqual([]);
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    const paths = [
      '/admin',
      '/admin/orders',
      '/admin/products',
      '/admin/products/new',
      '/admin/categories',
      '/admin/customers',
      '/admin/coupons',
      '/admin/loyalty',
      '/admin/reports?tab=epr',
      '/admin/reports?tab=cod',
      '/admin/translations',
      '/admin/content',
      '/admin/content/pages',
      '/admin/content/emails/order_confirmation',
      '/admin/content/texts?ns=footer',
      '/admin/settings/store',
      '/admin/settings/seo',
      '/admin/growth',
      '/admin/growth/digest',
      '/admin/seo/404',
      '/admin/seo/audit',
      '/admin/seo/merchant',
      '/admin/seo/speed',
      '/admin/guides',
      '/admin/guides/new',
      '/admin/integrations',
    ];
    const found: Record<string, unknown> = {};
    for (const path of paths) {
      const violations = await scan(page, path);
      if (violations.length) found[path] = violations;
    }
    await page.getByRole('button', { name: 'Felhasználói menü' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    for (const path of ['/admin', '/admin/orders', '/admin/translations']) {
      const violations = await scan(page, path);
      if (violations.length) found[`en ${path}`] = violations;
    }
    expect(found).toEqual({});
  } finally {
    await deleteAdmin(owner.id);
  }
});
