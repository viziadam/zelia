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
test.setTimeout(150_000);

const SEARCH = '1001'; // mock Google Ads: running, daily budget 50 RON
const PMAX = '1002'; // mock Google Ads: paused, daily budget 80 RON

async function clean() {
  await db.query(`DELETE FROM "AdOperation"`);
  await db.query(`DELETE FROM "Setting" WHERE key IN ('growth.ads.capBani','growth.ads.stopped')`);
}

const campaign = (page: Page, id: string) =>
  page.locator(`[data-testid="ads-campaign"][data-campaign="${id}"]`);

/** Proposes a change in one campaign's form; retried until the page is hydrated. */
async function propose(
  page: Page,
  id: string,
  kind: string,
  extra: Record<string, string> = {},
  expectOk = true,
) {
  const form = campaign(page, id).getByTestId('ads-propose-form');
  await expect(async () => {
    await form.locator('select[name="kind"]').selectOption(kind, { timeout: 2000 });
    for (const [name, value] of Object.entries(extra))
      await form.locator(`input[name="${name}"]`).fill(value, { timeout: 2000 });
    await form.getByRole('button', { name: 'Javaslat' }).click({ timeout: 2000 });
    await expect(form.getByRole('status')).not.toBeEmpty({ timeout: 10_000 });
  }).toPass({ timeout: 40_000 });
  if (expectOk) await expect(form.getByRole('status')).toHaveText('A beállítások mentve.');
}

