import { expect, test } from '@playwright/test';

test('dev UI catalog renders without console errors and Romanian diacritics', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/dev/ui');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Komponensek');
  await expect(page.getByText('Coșul tău este gol')).toBeVisible();
  // Accordion toggles aria-expanded
  const trigger = page.getByRole('button', { name: 'Descriere' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  // Sheet opens as a modal dialog
  await page.getByRole('button', { name: 'Filtre (2)' }).click();
  await expect(page.getByRole('dialog', { name: 'Filtre' })).toBeVisible();
  expect(errors).toEqual([]);
});
