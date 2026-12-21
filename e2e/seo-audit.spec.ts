import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(240_000);
// Audit runs and their settings are global state: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('an audit of the seed shop completes and lists findings; the settings are validated', async ({
  page,
}) => {
  const admin = await createAdmin('OPERATOR', { enrolled: true });
  const before = (await db.query(`SELECT count(*)::int AS n FROM "SeoAuditRun"`)).rows[0]
    .n as number;
  try {
    await login(page, admin.email, admin.secret);
    await page.goto('/admin/seo');
    await expect(page).toHaveURL(/\/admin\/seo\/audit$/);

    // The page limit has a floor and a ceiling.
    await page.getByLabel('Oldalak száma futásonként').fill('5');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('Az érték a megengedett tartományon kívül van.')).toBeVisible();
    await page.getByLabel('Oldalak száma futásonként').fill('10');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.getByText('A beállítások mentve.')).toBeVisible();

    // Run it: the crawl visits the sitemap pages of this very server.
    await page.getByTestId('audit-run').click();
    await expect(page.getByTestId('audit-last')).toContainText('állapot: kész', {
      timeout: 200_000,
    });
    await expect(page.getByTestId('audit-score')).toContainText('/100');
    await expect(
      page.getByTestId('audit-page-list').or(page.getByText('Nincs találat')),
    ).toBeVisible();

    const run = (
      await db.query<{ status: string; pagesChecked: number; score: number }>(
        `SELECT status, "pagesChecked", score FROM "SeoAuditRun" ORDER BY "startedAt" DESC LIMIT 1`,
      )
    ).rows[0]!;
    expect(run.status).toBe('DONE');
    expect(run.pagesChecked).toBe(10);
    expect(run.score).toBeGreaterThanOrEqual(0);
    expect(run.score).toBeLessThanOrEqual(100);
  } finally {
    await db.query(
      `DELETE FROM "SeoAuditRun" WHERE id IN (SELECT id FROM "SeoAuditRun" ORDER BY "startedAt" DESC LIMIT GREATEST((SELECT count(*) FROM "SeoAuditRun") - $1, 0))`,
      [before],
    );
    await db.query(
      `DELETE FROM "Setting" WHERE key IN ('seo.audit.maxPages', 'seo.audit.enabled')`,
    );
    await deleteAdmin(admin.id);
  }
});

test('the audit pages refuse anonymous visitors', async ({ request }) => {
  const res = await request.get('/admin/seo/audit', { maxRedirects: 0 });
  expect([301, 302, 303, 307, 308]).toContain(res.status());
  expect(res.headers()['location']).toContain('/admin/login');
});
