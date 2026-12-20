import { expect, test, type Page } from '@playwright/test';
import { seedOrder } from './support/orders';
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
// The specs change shared content (a page, message overrides) and restore it afterwards.
test.describe.configure({ mode: 'serial' });

const RUN = Date.now().toString(36);

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('a static page is edited in the admin and the storefront shows it, sanitised', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const original = await db.query<{ id: string; body: string; title: string; locale: string }>(
    `SELECT pt.id, pt.body, pt.title, pt.locale FROM "PageTranslation" pt
       JOIN "Page" p ON p.id = pt."pageId" WHERE p.key = 'about'`,
  );
  const pageRow = await db.query<{ id: string }>(`SELECT id FROM "Page" WHERE key = 'about'`);
  const pageId = pageRow.rows[0]!.id;
  const marker = `Text de test ${RUN}`;
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/content/pages');
    await expect(page.getByRole('heading', { level: 1, name: 'Oldalak' })).toBeVisible();
    await page
      .getByTestId('page-about')
      .getByRole('link', { name: /Szerkesztés/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/admin/content/pages/${pageId}$`));

    const body = page.locator('textarea[name="ro.body"]');
    const preview = page.getByTestId('ro.body-preview');
    // typing before hydration is lost, so retry until the live preview shows the text
    await expect(async () => {
      await body.fill(`<p>${marker}</p><script>alert(1)</script><p onclick="x()">Doi</p>`);
      await expect(preview).toContainText(marker, { timeout: 1500 });
    }).toPass();
    await expect(preview.locator('script')).toHaveCount(0);

    // the toolbar wraps the selection in tags
    await body.fill('Gras');
    await body.selectText();
    await page.getByRole('button', { name: 'Félkövér' }).first().click();
    await expect(body).toHaveValue('<strong>Gras</strong>');
    await body.fill(`<p>${marker}</p><script>alert(1)</script><p onclick="x()">Doi</p>`);

    await page.getByRole('button', { name: 'Mentés' }).click({ timeout: 5000 });
    await expect(page.locator('form [role="status"]')).toContainText('mentve');

    await page.goto('/ro/pagini/despre-noi');
    const shown = page.getByTestId('page-body');
    await expect(shown).toContainText(marker);
    await expect(shown.locator('script')).toHaveCount(0);
    expect(await shown.innerHTML()).not.toContain('onclick');
    expect(await auditActions(owner.id)).toContain('content.page.save');

    // an empty title is rejected and nothing changes
    await page.goto(`/admin/content/pages/${pageId}`);
    const title = page.locator('input[name="ro.title"]');
    await expect(async () => {
      await title.fill('');
      await expect(title).toHaveValue('', { timeout: 1000 });
    }).toPass();
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.locator('form [role="status"]')).toContainText('Javítsd');
  } finally {
    for (const r of original.rows) {
      await db.query(`UPDATE "PageTranslation" SET body = $2, title = $3 WHERE id = $1`, [
        r.id,
        r.body,
        r.title,
      ]);
    }
    await deleteAdmin(owner.id);
  }
});

test('a shop text is overridden, shown in the shop, validated and restored', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const text = `Genți pentru drum ${RUN}`;
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/content/texts?ns=footer');
    const row = page.locator('[data-testid="message-row"][data-key="footer.tagline"]');
    const ro = row.locator('[name="m:ro:footer.tagline"]');
    await expect(ro).toHaveValue(/Genți și articole/);

    // a variable the original text does not have is rejected
    await expect(async () => {
      await ro.fill('Salut {nope}');
      await expect(ro).toHaveValue('Salut {nope}', { timeout: 1000 });
    }).toPass();
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(row).toContainText('Csak az alapszöveg változói');

    await expect(async () => {
      await ro.fill(text);
      await expect(ro).toHaveValue(text, { timeout: 1000 });
    }).toPass();
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.locator('form [role="status"]')).toContainText('mentve');
    await expect(row.getByText('Módosítva')).toBeVisible();

    await page.goto('/ro');
    await expect(page.getByText(text)).toBeVisible();
    // the other languages keep their own text
    await page.goto('/hu');
    await expect(page.getByText(text)).toHaveCount(0);

    // restoring the default removes the override again
    await page.goto('/admin/content/texts?ns=footer');
    await row.getByRole('button', { name: 'Alapértelmezett visszaállítása' }).click();
    await expect(ro).toHaveValue(/Genți și articole/);
    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.locator('form [role="status"]')).toContainText('mentve');
    await page.goto('/ro');
    await expect(page.getByText(text)).toHaveCount(0);
    const left = await db.query(`SELECT 1 FROM "MessageOverride" WHERE app = 'shop'`);
    expect(left.rowCount).toBe(0);
  } finally {
    await db.query(`DELETE FROM "MessageOverride" WHERE app = 'shop'`);
    await deleteAdmin(owner.id);
  }
});

test('an e-mail is edited with a live preview and the translations view links to the editors', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const subject = `Comanda ta {number} ${RUN}`;
  let orderId: string | null = null;
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/content/emails');
    await page
      .getByTestId('email-order_confirmation')
      .getByRole('link', { name: /Szerkesztés/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/content\/emails\/order_confirmation$/);

    const frame = page.getByTestId('email-preview-frame');
    await expect(page.getByTestId('email-preview-subject')).toContainText('10042');
    await expect(frame).toBeVisible();

    const field = page.locator('[name="m:ro:subject.order_confirmation"]');
    await expect(async () => {
      await field.fill(subject);
      await expect(field).toHaveValue(subject, { timeout: 1000 });
    }).toPass();
    // the preview uses the unsaved text and the sample order number
    await expect(async () => {
      await page.getByRole('button', { name: 'Frissítés' }).click({ timeout: 2000 });
      await expect(page.getByTestId('email-preview-subject')).toHaveText(
        `Comanda ta 10042 ${RUN}`,
        { timeout: 3000 },
      );
    }).toPass();

    await page.getByRole('button', { name: 'Mentés' }).click();
    await expect(page.locator('form [role="status"]')).toContainText('mentve');
    const saved = await db.query<{ value: string }>(
      `SELECT value FROM "MessageOverride" WHERE app = 'email' AND locale = 'ro' AND key = 'subject.order_confirmation'`,
    );
    expect(saved.rows[0]?.value).toBe(subject);

    // the e-mail that goes out for an order uses the edited subject (resend from the order page)
    const order = await seedOrder(RUN, 'ct', {
      method: 'COD',
      status: 'CONFIRMED',
      paymentStatus: 'PENDING',
    });
    orderId = order.id;
    await page.goto(`/admin/orders/${order.id}`);
    await expect(async () => {
      await page
        .getByRole('button', { name: 'Visszaigazolás', exact: true })
        .click({ timeout: 2000 });
      const sent = await db.query<{ subject: string }>(
        `SELECT data->>'subject' AS subject FROM "OrderEvent" WHERE "orderId" = $1 AND type = 'EMAIL' AND data->>'kind' = 'order_confirmation'`,
        [order.id],
      );
      expect(sent.rows[0]?.subject).toBe(`Comanda ta ${order.number} ${RUN}`);
    }).toPass();
    await page.goBack();

    // Hungarian is edited on its own tab
    await expect(async () => {
      await page.getByRole('tab', { name: 'Magyar' }).click({ timeout: 2000 });
      await expect(page.locator('[name="m:hu:subject.order_confirmation"]')).toBeVisible({
        timeout: 1500,
      });
    }).toPass();
    await expect(page.locator('[name="m:ro:subject.order_confirmation"]')).toBeHidden();

    // the translations view points to the editors; the "no editor" marker is gone
    for (const type of ['pages', 'emailTemplates']) {
      await page.goto(`/admin/translations?type=${type}`);
      await expect(page.getByTestId('translations-table')).toBeVisible();
      await expect(page.getByText('Nincs szerkesztő még')).toHaveCount(0);
    }
    await page.goto('/admin/translations?type=emailTemplates');
    await page
      .getByRole('row', { name: /order_confirmation/ })
      .getByRole('link', { name: 'Szerkesztés' })
      .click();
    await expect(page).toHaveURL(/\/admin\/content\/emails\/order_confirmation$/);
  } finally {
    await db.query(`DELETE FROM "MessageOverride" WHERE app = 'email'`);
    if (orderId) await db.query(`DELETE FROM "Order" WHERE id = $1`, [orderId]);
    await deleteAdmin(owner.id);
  }
});

test('an operator can edit content, an unknown e-mail is a 404', async ({ page }) => {
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  try {
    await login(page, operator.email, operator.secret);
    await page.goto('/admin/content');
    await expect(page.getByRole('heading', { level: 1, name: 'Tartalom' })).toBeVisible();
    await expect(page.getByTestId('content-card-texts')).toBeVisible();
    const res = await page.goto('/admin/content/emails/not-an-email');
    expect(res?.status()).toBe(404);
  } finally {
    await deleteAdmin(operator.id);
  }
});
