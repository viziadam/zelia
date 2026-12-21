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

const TOPIC = 'Factory guide about cabin bags';

async function cleanup() {
  const g = await db.query(
    `SELECT substring("entityRef" from 7) AS gid FROM "ContentDraft" WHERE title LIKE $1 AND "entityRef" LIKE 'guide:%'`,
    [`${TOPIC}%`],
  );
  await db.query(`DELETE FROM "ContentDraft" WHERE title LIKE $1`, [`${TOPIC}%`]);
  for (const r of g.rows) if (r.gid) await db.query(`DELETE FROM "Guide" WHERE id = $1`, [r.gid]);
  await db.query(
    `DELETE FROM "AuditLog" WHERE "entityType" IN ('ContentDraft','Guide') AND action LIKE 'content.%'`,
  );
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000); // the first request of each admin page compiles it in the dev server

test('Content factory: wizard → AI draft (mock) → edit → comment → approve → schedule → calendar drag', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await cleanup();
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/content', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('content-wizard')).toBeVisible({ timeout: 30_000 });

    // 1. the wizard: topic + points → a draft written (mock) straight away
    await expect(async () => {
      await page.getByLabel('Téma / cím').fill(TOPIC);
      await page.getByLabel(/Pontok, amiket érintsen/).fill('Dimensions\nWeight');
      await page.getByTestId('content-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('content-item').filter({ hasText: TOPIC }).first()).toBeVisible(
        { timeout: 10_000 },
      );
    }).toPass({ timeout: 60_000 });
    const item = page.getByTestId('content-item').filter({ hasText: TOPIC }).first();
    await expect(item).toHaveAttribute('data-status', 'draft');
    await expect(item).toContainText('AI írta');

    // 2. the editor: edit the title, comment, see the versions
    await item.getByRole('link', { name: TOPIC }).click();
    await expect(page.getByTestId('content-body-form')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('content-clean')).toBeVisible();
    await expect(async () => {
      await page.getByLabel('Cím', { exact: true }).fill(`${TOPIC} (edited)`);
      await page
        .getByTestId('content-body-form')
        .getByRole('button', { name: 'Mentés' })
        .click({ timeout: 2000 });
      await expect(page.getByTestId('content-versions').locator('li')).toHaveCount(2, {
        timeout: 5000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await page.getByLabel('Megjegyzés', { exact: true }).fill('Szép lett, mehet.');
      await page.getByTestId('content-comment-form').getByRole('button').click({ timeout: 2000 });
      await expect(page.getByTestId('content-comments')).toContainText('Szép lett, mehet.', {
        timeout: 5000,
      });
    }).toPass({ timeout: 30_000 });

    // 3. approval files an unpublished guide and records the approver
    await expect(async () => {
      await page.getByTestId('content-approve').click({ timeout: 2000 });
      await expect(page.getByTestId('content-status')).toHaveAttribute('data-status', 'approved', {
        timeout: 5000,
      });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('content-approved-by')).toContainText('Jóváhagyta');
    const draft = await db.query(
      `SELECT id, "approvedBy", "entityRef", "aiGenerated" FROM "ContentDraft" WHERE title LIKE $1`,
      [`${TOPIC}%`],
    );
    expect(draft.rows[0].approvedBy).toBe(owner.id);
    expect(draft.rows[0].aiGenerated).toBe(true);
    const guideId = String(draft.rows[0].entityRef).slice(6);
    const guide = await db.query(`SELECT published, "aiGenerated" FROM "Guide" WHERE id = $1`, [
      guideId,
    ]);
    expect(guide.rows[0]).toMatchObject({ published: false, aiGenerated: true });

    // 4. the owner schedules the publication day; nothing is public yet
    await expect(async () => {
      await page.getByTestId('content-schedule').click({ timeout: 2000 });
      await expect(page.getByTestId('content-status')).toHaveAttribute('data-status', 'scheduled', {
        timeout: 5000,
      });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('content-scheduled')).toBeVisible();
    const after = await db.query(`SELECT published FROM "Guide" WHERE id = $1`, [guideId]);
    expect(after.rows[0].published).toBe(false);

    // 5. calendar: drag the item to another day of the month
    await page.goto('/admin/growth/content?view=calendar', { waitUntil: 'domcontentloaded' });
    const chip = page.getByTestId('cal-item').filter({ hasText: TOPIC }).first();
    await expect(chip).toBeVisible({ timeout: 30_000 });
    const planned = await db.query(
      `SELECT "plannedOn"::text AS d FROM "ContentDraft" WHERE title LIKE $1`,
      [`${TOPIC}%`],
    );
    const from: string = planned.rows[0].d;
    const target = new Date(`${from}T00:00:00Z`);
    target.setUTCDate(target.getUTCDate() + 2);
    const to = target.toISOString().slice(0, 10);
    await expect(async () => {
      const cell = page.getByTestId(`cal-day-${to}`);
      await expect(cell).toBeVisible({ timeout: 2000 });
      await chip.dragTo(cell, { timeout: 5000 });
      const moved = await db.query(
        `SELECT "plannedOn"::text AS d FROM "ContentDraft" WHERE title LIKE $1`,
        [`${TOPIC}%`],
      );
      expect(moved.rows[0].d).toBe(to);
    }).toPass({ timeout: 30_000 });
  } finally {
    await cleanup();
    await deleteAdmin(owner.id);
  }
});
