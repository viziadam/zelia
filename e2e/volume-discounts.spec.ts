import { expect, test } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

const TROLLEY = '/p/troler-polipropilena-albastru-s-ppb088-alb-s'; // 349,99 lei

test('the owner edits the tiers; the product page shows the table and the cart the next tier', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const before = await db.query(
    `SELECT "minCartBani", "percentBps", enabled FROM "VolumeDiscountTier" ORDER BY "minCartBani"`,
  );
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/admin/volume-discounts');
    await expect(page.getByTestId('tier-row')).toHaveCount(3);
    // A threshold no other test reaches, so parallel specs keep their cart totals.
    const first = page.getByTestId('tier-row').first();
    await first.getByLabel('Kosárérték innen (lej)').fill('2000');
    await first.getByLabel('Kedvezmény (%)').fill('7');
    await first.getByLabel('Bekapcsolva').check();
    // saving the same table twice is harmless, so the click may be repeated until the message shows
    await clickUntil(
      page.getByRole('button', { name: 'Mentés' }),
      page.getByRole('status').filter({ hasText: 'mentve' }),
      15_000,
    );
    const saved = await db.query(
      `SELECT "minCartBani", "percentBps", enabled FROM "VolumeDiscountTier" WHERE enabled`,
    );
    expect(saved.rows).toEqual([{ minCartBani: 200_000, percentBps: 700, enabled: true }]);

    await page.goto(TROLLEY);
    const bands = page.getByTestId('volume-bands');
    await expect(bands).toBeVisible();
    await expect(bands).toContainText('−7%');

    const add = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
    await expect(async () => {
      await add.click();
      await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
        timeout: 2000,
      });
    }).toPass();
    await page.goto('/cos');
    await expect(page.getByTestId('cart-volume-next')).toContainText('7% reducere');
    await expect(page.getByTestId('cart-volume-next')).toContainText('1.650,01 lei');
    await expect(page.getByTestId('cart-volume-line')).toHaveCount(0);
  } finally {
    await db.query(`DELETE FROM "VolumeDiscountTier"`);
    for (const t of before.rows)
      await db.query(
        `INSERT INTO "VolumeDiscountTier" (id, "minCartBani", "percentBps", enabled) VALUES (gen_random_uuid()::text, $1, $2, $3)`,
        [t.minCartBani, t.percentBps, t.enabled],
      );
    await deleteAdmin(owner.id);
  }
});
