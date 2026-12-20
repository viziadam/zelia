import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import enMessages from '../messages/admin/en.json';

const RUN = Date.now().toString(36);
const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(180_000);

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('the translations view lists what is missing per type and links to the editor', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const banner = await db.query<{ id: string }>(
    `INSERT INTO "Banner" (id, position, enabled) VALUES ($1, 99, false) RETURNING id`,
    [`trl-${RUN}`],
  );
  const bannerId = banner.rows[0]!.id;
  await db.query(
    `INSERT INTO "BannerTranslation" ("bannerId", locale, title) VALUES ($1, 'ro', $2)`,
    [bannerId, `Doar română ${RUN}`],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/translations?type=banners');
    await expect(page.getByRole('heading', { level: 1, name: 'Fordítások' })).toBeVisible();

    const row = page.getByRole('row', { name: new RegExp(`Doar română ${RUN}`) });
    await expect(row).toBeVisible();
    await expect(row.locator('[data-locale="ro"]')).toHaveAttribute('data-missing', 'false');
    await expect(row.locator('[data-locale="hu"]')).toHaveAttribute('data-missing', 'true');
    await expect(row.locator('[data-locale="en"]')).toHaveAttribute('data-missing', 'true');
    await expect(page.getByTestId('count-banners')).toBeVisible();

    // the incomplete-only filter keeps the row; the editor link opens the banner form
    await page.getByRole('link', { name: 'Csak a hiányosak' }).click();
    await expect(page).toHaveURL(/missing=1/);
    await expect(row).toBeVisible();
    await row.getByRole('link', { name: 'Szerkesztés' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/homepage/banners/${bannerId}$`));

    // the other types are reachable from the tabs
    await page.goto('/admin/translations');
    await page
      .getByRole('navigation', { name: 'Fordítási típusok' })
      .getByRole('link', { name: /^Kategóriák/ })
      .click();
    await expect(page).toHaveURL(/type=categories/);
    await expect(page.getByTestId('translations-summary')).toContainText('hiányos');
  } finally {
    await db.query(`DELETE FROM "Banner" WHERE id = $1`, [bannerId]);
    await deleteAdmin(owner.id);
  }
});

test('the admin is fully usable in English: no page shows a raw message key', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.getByRole('button', { name: 'Felhasználói menü' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    const nav = page.getByRole('navigation', { name: 'Admin main menu' });
    await expect(nav.getByRole('link', { name: 'Orders' })).toBeVisible();

    const hrefs = await nav
      .getByRole('link')
      .evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href')!));
    expect(hrefs).toContain('/admin/translations');

    // without the language cookie (new browser) the saved setting applies to the shell too
    await page.context().clearCookies({ name: 'ADMIN_LOCALE' });
    await page.goto('/admin');
    await expect(nav.getByRole('link', { name: 'Orders' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const extra = [
      ...['store', 'vat', 'shipping', 'returns', 'pricing', 'cabin', 'email', 'backup'].map(
        (t) => `/admin/settings/${t}`,
      ),
      ...['sales', 'margin', 'epr', 'loyalty', 'coupons', 'tax'].map(
        (t) => `/admin/reports?tab=${t}`,
      ),
      '/admin/translations?type=products',
      '/admin/content/pages',
      '/admin/content/emails',
      '/admin/content/emails/order_confirmation',
      '/admin/content/texts?ns=footer',
      '/admin/homepage/topbar',
      '/admin/products/new',
      '/admin/categories/new',
    ];

    // a raw key looks like `namespace.some.key` where the namespace is one of the message groups
    const namespaces = Object.keys(enMessages).join('|');
    const rawKey = new RegExp(`(?<![\\w@/.-])(?:${namespaces})\\.[a-zA-Z][\\w]*(?:\\.[\\w]+)*`);
    for (const href of new Set([...hrefs, ...extra])) {
      await page.goto(href);
      await expect(page.locator('main, [role="main"], body').first()).toBeVisible();
      const text = await page.locator('body').innerText();
      expect(text.match(rawKey)?.[0], `raw message key on ${href}`).toBeUndefined();
      // Hungarian chrome would show up in the shell labels
      expect(text, `Hungarian shell text on ${href}`).not.toContain('Felhasználói menü');
    }
  } finally {
    await deleteAdmin(owner.id);
  }
});
