import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Quick accessibility round on the main pages (S1.18): no critical or serious axe violations.
test.setTimeout(120_000);

const BAG = '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg';

async function scan(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  // The consent banner is part of the first visit: scan with it open, the way a visitor sees it.
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  return result.violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => ({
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
];

for (const [name, path] of PAGES) {
  test(`no critical or serious axe violations: ${name}`, async ({ page }) => {
    expect(await scan(page, path)).toEqual([]);
  });
}

test('no critical or serious axe violations: checkout with a product in the cart', async ({
  page,
}) => {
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
