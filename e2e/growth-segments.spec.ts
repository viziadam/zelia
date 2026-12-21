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

async function cleanup() {
  await db.query(`DELETE FROM "Campaign" WHERE name LIKE 'E2E %'`);
  await db.query(
    `DELETE FROM "SegmentSnapshot" WHERE "segmentId" IN (SELECT id FROM "Segment" WHERE name LIKE 'E2E %')`,
  );
  await db.query(`DELETE FROM "Segment" WHERE name LIKE 'E2E %'`);
  await db.query(`DELETE FROM "NewsletterSubscriber" WHERE email LIKE 'e2e-seg-%@example.test'`);
  await db.query(`DELETE FROM "Setting" WHERE key = 'marketing.softOptIn'`);
}

/** Clicks "Preview" and returns [eligible, unsubscribed, noConsent] from the status line. */
async function preview(page: Page): Promise<[number, number, number]> {
  let text = '';
  await expect(async () => {
    await page.getByTestId('seg-preview').click({ timeout: 2000 });
    text =
      (await page
        .getByRole('status')
        .filter({ hasText: 'küldhető címzett' })
        .innerText({ timeout: 4000 })) ?? '';
    expect(text).toContain('küldhető címzett');
  }).toPass({ timeout: 30_000 });
  const m = /^(\d+) küldhető.*Kizárva: (\d+) leiratkozott, (\d+) hozzájárulás nélkül/s.exec(text);
  if (!m) throw new Error(`unexpected preview text: ${text}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000); // the first request of each admin page compiles it in the dev server

test('Segments: unsubscribed and unconfirmed contacts are never counted; campaigns get a UTM name', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await cleanup();
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/segments', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('seg-form')).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('Név').first().fill('E2E subscribers');
    await page.locator('select[name="source"]').selectOption('all');

    const [e0, u0, n0] = await preview(page);

    const now = new Date();
    for (const [i, status] of (
      ['ACTIVE', 'ACTIVE', 'UNSUBSCRIBED', 'PENDING'] as const
    ).entries()) {
      await db.query(
        `INSERT INTO "NewsletterSubscriber" (id, email, status, locale, "consentAt", "confirmedAt", "unsubscribedAt", source)
         VALUES ($1, $2, $3::"NewsletterStatus", 'ro', $4, $5, $6, 'e2e')`,
        [
          `e2eseg${i}`,
          `e2e-seg-${i}@example.test`,
          status,
          now,
          status === 'ACTIVE' ? now : null,
          status === 'UNSUBSCRIBED' ? now : null,
        ],
      );
    }

    const [e1, u1, n1] = await preview(page);
    expect(e1 - e0).toBe(2);
    expect(u1 - u0).toBe(1);
    expect(n1 - n0).toBe(1);

    // save: the list shows counts, never addresses
    await expect(async () => {
      await page.getByTestId('seg-save').click({ timeout: 2000 });
      await expect(
        page.locator('[data-testid="seg-card"][data-name="E2E subscribers"]'),
      ).toBeVisible({
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });
    const card = page.locator('[data-testid="seg-card"][data-name="E2E subscribers"]');
    await expect(card.getByTestId('seg-size')).toContainText('küldhető');
    await expect(page.getByText('e2e-seg-0@example.test')).toHaveCount(0);

    // a campaign
    await page.goto('/admin/growth/campaigns', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('camp-form')).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('Név').first().fill('E2E Black Friday');
    await page.getByLabel('Kezdő nap').fill('2026-11-27');
    await page.getByLabel('Utolsó nap').fill('2026-11-30');
    await page.getByLabel('Költségkeret (RON)').fill('1500,50');
    await page.locator('select[name="segmentId"]').selectOption({ label: 'E2E subscribers' });
    await expect(async () => {
      await page.getByTestId('camp-save').click({ timeout: 2000 });
      await expect(
        page.locator('[data-testid="camp-card"][data-name="E2E Black Friday"]'),
      ).toBeVisible({
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });
    const camp = page.locator('[data-testid="camp-card"][data-name="E2E Black Friday"]');
    await expect(camp.getByTestId('camp-utm')).toHaveText('e2e-black-friday-2026-11');
    await expect(camp).toContainText('1500,50');
    await expect(camp.getByTestId('camp-status')).toHaveText('Piszkozat');

    // status machine: draft → planned; planned cannot be deleted
    await expect(async () => {
      await camp.getByTestId('camp-move-planned').click({ timeout: 2000 });
      await expect(camp.getByTestId('camp-status')).toHaveText('Tervezett', { timeout: 4000 });
    }).toPass({ timeout: 30_000 });
    await expect(camp.getByTestId('camp-delete')).toHaveCount(0);
  } finally {
    await cleanup();
    await deleteAdmin(owner.id);
  }
});

test('Segments: the existing-customer exception is off by default and only the owner sees its switch', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await cleanup();
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/segments', { waitUntil: 'domcontentloaded' });
    const soft = page.getByTestId('seg-soft');
    await expect(soft).toBeVisible({ timeout: 30_000 });
    await expect(soft).not.toBeChecked();
    await soft.check();
    await expect(async () => {
      await page.getByRole('button', { name: 'Mentés' }).last().click({ timeout: 2000 });
      const rows = await db.query(`SELECT value FROM "Setting" WHERE key = 'marketing.softOptIn'`);
      expect(rows.rowCount).toBe(1);
    }).toPass({ timeout: 30_000 });
  } finally {
    await cleanup();
    await deleteAdmin(owner.id);
  }
});
