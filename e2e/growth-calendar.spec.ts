import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

test('Marketing calendar: the Orthodox Easter of 2026 is in April, an own event can be added and deleted', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const name = `E2E launch ${Date.now()}`;
  await db.query(`DELETE FROM "CalendarEvent" WHERE names->>'ro' LIKE 'E2E launch%'`);
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/calendar?month=2026-04', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('cal-grid')).toBeVisible({ timeout: 30_000 });
    const easter = page.locator('[data-testid="cal-grid"] td[data-day="2026-04-12"]');
    await expect(easter.locator('[data-key="easter"]')).toContainText('Ortodox húsvét');
    await expect(
      page.locator('[data-testid="cal-grid"] td[data-day="2026-04-05"] [data-key="palm_sunday"]'),
    ).toBeVisible();
    // Hungarian holidays are off by default
    await expect(page.locator('[data-key="hu_easter"]')).toHaveCount(0);

    // a new own event
    await page.getByTestId('cal-add-open').click();
    await page.getByLabel('Megnevezés').fill(name);
    await page.getByLabel('Kezdő nap').fill('2026-04-20');
    await expect(async () => {
      await page.getByTestId('cal-add').click({ timeout: 2000 });
      await expect(
        page.locator('td[data-day="2026-04-20"] [data-kind="own"]', { hasText: name }),
      ).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 30_000 });

    // and deleted again
    await expect(async () => {
      await page
        .locator('td[data-day="2026-04-20"] [data-kind="own"]', { hasText: name })
        .getByTestId('cal-delete')
        .click({ timeout: 2000 });
      await expect(page.locator('[data-kind="own"]', { hasText: name })).toHaveCount(0, {
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });

    // the week view lists the same day
    await page.goto('/admin/growth/calendar?view=week&day=2026-04-12', {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.getByTestId('cal-week').locator('[data-key="easter"]')).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await db.query(`DELETE FROM "CalendarEvent" WHERE names->>'ro' LIKE 'E2E launch%'`);
    await deleteAdmin(owner.id);
  }
});
