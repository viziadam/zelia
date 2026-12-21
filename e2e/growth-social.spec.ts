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

const CAMPAIGN = 'e2ecampsocial';
const CAMPAIGN_NAME = 'Social-flow campaign';

async function cleanup() {
  await db.query(`DELETE FROM "SocialPost" WHERE "campaignId" = $1`, [CAMPAIGN]);
  await db.query(`DELETE FROM "AuditLog" WHERE "entityType" = 'SocialPost'`);
  await db.query(`DELETE FROM "Campaign" WHERE id = $1`, [CAMPAIGN]);
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000); // the first request of each admin page compiles it in the dev server

test('Social posts: AI draft with an image → edit → approval → scheduled (nothing published yet)', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await cleanup();
  const product = await db.query(
    `SELECT p.sku FROM "Product" p JOIN "ProductImage" i ON i."productId" = p.id
     WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
  );
  const sku: string = product.rows[0].sku;
  await db.query(
    `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", channels, "utmCampaign", status, "createdAt", "updatedAt")
     VALUES ($1, $2, 'sales', '2026-12-01', '2026-12-31', ARRAY['social_fb','social_ig'], 'e2e-social-2026-12', 'draft', now(), now())`,
    [CAMPAIGN, CAMPAIGN_NAME],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/campaigns', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('camp-social-link').first()).toBeVisible({ timeout: 30_000 });

    await page.goto('/admin/growth/social', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('social-meta-mode')).toHaveAttribute('data-mode', 'mock', {
      timeout: 30_000,
    });

    // 1. drafts for both platforms (mock AI), tied to the campaign
    await expect(async () => {
      await page.getByLabel('Termék azonosítója (SKU)').fill(sku);
      await page.getByLabel('Kampány').selectOption({ label: CAMPAIGN_NAME });
      await page.getByTestId('social-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('social-post')).toHaveCount(2, { timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    const posts = page.getByTestId('social-post');
    for (const p of await posts.all()) await expect(p).toHaveAttribute('data-status', 'draft');
    await expect(posts.first().locator('img')).toBeVisible();

    // 2. a caption over the platform limit is refused, a proper edit is saved
    const first = posts.first();
    await first.getByTestId('social-caption').fill('x'.repeat(2300));
    await expect(async () => {
      await first.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(first).toContainText('Túl hosszú', { timeout: 3000 });
    }).toPass({ timeout: 30_000 });
    await first.getByTestId('social-caption').fill('Új tavaszi kollekció, nézd meg! #utazas');
    await expect(async () => {
      await first.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(page.getByRole('status').filter({ hasText: 'mentve' }).first()).toBeVisible({
        timeout: 3000,
      });
    }).toPass({ timeout: 30_000 });

    // 3. the owner approves with the proposed time: the post is scheduled, not published
    await expect(async () => {
      await first.getByTestId('social-approve').click({ timeout: 2000 });
      await expect(first).toHaveAttribute('data-status', 'scheduled', { timeout: 5000 });
    }).toPass({ timeout: 60_000 });
    const rows = await db.query(
      `SELECT status, "approvedBy", "publishedAt", "externalId" FROM "SocialPost" WHERE "campaignId" = $1 ORDER BY status`,
      [CAMPAIGN],
    );
    expect(rows.rows.map((r) => r.status).sort()).toEqual(['draft', 'scheduled']);
    const scheduled = rows.rows.find((r) => r.status === 'scheduled');
    expect(scheduled.approvedBy).toBe(owner.id);
    expect(scheduled.publishedAt).toBeNull();
    expect(scheduled.externalId).toBeNull();
    const audit = await db.query(
      `SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'social_post.approve'`,
    );
    expect(audit.rows[0].n).toBeGreaterThan(0);

    // 4. the Meta connection test on the Integrations page passes against the mock
    await page.goto('/admin/integrations', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('meta-status')).toHaveAttribute('data-mode', 'mock', {
      timeout: 30_000,
    });
    await expect(async () => {
      await page.getByTestId('meta-test').click({ timeout: 2000 });
      await expect(page.getByTestId('meta-test-result')).toContainText('működik', {
        timeout: 3000,
      });
    }).toPass({ timeout: 30_000 });
  } finally {
    await cleanup();
    await deleteAdmin(owner.id);
  }
});