test('Ads control: proposals wait for the owner, nothing runs without approval, caps and stop hold', async ({
  page,
}) => {
  await clean();
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/ads/control', { waitUntil: 'domcontentloaded' });
    await expect(campaign(page, SEARCH)).toBeVisible({ timeout: 60_000 });
    await expect(campaign(page, SEARCH).getByTestId('ads-campaign-status')).toHaveText('Fut');
    await expect(campaign(page, PMAX).getByTestId('ads-campaign-status')).toHaveText('Szünetel');

    // 1. without a monthly cap a raise is refused (not even proposed); a lowering is fine
    await propose(page, PMAX, 'resume', {}, false);
    await expect(
      campaign(page, PMAX).getByTestId('ads-propose-form').getByRole('status'),
    ).toContainText('plafon');
    await propose(page, SEARCH, 'set_budget', { budget: '55' }, false);
    await expect(
      campaign(page, SEARCH).getByTestId('ads-propose-form').getByRole('status'),
    ).toContainText('plafon');
    expect((await db.query(`SELECT 1 FROM "AdOperation"`)).rowCount).toBe(0);

    // 2. a pause is always allowed, but it only runs once the owner approves
    await propose(page, SEARCH, 'pause', { note: 'e2e' });
    const pending = await db.query(`SELECT status, kind FROM "AdOperation"`);
    expect(pending.rows).toEqual([{ status: 'pending', kind: 'pause' }]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(campaign(page, SEARCH).getByTestId('ads-campaign-status')).toHaveText('Fut');
    await expect(page.getByTestId('ads-pending-op')).toHaveCount(1);
    await expect(async () => {
      await page.getByTestId('ads-op-approve').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-pending-op')).toHaveCount(0, { timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    await expect(campaign(page, SEARCH).getByTestId('ads-campaign-status')).toHaveText('Szünetel');
    const done = await db.query(`SELECT status, "approvedBy" FROM "AdOperation"`);
    expect(done.rows[0].status).toBe('applied');
    expect(done.rows[0].approvedBy).toBe(owner.id);
    const audit = await db.query(
      `SELECT 1 FROM "AuditLog" WHERE action = 'ads.operation.approve' AND "adminUserId" = $1`,
      [owner.id],
    );
    expect(audit.rowCount).toBeGreaterThan(0);

    // 3. the cap: set it, then a ±20% budget step passes and a bigger one is refused
    await expect(async () => {
      await page.getByLabel('Havi költési plafon (RON, 0 = nincs)').fill('3000', { timeout: 2000 });
      await page
        .getByTestId('ads-cap-form')
        .getByRole('button', { name: 'Mentés' })
        .click({ timeout: 2000 });
      await expect(page.getByTestId('ads-cap-form').getByRole('status')).toHaveText(
        'A beállítások mentve.',
        { timeout: 10_000 },
      );
    }).toPass({ timeout: 40_000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await propose(page, PMAX, 'set_budget', { budget: '120' }, false);
    await expect(
      campaign(page, PMAX).getByTestId('ads-propose-form').getByRole('status'),
    ).toContainText('±20%');
    await propose(page, PMAX, 'set_budget', { budget: '90' });
    await propose(page, SEARCH, 'add_negative', { keyword: 'gratis' });
    await expect(page.getByTestId('ads-pending-op')).toHaveCount(2, { timeout: 30_000 });
    // the same proposal twice is refused
    await propose(page, SEARCH, 'add_negative', { keyword: 'gratis' }, false);
    await expect(
      campaign(page, SEARCH).getByTestId('ads-propose-form').getByRole('status'),
    ).toContainText('már jóváhagyásra vár');
    // reject one, approve the other
    await expect(async () => {
      await page
        .locator('[data-testid="ads-pending-op"][data-kind="add_negative"]')
        .getByTestId('ads-op-reject')
        .click({ timeout: 2000 });
      await expect(page.getByTestId('ads-pending-op')).toHaveCount(1, { timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    await expect(async () => {
      await page.getByTestId('ads-op-approve').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-pending-op')).toHaveCount(0, { timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    await expect(campaign(page, PMAX)).toContainText('90,00');
    const statuses = await db.query(`SELECT kind, status FROM "AdOperation" ORDER BY kind`);
    expect(statuses.rows).toEqual(
      expect.arrayContaining([
        { kind: 'add_negative', status: 'rejected' },
        { kind: 'set_budget', status: 'applied' },
      ]),
    );

    // 4. the emergency stop pauses everything and blocks raises until it is lifted
    await expect(async () => {
      await page.getByTestId('ads-emergency-stop').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-stopped-banner')).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    for (const id of [SEARCH, PMAX])
      await expect(campaign(page, id).getByTestId('ads-campaign-status')).toHaveText('Szünetel');
    await propose(page, PMAX, 'resume', {}, false);
    await expect(
      campaign(page, PMAX).getByTestId('ads-propose-form').getByRole('status'),
    ).toContainText('Vészleállítás');
    await expect(async () => {
      await page.getByTestId('ads-lift-stop').click({ timeout: 2000 });
      await expect(page.getByTestId('ads-stopped-banner')).toHaveCount(0, { timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    const stopAudit = await db.query(
      `SELECT action FROM "AuditLog" WHERE "adminUserId" = $1 AND action LIKE 'ads.%'`,
      [owner.id],
    );
    expect(stopAudit.rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(['ads.cap', 'ads.emergency_stop', 'ads.stop_lifted']),
    );

    // 5. put the mock account back as it was (resume the Search campaign, budget back to 50)
    await propose(page, SEARCH, 'resume');
    await expect(async () => {
      await page.getByTestId('ads-op-approve').first().click({ timeout: 2000 });
      await expect(campaign(page, SEARCH).getByTestId('ads-campaign-status')).toHaveText('Fut', {
        timeout: 10_000,
      });
    }).toPass({ timeout: 40_000 });
    await propose(page, PMAX, 'set_budget', { budget: '80' });
    await expect(async () => {
      await page.getByTestId('ads-op-approve').first().click({ timeout: 2000 });
      await expect(page.getByTestId('ads-pending-op')).toHaveCount(0, { timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    // (the Search campaign was already stopped; PMax stays paused as it started)

    // 6. an operator may propose and reject but neither approves nor sees the cap, stop or keys
    await page.context().clearCookies();
    await login(page, operator.email, operator.secret);
    await page.goto('/admin/growth/ads/control', { waitUntil: 'domcontentloaded' });
    await expect(campaign(page, SEARCH)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('ads-cap-readonly')).toBeVisible();
    await expect(page.getByTestId('ads-cap-form')).toHaveCount(0);
    await expect(page.getByTestId('ads-emergency-stop')).toHaveCount(0);
    await expect(page.getByTestId('ads-connection')).toHaveCount(0);
    await propose(page, SEARCH, 'add_negative', { keyword: 'gratuit' });
    await expect(page.getByTestId('ads-pending-op')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.getByTestId('ads-op-approve')).toHaveCount(0);
  } finally {
    await clean();
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});

test('Ads control: the connection form keeps tokens write-only and the test reads the account', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/ads/control', { waitUntil: 'domcontentloaded' });
    const form = page.getByTestId('ads-connection-form');
    await expect(form).toBeVisible({ timeout: 60_000 });
    // a malformed id is refused
    await expect(async () => {
      await form.locator('input[name="googleCustomerId"]').fill('12', { timeout: 2000 });
      await form.getByRole('button', { name: 'Mentés' }).click({ timeout: 2000 });
      await expect(form.getByRole('status')).not.toBeEmpty({ timeout: 10_000 });
    }).toPass({ timeout: 40_000 });
    // the mock accounts answer the connection test
    await expect(async () => {
      await form.getByRole('button', { name: 'Kapcsolat tesztelése' }).click({ timeout: 2000 });
      await expect(page.getByTestId('ads-test-result')).toContainText('rendben', {
        timeout: 10_000,
      });
    }).toPass({ timeout: 40_000 });
    const html = await page.content();
    expect(html).not.toContain('developer-token');
    const run = await db.query(
      `SELECT status FROM "IntegrationRun" WHERE job = 'ads-test' ORDER BY "startedAt" DESC LIMIT 1`,
    );
    expect(run.rows[0]?.status).toBe('SUCCESS');
  } finally {
    await db.query(`DELETE FROM "IntegrationRun" WHERE job = 'ads-test'`);
    await db.query(
      `UPDATE "IntegrationConnection" SET "lastTestAt" = NULL, "lastTestOk" = NULL WHERE type = 'ADS'`,
    );
    await deleteAdmin(owner.id);
  }
});
