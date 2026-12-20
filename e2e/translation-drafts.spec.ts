import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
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
test.setTimeout(180_000);
// TranslationDraft and the product translations are global state: one worker for the whole file.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

/** Clicks until the database shows the effect; a click lost before hydration is retried, a finished one is not repeated. */
async function clickUntilDb(target: Locator, outcome: () => Promise<boolean>) {
  await expect(async () => {
    if (await outcome()) return;
    await target.click({ timeout: 2000 });
    await expect.poll(outcome, { timeout: 4000 }).toBe(true);
  }).toPass({ timeout: 30_000 });
}

type Row = Record<string, unknown> & { id: string; productId: string };
let product: { id: string; roName: string };
let backup: Row | null = null;

const cleanup = async () => {
  await db.query(`DELETE FROM "TranslationDraft"`);
};
const huTranslation = async (extra = '', params: unknown[] = []) =>
  (
    await db.query(
      `SELECT slug, name, "nameAi", "descriptionAi" FROM "ProductTranslation"
        WHERE "productId" = $1 AND locale = 'hu' ${extra}`,
      [product.id, ...params],
    )
  ).rows;

test.beforeAll(async () => {
  await cleanup();
  // The last product (by SKU) that has a Romanian description and a Hungarian translation.
  const r = await db.query(
    `SELECT p.id, ro.name AS "roName" FROM "Product" p
       JOIN "ProductTranslation" ro ON ro."productId" = p.id AND ro.locale = 'ro'
       JOIN "ProductTranslation" hu ON hu."productId" = p.id AND hu.locale = 'hu'
      WHERE p.status <> 'ARCHIVED'
        AND (coalesce(ro."descriptionShort", '') <> '' OR coalesce(ro."descriptionLong", '') <> '')
      ORDER BY p.sku DESC LIMIT 1`,
  );
  product = r.rows[0];
  const b = await db.query(
    `SELECT * FROM "ProductTranslation" WHERE "productId" = $1 AND locale = 'hu'`,
    [product.id],
  );
  backup = b.rows[0] as Row;
  await db.query(`DELETE FROM "ProductTranslation" WHERE id = $1`, [backup.id]);
});

test.afterAll(async () => {
  await cleanup();
  await db.query(`DELETE FROM "ProductTranslation" WHERE "productId" = $1 AND locale = 'hu'`, [
    product.id,
  ]);
  if (backup) {
    const cols = Object.keys(backup);
    await db.query(
      `INSERT INTO "ProductTranslation" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`,
      cols.map((c) => backup![c]),
    );
  }
});

test('a missing product translation is requested, reviewed, edited, approved and goes live', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/translations?type=products', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('translations-ai')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('translations-ai-off')).toHaveCount(0);

    // request at once: the mock answers, the draft is ready, nothing is published yet
    await clickUntilDb(
      page.getByTestId('translations-request-now'),
      async () => (await db.query(`SELECT 1 FROM "TranslationDraft"`)).rowCount! > 0,
    );
    await page.goto('/admin/translations/drafts', { waitUntil: 'domcontentloaded' });
    const card = page
      .locator('[data-testid="translation-draft"]', { hasText: product.roName })
      .first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    expect(await huTranslation()).toHaveLength(0);

    // the mock marks the text as translated; the owner edits the name, then approves
    const name = card.getByLabel('Név');
    await expect(name).toHaveValue(`HU: ${product.roName}`);
    const edited = `Tesztfordítás ${randomUUID().slice(0, 6)}`;
    await name.fill(edited);
    await clickUntilDb(
      card.getByTestId('draft-approve'),
      async () => (await huTranslation('AND name = $2', [edited])).length === 1,
    );
    const row = (await huTranslation())[0];
    expect(row.nameAi).toBe(true);
    expect(row.descriptionAi).toBe(true);
    expect(row.slug).toMatch(/^tesztford/);
    expect(await auditActions(owner.id)).toEqual(
      expect.arrayContaining(['translation.request', 'translation.approve']),
    );

    // the translated product page is live in Hungarian
    await page.goto(`/hu/p/${row.slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(edited, { timeout: 30_000 });

    // the draft left the inbox
    await page.goto('/admin/translations/drafts', { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByTestId('translation-draft').filter({ hasText: product.roName }),
    ).toHaveCount(0);
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('an operator can see the drafts but not approve them; a rejected draft writes nothing', async ({
  page,
}) => {
  const id = `e2e-draft-${randomUUID().slice(0, 8)}`;
  await db.query(
    `INSERT INTO "TranslationDraft" (id, entity, "entityId", locale, "sourceLocale", source, name, "descriptionShort", status, issues)
     VALUES ($1, 'product', $2, 'en', 'ro', $3::jsonb, 'Draft name', 'Draft short', 'ready', $4::jsonb)`,
    [
      id,
      product.id,
      JSON.stringify({ name: 'Nume sursă', descriptionShort: 'Scurt', descriptionLong: null }),
      JSON.stringify([{ code: 'cedilla_diacritics', severity: 'warning', detail: 'ş' }]),
    ],
  );
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, operator.email, operator.secret);
    await page.goto('/admin/translations/drafts', { waitUntil: 'domcontentloaded' });
    const card = page.locator(`[data-draft-id="${id}"]`);
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByTestId('draft-issues')).toContainText('Cedillás');
    await expect(card.getByTestId('draft-approve')).toHaveCount(0);
    await expect(card.getByLabel('Név')).toBeDisabled();

    // the owner rejects it: no translation row is written
    await page.context().clearCookies();
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/translations/drafts', { waitUntil: 'domcontentloaded' });
    await clickUntilDb(
      page.locator(`[data-draft-id="${id}"]`).getByTestId('draft-reject'),
      async () =>
        (await db.query(`SELECT status FROM "TranslationDraft" WHERE id = $1`, [id])).rows[0]
          .status === 'rejected',
    );
    expect(
      (
        await db.query(
          `SELECT 1 FROM "ProductTranslation" WHERE "productId" = $1 AND locale = 'en' AND "nameAi" = true`,
          [product.id],
        )
      ).rowCount,
    ).toBe(0);
  } finally {
    await deleteAdmin(operator.id);
    await deleteAdmin(owner.id);
  }
});
