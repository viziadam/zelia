import { expect, test, type Page } from '@playwright/test';
import { clickUntil } from './support/hydration';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);
// The Google connection is one global row: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

const CLIENT_ID = 'e2e-client-id-123456.apps.googleusercontent.com';
const CLIENT_SECRET = 'e2e-super-secret-value';

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  // The first requests compile the pages in the dev server: allow for it.
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

const status = (page: Page) => page.getByTestId('google-status');

test.beforeAll(async () => {
  await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'GOOGLE'`);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'GOOGLE'`);
});

test('the owner connects Google (mock), picks the sources and sees "connection OK"', async ({
  page,
}) => {
  const admin = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, admin.email, admin.secret);
    await page.goto('/admin/integrations');
    await expect(status(page)).toHaveAttribute('data-status', 'no_client', { timeout: 30_000 });
    await expect(page.getByTestId('google-connect')).toBeDisabled();
    await expect(page.getByTestId('google-redirect')).toContainText('/api/google/callback');

    // The client secret is required the first time.
    await page.getByLabel('OAuth-kliens azonosító').fill(CLIENT_ID);
    const clientSave = page
      .getByRole('form', { name: 'Google OAuth-kliens' })
      .getByRole('button', { name: 'Mentés' });
    await clickUntil(clientSave, page.getByText('Kötelező.').first());

    await page.getByLabel('OAuth-kliens titok').fill(CLIENT_SECRET);
    await clickUntil(
      clientSave,
      status(page).and(page.locator('[data-status="disconnected"]')),
      5000,
    );

    // Connect: the mock sends the browser straight back through the callback.
    await expect(async () => {
      await page.getByTestId('google-connect').click({ timeout: 2000 });
      await expect(page).toHaveURL(/\/admin\/integrations\?google=connected/, { timeout: 3000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId('google-result')).toContainText('összekapcsolva');
    await expect(status(page)).toHaveAttribute('data-status', 'needs_selection');
    await expect(status(page)).toContainText('owner@example.test');

    // Choose the sources from the lists Google returned.
    await page.getByLabel('Search Console-oldal').selectOption('sc-domain:zellia.ro');
    await page.getByLabel('GA4-property').selectOption('123456789');
    await page.getByLabel('Merchant Center-fiók').selectOption('555000111');
    await clickUntil(
      page
        .getByRole('form', { name: 'Kiválasztott források' })
        .getByRole('button', { name: 'Mentés' }),
      page.locator('[data-testid="google-status"][data-status="ready"]'),
      5000,
    );
    await expect(status(page)).toContainText('Kapcsolat rendben');

    await clickUntil(
      page.getByTestId('google-test'),
      page.getByTestId('google-result').filter({ hasText: 'A kapcsolat rendben van.' }),
      5000,
    );
    await expect(page.getByTestId('google-last-test')).toContainText('sikeres');

    // No secret is ever rendered, stored in clear text or written to the audit log.
    expect(await page.content()).not.toContain(CLIENT_SECRET);
    const row = (
      await db.query<{ enc: string; config: unknown }>(
        `SELECT "encryptedCredentials" AS enc, config FROM "IntegrationConnection" WHERE type = 'GOOGLE'`,
      )
    ).rows[0]!;
    expect(row.enc).toMatch(/^v1\./);
    for (const secret of [CLIENT_SECRET, 'mock-refresh-token', 'mock-access'])
      expect(row.enc + JSON.stringify(row.config)).not.toContain(secret);
    const audit = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM "AuditLog" WHERE "adminUserId" = $1 AND action LIKE 'integration.google.%'`,
      [admin.id],
    );
    expect(audit.rows[0]!.n).toBeGreaterThanOrEqual(3);
    const leaked = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM "AuditLog" WHERE (before::text || after::text) LIKE '%' || $1 || '%'`,
      [CLIENT_SECRET],
    );
    expect(leaked.rows[0]!.n).toBe(0);

    // Disconnecting forgets the grant but keeps the client for a one-click reconnect.
    await clickUntil(
      page.getByTestId('google-disconnect'),
      page.locator('[data-testid="google-status"][data-status="disconnected"]'),
      5000,
    );
  } finally {
    await deleteAdmin(admin.id);
  }
});

test('a callback with a bad or foreign state is refused, and anonymous visitors cannot use it', async ({
  page,
  request,
}) => {
  const admin = await createAdmin('OWNER', { enrolled: true });
  try {
    const anon = await request.get('/api/google/callback?code=mock-code&state=x', {
      maxRedirects: 0,
    });
    expect([301, 302, 303, 307, 308]).toContain(anon.status());
    expect(anon.headers()['location']).toContain('/admin/login');

    await login(page, admin.email, admin.secret);
    await page.goto('/api/google/callback?code=mock-code&state=forged.token');
    await expect(page).toHaveURL(/google=state/, { timeout: 30_000 });
    await expect(page.getByTestId('google-result')).toContainText('lejárt vagy nem érvényes');

    await page.goto('/api/google/callback?error=access_denied');
    await expect(page).toHaveURL(/google=denied/);
    await expect(page.getByTestId('google-result')).toContainText('megszakítottad');
  } finally {
    await deleteAdmin(admin.id);
  }
});
