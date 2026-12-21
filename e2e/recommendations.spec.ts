import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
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
// The Recommendation table is global: one worker for the whole file.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

const TAG = 'e2e-reco';
const ORIGINAL = 'Original meta description of the e2e product';
let target: { id: string; productId: string };

const cleanup = async () => {
  await db.query(`DELETE FROM "Recommendation" WHERE title LIKE '${TAG}%'`);
  await db.query(`DELETE FROM "Redirect" WHERE "fromPath" LIKE '/e2e-reco-%'`);
};
test.beforeAll(async () => {
  await cleanup();
  const r = await db.query(
    `SELECT id, "productId" FROM "ProductTranslation" WHERE locale = 'ro' ORDER BY id LIMIT 1`,
  );
  target = r.rows[0];
  await db.query(`UPDATE "ProductTranslation" SET "seoDescription" = $2 WHERE id = $1`, [
    target.id,
    ORIGINAL,
  ]);
});
test.afterAll(async () => {
  await cleanup();
  await db.query(`UPDATE "ProductTranslation" SET "seoDescription" = NULL WHERE id = $1`, [
    target.id,
  ]);
});

const liveDescription = async () =>
  (
    await db.query(`SELECT "seoDescription" AS d FROM "ProductTranslation" WHERE id = $1`, [
      target.id,
    ])
  ).rows[0].d as string | null;

let seq = 0;
async function addRec(
  type: string,
  area: string,
  risk: string,
  proposed: Record<string, unknown>,
  title = `${TAG} ${type} ${++seq}`,
) {
  const id = `e2e-reco-${randomUUID()}`;
  await db.query(
    `INSERT INTO "Recommendation" (id, area, type, risk, title, rationale, proposed, status)
     VALUES ($1, $2, $3, $4::"RecommendationRisk", $5, 'The page shows no description in search results.', $6, 'new')`,
    [id, area, type, risk, title, JSON.stringify(proposed)],
  );
  return { id, title };
}
const status = async (id: string) =>
  (await db.query(`SELECT status::text AS s FROM "Recommendation" WHERE id = $1`, [id])).rows[0]
    ?.s as string;

/** Clicks until the status in the database is the expected one (the card leaves the inbox once applied). */
async function clickUntilStatus(button: Locator, id: string, expected: string) {
  await expect(async () => {
    if ((await status(id)) !== expected) await button.click({ timeout: 2000 });
    expect(await status(id)).toBe(expected);
  }).toPass({ timeout: 30_000 });
}

const metaProposal = (text: string) => ({
  kind: 'product',
  id: target.productId,
  locale: 'ro',
  field: 'seoDescription',
  text,
});

