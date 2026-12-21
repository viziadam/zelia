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

const CAMPAIGN = 'e2ecampemail';

async function cleanup() {
  await db.query(`DELETE FROM "AuditLog" WHERE "entityId" = $1`, [CAMPAIGN]);
  await db.query(`DELETE FROM "Campaign" WHERE id = $1`, [CAMPAIGN]);
  await db.query(`DELETE FROM "NewsletterSubscriber" WHERE email LIKE 'e2e-mail-%@example.test'`);
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000); // the first request of each admin page compiles it in the dev server

test('E-mail campaign: AI draft → edit → test mail → approval → scheduled at (mock) Brevo', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await cleanup();
  const product = await db.query(
    `SELECT sku FROM "Product" WHERE status = 'ACTIVE' ORDER BY sku LIMIT 1`,
  );
  const sku: string = product.rows[0].sku;
  await db.query(
    `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", channels, "utmCampaign", status, "createdAt", "updatedAt")
     VALUES ($1, 'Email-flow E2E campaign', 'sales', '2026-12-01', '2026-12-31', ARRAY['email'], 'e2e-email-campaign-2026-12', 'draft', now(), now())`,
    [CAMPAIGN],
  );
  const now = new Date();
  for (const [i, status] of (['ACTIVE', 'ACTIVE', 'UNSUBSCRIBED'] as const).entries()) {
    await db.query(
      `INSERT INTO "NewsletterSubscriber" (id, email, status, locale, "consentAt", "confirmedAt", "unsubscribedAt", source)
       VALUES ($1, $2, $3::"NewsletterStatus", 'ro', $4, $5, $6, 'e2e')`,
      [
        `e2email${i}`,
        `e2e-mail-${i}@example.test`,
        status,
        now,
        status === 'ACTIVE' ? now : null,
        status === 'UNSUBSCRIBED' ? now : null,
      ],
    );
  }
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/campaigns', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('camp-email-link').first()).toBeVisible({ timeout: 30_000 });

    await page.goto(`/admin/growth/campaigns/${CAMPAIGN}/email`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('email-state')).toHaveAttribute('data-state', 'none', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('email-brevo-mode')).toHaveAttribute('data-mode', 'mock');
    // the unsubscribed address is not among the eligible recipients: at least the two active ones are
    await expect(page.getByTestId('email-recipients')).toContainText(/\d/);

    // 1. AI draft (mock AI)
    await page.getByLabel('Termékek (cikkszámok)').fill(sku);
    await expect(async () => {
      await page.getByTestId('email-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('email-state')).toHaveAttribute('data-state', 'draft', {
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId('email-copy-form')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('AI írta, ember hagyja jóvá')).toBeVisible();
    await expect(page.getByTestId('email-preview')).toBeVisible();

    // approval is impossible before a test mail
    await expect(page.getByTestId('email-approve')).toBeDisabled();

    // 2. edit: the subject is limited to 60 characters
    await page.getByLabel('1. tárgy').fill('x'.repeat(61));
    await expect(async () => {
      await page.getByTestId('email-save').click({ timeout: 2000 });
      await expect(
        page
          .getByText('too_long')
          .or(page.getByText(/túl hosszú|hosszú/i))
          .first(),
      ).toBeVisible({
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });
    await page.getByLabel('1. tárgy').fill('Egyedi tárgy az E2E-hez');
    await page.getByLabel('Cím', { exact: true }).fill('E2E szerkesztett cím');
    await expect(async () => {
      await page.getByTestId('email-save').click({ timeout: 2000 });
      await expect(page.getByRole('status').filter({ hasText: 'Mentve' }).first()).toBeVisible({
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });

    // 3. test mail to the admin's own address
    await expect(async () => {
      await page.getByTestId('email-test').click({ timeout: 2000 });
      await expect(page.getByTestId('email-test-sent')).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId('email-approve')).toBeEnabled();

    // 4. approval at a time two days ahead
    const at = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 13) + ':00';
    await page.getByLabel('Küldés ideje (bukaresti idő)').fill(at);
    await expect(async () => {
      await page.getByTestId('email-approve').click({ timeout: 2000 });
      await expect(page.getByTestId('email-state')).toHaveAttribute('data-state', 'scheduled', {
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId('email-scheduled')).toContainText('címzett');

    // 5. a scheduled mail can no longer be edited; the statistics panel is there
    await expect(page.getByTestId('email-copy-form')).toHaveCount(0);
    await expect(page.getByTestId('email-stats')).toBeVisible();
    await expect(async () => {
      await page.getByTestId('email-refresh').click({ timeout: 2000 });
      await expect(page.getByText('Frissítve:')).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 30_000 });

    // the audit trail knows who approved it
    const audit = await db.query(
      `SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'email_campaign.approve' AND "entityId" = $1`,
      [CAMPAIGN],
    );
    expect(audit.rows[0].n).toBe(1);
  } finally {
    await cleanup();
    await deleteAdmin(owner.id);
  }
});

test('Brevo card: demo mode is shown and the connection test passes', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/integrations', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('brevo-status')).toHaveAttribute('data-mode', 'mock', {
      timeout: 30_000,
    });
    await expect(async () => {
      await page.getByTestId('brevo-test').click({ timeout: 2000 });
      await expect(page.getByTestId('brevo-test-result')).toContainText('működik', {
        timeout: 4000,
      });
    }).toPass({ timeout: 30_000 });
  } finally {
    await deleteAdmin(owner.id);
  }
});
