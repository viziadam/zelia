import { expect, test } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

const AERO = '/p/rucsac-aero-40-l-impermeabil-negru-aero40-neg';
const WEEKEND = '/p/geanta-sport-weekend-45-l-negru-wknd45-neg';

test('the seeded weekend promotion shows its badge, countdown and old price on the product page', async ({
  page,
}) => {
  await page.goto(WEEKEND);
  await expect(page.getByTestId('sale-countdown')).toBeVisible();
  await expect(page.getByText('Weekend', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('-15%').first()).toBeVisible();
  await expect(page.locator('s, del').first()).toBeVisible();
});

test('the owner creates a promotion that applies right away, then deletes it and the price goes back', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const name = `E2E promo ${Date.now()}`;
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto(AERO);
    await expect(page.getByTestId('sale-countdown')).toHaveCount(0);

    await page.goto('/admin/promotions/new');
    await page.getByLabel('Név (RO)').fill(name);
    await page.getByLabel('Jelvény (RO)').fill('E2E-Sale');
    await page.getByLabel('Kedvezmény (%)').fill('20');
    await page.getByLabel('Kezdés (román idő)').fill('2020-01-01T00:00');
    await page.getByLabel('Vége (román idő)').fill('2099-01-01T00:00');
    await page.getByLabel('Cikkszámok').fill('AERO40-NEG');
    // saving redirects to the list; a second click before that only re-submits the same form
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByText(name).first(),
      15_000,
    );
    await expect(page).toHaveURL(/\/admin\/promotions/);
    await expect(page.getByText(name).first()).toBeVisible();
    await expect(page.getByText('Aktív').first()).toBeVisible();

    await page.goto(AERO);
    await expect(page.getByTestId('sale-countdown')).toBeVisible();
    await expect(page.getByText('E2E-Sale').first()).toBeVisible();
    await expect(page.getByText('-20%').first()).toBeVisible();

    page.on('dialog', (d) => void d.accept());
    await page.goto('/admin/promotions');
    const row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button', { name: 'Törlés' }).click({ timeout: 5000 });
    await expect(page.getByText(name)).toHaveCount(0);

    await page.goto(AERO);
    await expect(page.getByTestId('sale-countdown')).toHaveCount(0);
  } finally {
    await db.query(
      `DELETE FROM "Promotion" WHERE id IN (SELECT "promotionId" FROM "PromotionTranslation" WHERE name = $1)`,
      [name],
    );
    await deleteAdmin(owner.id);
  }
});
