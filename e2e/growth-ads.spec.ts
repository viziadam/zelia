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

test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000); // the first request of each admin page compiles it in the dev server

test('Ads: AI proposal → edit with limit check → owner approval → paused export', async ({
  page,
}) => {
  const started = new Date();
  const cat = await db.query(
    `SELECT c.id, t.name FROM "Category" c
       JOIN "CategoryTranslation" t ON t."categoryId" = c.id AND t.locale = 'ro'
       JOIN "ProductCategory" pc ON pc."categoryId" = c.id
       JOIN "Product" p ON p.id = pc."productId" AND p.status = 'ACTIVE'
      WHERE c.enabled AND c.key = 'cabin-luggage'
      ORDER BY t.name LIMIT 1`,
  );
  expect(cat.rows, 'the demo catalog has a category with an active product').toHaveLength(1);
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/ads', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('ads-generate-form')).toBeVisible({ timeout: 30_000 });

    // 1. a Search proposal from the (mock) AI, tied to one category
    await expect(async () => {
      await page.getByLabel(cat.rows[0].name, { exact: true }).check({ timeout: 2000 });
      await page.getByTestId('ads-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-proposal').first()).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    const card = page.getByTestId('ads-proposal').first();
    await expect(card).toHaveAttribute('data-status', 'draft');
    await expect(card.getByTestId('ads-issues')).toHaveCount(0);
    // nothing is exported or approved yet
    const fresh = await db.query(
      `SELECT id, status, "approvedBy", structure FROM "AdProposal" WHERE "createdAt" >= $1 ORDER BY "createdAt" DESC`,
      [started],
    );
    expect(fresh.rows.length).toBeGreaterThan(0);
    const id = fresh.rows[0].id as string;
    expect(fresh.rows[0].status).toBe('draft');
    expect(fresh.rows[0].structure.kind).toBe('google_search');
    expect(fresh.rows[0].structure.groups[0].headlines.length).toBeGreaterThanOrEqual(3);
    expect(fresh.rows[0].structure.groups[0].finalUrl, 'links carry the Google UTM tags').toContain(
      'utm_medium=cpc',
    );
    const early = await page.request.get(`/api/admin/growth/ads/${id}/export`);
    expect(early.status(), 'a draft cannot be exported').toBe(409);

    // 2. a too long headline is reported and blocks the approval
    await page.goto(`/admin/growth/ads/${id}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('ads-edit-form')).toBeVisible({ timeout: 30_000 });
    const tooLong = 'X'.repeat(31);
    await expect(async () => {
      await page.locator('textarea[name="g0.headlines"]').fill(`${tooLong}\nMásodik\nHarmadik`);
      await page
        .getByTestId('ads-edit-form')
        .getByRole('button', { name: 'Mentés' })
        .click({ timeout: 2000 });
      await expect(page.getByTestId('ads-issues').first()).toContainText(
        'hosszabb 30 karakternél',
        {
          timeout: 5000,
        },
      );
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId('ads-approve').click({ timeout: 2000 });
      await expect(
        page.getByRole('status').filter({ hasText: 'nyitott hibái' }).first(),
      ).toBeVisible({
        timeout: 3000,
      });
    }).toPass({ timeout: 30_000 });
    expect(
      (await db.query(`SELECT status FROM "AdProposal" WHERE id = $1`, [id])).rows[0].status,
    ).toBe('draft');

    // 3. fixed: approve, then the file and the blocks appear
    await expect(async () => {
      await page
        .locator('textarea[name="g0.headlines"]')
        .fill('Első főcím\nMásodik főcím\nHarmadik főcím\nNegyedik főcím');
      await page
        .getByTestId('ads-edit-form')
        .getByRole('button', { name: 'Mentés' })
        .click({ timeout: 2000 });
      await expect(page.getByTestId('ads-issues')).toHaveCount(0, { timeout: 5000 });
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId('ads-approve').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-export')).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('ads-status').first()).toHaveText('Jóváhagyva');
    await expect(page.getByTestId('ads-copy-block').first()).toBeVisible();

    const file = await page.request.get(`/api/admin/growth/ads/${id}/export`);
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toContain('text/csv');
    expect(file.headers()['content-disposition']).toContain('google-ads-editor.csv');
    const csv = await file.text();
    expect(csv).toContain('Első főcím');
    expect(csv).toContain('Paused');
    expect(csv, 'nothing in the file is switched on').not.toMatch(/,(Enabled|Active)(,|\r)/i);

    const audit = await db.query(
      `SELECT action, count(*)::int AS n FROM "AuditLog" WHERE "entityType" = 'AdProposal' AND "entityId" = $1 GROUP BY action`,
      [id],
    );
    const by = Object.fromEntries(audit.rows.map((r) => [r.action, r.n]));
    expect(by['ad_proposal.approve']).toBe(1);
    expect(by['ad_proposal.export']).toBe(1);
  } finally {
    await db.query(`DELETE FROM "AuditLog" WHERE "entityType" = 'AdProposal'`);
    await db.query(`DELETE FROM "AdProposal" WHERE "createdAt" >= $1`, [started]);
    await deleteAdmin(owner.id);
  }
});

test('Ads: a Meta proposal has copy blocks and no import file', async ({ page }) => {
  const started = new Date();
  const cat = await db.query(
    `SELECT t.name FROM "Category" c
       JOIN "CategoryTranslation" t ON t."categoryId" = c.id AND t.locale = 'ro'
       JOIN "ProductCategory" pc ON pc."categoryId" = c.id
       JOIN "Product" p ON p.id = pc."productId" AND p.status = 'ACTIVE'
      WHERE c.enabled AND c.key = 'cabin-luggage'
      ORDER BY t.name LIMIT 1`,
  );
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/ads', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('ads-generate-form')).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await page.locator('select[name="platform"]').selectOption('meta', { timeout: 2000 });
      await page.getByLabel(cat.rows[0].name, { exact: true }).check({ timeout: 2000 });
      await page.getByTestId('ads-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-proposal').first()).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    const row = (
      await db.query(
        `SELECT id, structure FROM "AdProposal" WHERE "createdAt" >= $1 AND platform = 'meta' LIMIT 1`,
        [started],
      )
    ).rows[0];
    expect(row.structure.ads.length).toBeGreaterThan(0);
    expect(row.structure.ads[0].finalUrl).toContain('utm_medium=paid_social');

    await page.goto(`/admin/growth/ads/${row.id}`, { waitUntil: 'domcontentloaded' });
    await expect(async () => {
      await page.getByTestId('ads-approve').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-export')).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('ads-download')).toHaveCount(0);
    await expect(page.getByTestId('ads-copy-block').first()).toBeVisible();
    const file = await page.request.get(`/api/admin/growth/ads/${row.id}/export`);
    expect(file.status(), 'Meta has no import file').toBe(409);
  } finally {
    await db.query(`DELETE FROM "AuditLog" WHERE "entityType" = 'AdProposal'`);
    await db.query(`DELETE FROM "AdProposal" WHERE "createdAt" >= $1`, [started]);
    await deleteAdmin(owner.id);
  }
});
