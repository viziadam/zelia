import { expect, test } from '@playwright/test';

test.describe('browser language suggestion', () => {
  test.use({ locale: 'hu-HU' });

  test('is offered over the top bar without moving the page, and can be dismissed', async ({
    page,
  }) => {
    await page.goto('/genti');
    const main = page.locator('main#content');
    const before = (await main.boundingBox())!.y;
    const bar = page.getByText('Magyarul is elérhető');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    // the suggestion must not push the content down (CLS)
    expect(Math.abs((await main.boundingBox())!.y - before)).toBeLessThan(1);

    await expect(async () => {
      await page.getByRole('button', { name: 'Bezárás' }).click({ timeout: 2000 });
      await expect(bar).toBeHidden({ timeout: 2000 });
    }).toPass();
  });
});

test.describe('Romanian browser', () => {
  test.use({ locale: 'ro-RO' });
  test('gets no suggestion', async ({ page }) => {
    await page.goto('/genti');
    await expect(page.locator('main#content')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText('Magyarul is elérhető')).toHaveCount(0);
  });
});
