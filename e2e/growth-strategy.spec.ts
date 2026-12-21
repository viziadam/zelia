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

const MONTH = '2031-05';

async function cleanup() {
  await db.query(
    `DELETE FROM "ContentDraft" WHERE "planId" IN (SELECT id FROM "MarketingPlan" WHERE month = $1)`,
    [MONTH],
  );
  await db.query(
    `DELETE FROM "Campaign" WHERE "planId" IN (SELECT id FROM "MarketingPlan" WHERE month = $1)`,
    [MONTH],
  );
  await db.query(`DELETE FROM "MarketingPlan" WHERE month = $1`, [MONTH]);
  await db.query(`DELETE FROM "AuditLog" WHERE "entityType" = 'MarketingPlan'`);
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000); // the first request of each admin page compiles it in the dev server

test('Monthly strategy: AI plan → edit → approval → draft campaigns and content ideas', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await cleanup();
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/strategy', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('plan-generate-form')).toBeVisible({ timeout: 30_000 });

    // 1. a plan from the (mock) AI
    await expect(async () => {
      await page.getByLabel('Hónap', { exact: true }).fill(MONTH);
      await page.getByLabel('Marketing-keret (RON, nem kötelező)').fill('800');
      await page.getByTestId('plan-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('plan').first()).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    const plan = page.getByTestId('plan').first();
    await expect(plan).toHaveAttribute('data-status', 'draft');
    await expect(plan.getByTestId('plan-budget')).toContainText('800');
    // nothing exists yet
    const before = await db.query(
      `SELECT count(*)::int AS n FROM "Campaign" WHERE "planId" IN (SELECT id FROM "MarketingPlan" WHERE month = $1)`,
      [MONTH],
    );
    expect(before.rows[0].n).toBe(0);

    // 2. edit: drop the first idea and rename the second
    await expect(async () => {
      await plan.getByTestId('plan-edit-form').getByRole('checkbox').first().uncheck();
      await plan.getByLabel('Név').nth(1).fill('Kézzel átnevezett kampány');
      await plan
        .getByTestId('plan-edit-form')
        .getByRole('button', { name: 'Mentés' })
        .click({ timeout: 2000 });
      await expect(page.getByRole('status').filter({ hasText: 'mentve' }).first()).toBeVisible({
        timeout: 3000,
      });
    }).toPass({ timeout: 30_000 });

    // 3. the owner approves: campaigns (drafts, linked to the plan) and content ideas appear
    await expect(async () => {
      await plan.getByTestId('plan-approve').click({ timeout: 2000 });
      await expect(plan).toHaveAttribute('data-status', 'approved', { timeout: 5000 });
    }).toPass({ timeout: 60_000 });
    await expect(plan.getByTestId('plan-made')).toContainText('4');
    const camps = await db.query(
      `SELECT name, status, "utmCampaign" FROM "Campaign" WHERE "planId" IN (SELECT id FROM "MarketingPlan" WHERE month = $1) ORDER BY "startAt"`,
      [MONTH],
    );
    expect(camps.rows).toHaveLength(4);
    expect(camps.rows.every((c) => c.status === 'draft')).toBe(true);
    expect(camps.rows.map((c) => c.name)).toContain('Kézzel átnevezett kampány');
    expect(camps.rows.every((c) => c.utmCampaign.endsWith('-2031-05'))).toBe(true);
    const ideas = await db.query(
      `SELECT count(*)::int AS n FROM "ContentDraft" WHERE "planId" IN (SELECT id FROM "MarketingPlan" WHERE month = $1) AND status = 'idea'`,
      [MONTH],
    );
    expect(ideas.rows[0].n).toBeGreaterThan(4);
    const audit = await db.query(
      `SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'marketing_plan.approve'`,
    );
    expect(audit.rows[0].n).toBe(1);
  } finally {
    await cleanup();
    await deleteAdmin(owner.id);
  }
});
