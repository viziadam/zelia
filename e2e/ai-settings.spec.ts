import { expect, test, type Page } from '@playwright/test';
import { clickUntil } from './support/hydration';
import {
  PASSWORD,
  auditActions,
  createAdmin,
  currentCode,
  db,
  deleteAdmin,
} from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);
// AI settings, the Anthropic connection and the AiJob table are global: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

const cleanup = async () => {
  await db.query(`DELETE FROM "AiJob" WHERE id LIKE 'e2e-ai-%'`);
  await db.query(`DELETE FROM "Setting" WHERE key LIKE 'ai.%'`);
  await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'ANTHROPIC'`);
};
test.beforeAll(cleanup);
test.afterAll(cleanup);

const job = (id: string, kind: string, model: string, cost: number, status = 'SUCCEEDED') =>
  db.query(
    `INSERT INTO "AiJob" (id, kind, model, effort, mode, status, "promptVersion", "inputHash",
       "tokensIn", "tokensOut", "cacheReadTokens", "cacheWriteTokens", "costMicroUsd", "createdAt", "finishedAt")
     VALUES ($1, $2, $3, 'medium', 'SYNC', $4::"AiJobStatus", 1, $1, 1000, 500, 4000, 0, $5, now(), now())`,
    [`e2e-ai-${id}`, kind, model, status, cost],
  );

test('AI cost report and settings: breakdown by task and model, the owner changes the budget and a route, an operator only looks', async ({
  page,
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  await job('1', 'meta', 'claude-sonnet-5-5', 1_500_000);
  await job('2', 'translation', 'claude-sonnet-5-5', 500_000);
  await job('3', 'quality_check', 'claude-haiku-5-5', 20_000, 'FAILED');
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/ai');
    await expect(page.getByTestId('ai-mode')).toHaveAttribute('data-mode', 'mock', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('ai-budget')).toHaveAttribute('data-state', 'ok');
    const tasks = page.getByTestId('ai-report-tasks');
    await expect(tasks.locator('[data-row="meta"]')).toContainText('Meta title/description');
    await expect(tasks.locator('[data-row="meta"]')).toContainText('1,50');
    await expect(tasks.locator('[data-row="translation"]')).toContainText('Fordítás');
    await expect(
      page.getByTestId('ai-report-models').locator('[data-row="claude-haiku-5-5"]'),
    ).toBeVisible();
    await expect(page.getByTestId('ai-recent')).toContainText('Hiba');

    // A bad budget is refused, a good one and a route change are saved.
    const form = page.getByTestId('ai-settings-form');
    await form.getByLabel('Havi keret (USD)').fill('abc');
    await form.getByRole('button', { name: 'Mentés' }).click();
    await expect(form.getByText('Érvénytelen érték').first()).toBeVisible();
    await form.getByLabel('Havi keret (USD)').fill('2');
    await form.getByLabel('Fordítás: Modell').selectOption('claude-haiku-5-5');
    await clickUntil(form.getByRole('button', { name: 'Mentés' }), form.getByText('Mentve'), 5000);
    const saved = (await db.query(`SELECT value FROM "Setting" WHERE key = 'ai.settings'`)).rows[0]
      .value as { budgetMicro: number; routes: Record<string, { model?: string }> };
    expect(saved.budgetMicro).toBe(2_000_000);
    expect(saved.routes).toEqual({ translation: { model: 'claude-haiku-5-5' } });

    // 2.02 USD of 2 USD: the hard stop shows.
    await page.reload();
    await expect(page.getByTestId('ai-budget')).toHaveAttribute('data-state', 'exhausted');
    await expect(page.getByLabel('Fordítás: Modell')).toHaveValue('claude-haiku-5-5');
    expect(await auditActions(owner.id)).toContain('ai.settings');

    // An operator may look at the report, not change the budget.
    const ctx = await browser.newContext();
    const opPage = await ctx.newPage();
    await login(opPage, operator.email, operator.secret);
    await opPage.goto('/admin/growth/ai');
    await expect(opPage.getByTestId('ai-report-tasks')).toBeVisible({ timeout: 30_000 });
    await expect(opPage.getByTestId('ai-settings-form')).toHaveCount(0);
    await ctx.close();
  } finally {
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});

test('Anthropic card: a free connection test, the key is write-only, stored encrypted and audited without its value', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const KEY = 'sk-ant-e2e-fake-key-0123456789abcdef';
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/integrations');
    const card = page.getByTestId('anthropic-form');
    await expect(card).toContainText('Próbamód', { timeout: 30_000 });
    await expect(page.getByTestId('anthropic-status')).toHaveAttribute('data-source', 'none');

    await clickUntil(
      page.getByTestId('anthropic-test'),
      page.getByTestId('anthropic-test-result'),
      15_000,
    );
    await expect(page.getByTestId('anthropic-test-result')).toContainText('Kapcsolat rendben');

    // Too short a key is refused; a good one is stored and never shown again.
    await card.getByLabel('Anthropic API-kulcs', { exact: true }).fill('short');
    await card.getByRole('button', { name: 'Mentés' }).click();
    await expect(card.getByText('Érvénytelen érték')).toBeVisible();
    await card.getByLabel('Anthropic API-kulcs', { exact: true }).fill(KEY);
    await clickUntil(card.getByRole('button', { name: 'Mentés' }), card.getByText('Mentve'), 5000);
    await page.reload();
    await expect(page.getByTestId('anthropic-status')).toHaveAttribute('data-source', 'admin');
    expect(await page.content()).not.toContain(KEY);
    const stored = (
      await db.query(
        `SELECT "encryptedCredentials" AS c FROM "IntegrationConnection" WHERE type = 'ANTHROPIC'`,
      )
    ).rows[0].c as string;
    expect(stored).toBeTruthy();
    expect(stored).not.toContain('sk-ant');

    await page.getByTestId('anthropic-form').getByLabel('A mentett kulcs törlése').check();
    await clickUntil(
      page.getByTestId('anthropic-form').getByRole('button', { name: 'Mentés' }),
      page.getByTestId('anthropic-form').getByText('Mentve'),
      5000,
    );
    await page.reload();
    await expect(page.getByTestId('anthropic-status')).toHaveAttribute('data-source', 'none');
    const audit = await auditActions(owner.id);
    expect(
      audit.filter((a) => a === 'integration.anthropic.api_key').length,
    ).toBeGreaterThanOrEqual(2);
    const logged = JSON.stringify(
      (await db.query(`SELECT before, after FROM "AuditLog" WHERE "adminUserId" = $1`, [owner.id]))
        .rows,
    );
    expect(logged).not.toContain('sk-ant');
  } finally {
    await deleteAdmin(owner.id);
  }
});