test('inbox: approve makes it live, saves the old value, and one click undoes it; an operator can only look', async ({
  page,
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const rec = await addRec(
    'missing_meta_description',
    'seo',
    'low',
    metaProposal('Rucsac impermeabil pentru oraș, 22 L, ușor.'),
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/recommendations');
    const card = page.locator(`[data-id="${rec.id}"]`);
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText(rec.title);
    await expect(card.getByTestId('rec-after')).toContainText('Rucsac impermeabil');
    await expect(card.getByTestId('rec-status')).toHaveText('Új');

    await clickUntilStatus(card.getByTestId('rec-approve'), rec.id, 'applied');
    expect(await liveDescription()).toBe('Rucsac impermeabil pentru oraș, 22 L, ușor.');
    const saved = (
      await db.query(
        `SELECT before, applied, "measureAt", "appliedAt", "decidedBy" FROM "Recommendation" WHERE id = $1`,
        [rec.id],
      )
    ).rows[0];
    expect(saved.before).toEqual({ value: ORIGINAL });
    expect(saved.decidedBy).toBe(owner.id);
    // The measurement is due 28 days after applying.
    const days = (saved.measureAt.getTime() - saved.appliedAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(28, 1);
    expect(await auditActions(owner.id)).toEqual(
      expect.arrayContaining(['recommendation.approve', 'recommendation.apply']),
    );

    // It shows in the Results tab and can be undone there.
    await page.goto('/admin/growth/recommendations?view=results');
    const done = page.locator(`[data-id="${rec.id}"]`);
    await expect(done.getByTestId('rec-before')).toContainText(ORIGINAL, { timeout: 30_000 });
    await expect(done.getByTestId('rec-status')).toHaveText('Alkalmazva');
    await clickUntil(
      done.getByTestId('rec-revert'),
      done.getByTestId('rec-status').filter({ hasText: 'Visszavonva' }),
      15_000,
    );
    expect(await liveDescription()).toBe(ORIGINAL);
    expect(await status(rec.id)).toBe('reverted');

    // An operator sees the inbox but has no buttons.
    const rec2 = await addRec(
      'missing_meta_description',
      'seo',
      'low',
      metaProposal('Másik szöveg'),
    );
    const ctx = await browser.newContext();
    const opPage = await ctx.newPage();
    await login(opPage, operator.email, operator.secret);
    await opPage.goto('/admin/growth/recommendations');
    await expect(opPage.locator(`[data-id="${rec2.id}"]`)).toBeVisible({ timeout: 30_000 });
    await expect(opPage.getByTestId('rec-approve')).toHaveCount(0);
    await expect(opPage.getByTestId('rec-bulk')).toHaveCount(0);
    await ctx.close();
    await db.query(`DELETE FROM "Recommendation" WHERE id = $1`, [rec2.id]);
  } finally {
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});

test('edit and approve applies the owner’s text; reject needs a reason; undo never overwrites a later edit', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const a = await addRec('meta_rewrite', 'seo', 'medium', metaProposal('AI text A'));
  const b = await addRec('meta_rewrite', 'seo', 'medium', metaProposal('AI text B'));
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/recommendations');
    const cardA = page.locator(`[data-id="${a.id}"]`);
    await expect(cardA).toBeVisible({ timeout: 30_000 });
    await expect(cardA).toContainText('Kockázat: közepes');

    await cardA.getByText('Szerkeszt és jóváhagy').click();
    await cardA.getByLabel('A javasolt szöveg').fill('Owner’s own, better text');
    await clickUntilStatus(cardA.getByTestId('rec-edit-approve'), a.id, 'applied');
    expect(await liveDescription()).toBe('Owner’s own, better text');

    // Someone edits the live value afterwards: the undo refuses to overwrite it.
    await db.query(
      `UPDATE "ProductTranslation" SET "seoDescription" = 'Edited by hand' WHERE id = $1`,
      [target.id],
    );
    await page.goto('/admin/growth/recommendations?view=results');
    const appliedA = page.locator(`[data-id="${a.id}"]`);
    await clickUntil(
      appliedA.getByTestId('rec-revert'),
      page.getByText('Az érték azóta megváltozott').first(),
      15_000,
    );
    expect(await liveDescription()).toBe('Edited by hand');
    expect(await status(a.id)).toBe('applied');

    // Reject: the reason is required.
    await page.goto('/admin/growth/recommendations');
    const cardB = page.locator(`[data-id="${b.id}"]`);
    await cardB.getByText('Elutasít', { exact: true }).click();
    const rejectForm = cardB.locator('form').filter({ has: page.getByLabel('Az elutasítás oka') });
    await rejectForm.getByLabel('Az elutasítás oka').fill('   ');
    await rejectForm.getByRole('button', { name: 'Elutasítás' }).click();
    await expect(page.getByText('Az elutasításhoz meg kell adni az okot').first()).toBeVisible({
      timeout: 15_000,
    });
    expect(await status(b.id)).toBe('new');
    await rejectForm.getByLabel('Az elutasítás oka').fill('Not our tone');
    await clickUntilStatus(
      rejectForm.getByRole('button', { name: 'Elutasítás' }),
      b.id,
      'rejected',
    );
    expect(await liveDescription()).toBe('Edited by hand');
  } finally {
    await db.query(`UPDATE "ProductTranslation" SET "seoDescription" = $2 WHERE id = $1`, [
      target.id,
      ORIGINAL,
    ]);
    await deleteAdmin(owner.id);
  }
});

test('a 404 redirect recommendation creates the 301 and the undo removes it; bulk approve takes only low-risk ones', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const r1 = await addRec('redirect_404', 'seo', 'low', {
    fromPath: '/e2e-reco-old-1',
    toPath: '/ro',
  });
  const r2 = await addRec('redirect_404', 'seo', 'low', {
    fromPath: '/e2e-reco-old-2',
    toPath: '/ro',
  });
  const medium = await addRec('meta_rewrite', 'seo', 'medium', metaProposal('Medium text'));
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/recommendations');
    const card = page.locator(`[data-id="${r1.id}"]`);
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText('/e2e-reco-old-1');
    await clickUntilStatus(card.getByTestId('rec-approve'), r1.id, 'applied');
    const row = (
      await db.query(
        `SELECT "toPath", "statusCode" FROM "Redirect" WHERE "fromPath" = '/e2e-reco-old-1'`,
      )
    ).rows[0];
    expect(row).toEqual({ toPath: '/ro', statusCode: 301 });
    await page.goto('/admin/growth/recommendations?view=results');
    const done1 = page.locator(`[data-id="${r1.id}"]`);
    await clickUntil(
      done1.getByTestId('rec-revert'),
      done1.getByTestId('rec-status').filter({ hasText: 'Visszavonva' }),
      15_000,
    );
    expect(
      (await db.query(`SELECT 1 FROM "Redirect" WHERE "fromPath" = '/e2e-reco-old-1'`)).rowCount,
    ).toBe(0);

    await page.goto('/admin/growth/recommendations');
    await expect(page.getByTestId('rec-bulk')).toContainText('(1)', { timeout: 30_000 });
    await clickUntilStatus(page.getByTestId('rec-bulk'), r2.id, 'applied');
    expect(await status(medium.id)).toBe('new');
    expect(
      (await db.query(`SELECT 1 FROM "Redirect" WHERE "fromPath" = '/e2e-reco-old-2'`)).rowCount,
    ).toBe(1);
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('Growth overview: pending recommendations are a to-do and applied ones are chart notes', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const pending = await addRec('meta_rewrite', 'seo', 'medium', metaProposal('Pending'));
  const applied = await addRec(
    'missing_meta_description',
    'seo',
    'low',
    metaProposal('Applied text'),
    `${TAG} applied title`,
  );
  await db.query(
    `UPDATE "Recommendation" SET status = 'applied', "appliedAt" = now() - interval '3 days', "decidedBy" = 'autopilot' WHERE id = $1`,
    [applied.id],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth');
    await expect(page.getByTestId('todo-recommendations')).toContainText('javaslat vár döntésre', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('todo-auto-applied')).toContainText('autopilot');
    await expect(page.getByTestId('chart-notes')).toContainText(
      `Javaslat alkalmazva: ${applied.title}`,
    );
    expect(pending.id).toBeTruthy();
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('Growth overview: the daily AI summary is written on demand (mock AI) from aggregated numbers only', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  await db.query(`DELETE FROM "Setting" WHERE key = 'growth.summary.hu'`);
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth');
    await expect(page.getByTestId('daily-summary-empty')).toBeVisible({ timeout: 30_000 });
    await clickUntil(
      page.getByTestId('summary-generate'),
      page.getByTestId('daily-summary'),
      20_000,
    );
    await expect(page.getByTestId('daily-summary')).toContainText('kattintások');
    // The job is booked like any other AI job (cost report).
    const job = (
      await db.query(
        `SELECT kind, status::text AS status FROM "AiJob" WHERE kind = 'daily_summary' ORDER BY "createdAt" DESC LIMIT 1`,
      )
    ).rows[0];
    expect(job).toEqual({ kind: 'daily_summary', status: 'SUCCEEDED' });
  } finally {
    await db.query(`DELETE FROM "Setting" WHERE key = 'growth.summary.hu'`);
    await db.query(`DELETE FROM "AiJob" WHERE kind = 'daily_summary'`);
    await deleteAdmin(owner.id);
  }
});
