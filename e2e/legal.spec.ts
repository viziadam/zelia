import { expect, test, type Page } from '@playwright/test';
import { db } from './support/admin-users';
import { clickUntil } from './support/hydration';
import { seedOrder } from './support/orders';

const RUN = Date.now().toString(36);
// The tracking IDs are global settings: keep this spec on one worker.
test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);

const PAGES = [
  { path: '/pagini/termeni-si-conditii', title: 'Termeni și condiții', notice: false },
  {
    path: '/hu/oldalak/altalanos-szerzodesi-feltetelek',
    title: 'Általános szerződési',
    notice: true,
  },
  { path: '/en/pages/terms-and-conditions', title: 'Terms', notice: true },
] as const;

test('static pages exist in three languages with the lawyer placeholder; hu/en say the Romanian version prevails', async ({
  page,
}) => {
  for (const p of PAGES) {
    const res = await page.goto(p.path);
    expect(res?.status(), p.path).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(p.title);
    await expect(page.getByTestId('page-body')).toContainText('[JOGÁSZ TÖLTI KI]');
    await expect(page.getByTestId('ro-prevails')).toHaveCount(p.notice ? 1 : 0);
  }
  // the language switcher keeps the page (slugs differ per language)
  await page.goto('/pagini/politica-cookies');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Politica cookies');
  expect((await page.goto('/pagini/nu-exista'))?.status()).toBe(404);
  // seller details in the footer come from the settings (placeholder until they are filled in)
  await expect(page.locator('footer')).toContainText(/Cod fiscal|\[Cod fiscal\]/);
});

const TRACKER_HOSTS = /googletagmanager\.com|connect\.facebook\.net/;

async function trackerRequests(page: Page) {
  const seen: string[] = [];
  await page.route(TRACKER_HOSTS, (route) => {
    seen.push(route.request().url());
    return route.abort();
  });
  return seen;
}

const consentRows = async (since: Date) =>
  (
    await db.query<{
      kind: string;
      granted: boolean;
      locale: string;
      text: string;
      subject: string;
    }>(
      `SELECT kind, granted, locale, text, subject FROM "ConsentLog"
       WHERE subject LIKE 'visitor:%' AND "createdAt" >= $1 ORDER BY "createdAt", kind`,
      [since],
    )
  ).rows;

test('no tracking code loads without consent; the choice is logged and applied', async ({
  browser,
}) => {
  const keys = ['tracking.ga4Id', 'tracking.metaPixelId'];
  const before = await db.query(`SELECT key, value FROM "Setting" WHERE key = ANY($1)`, [keys]);
  await db.query(`DELETE FROM "Setting" WHERE key = ANY($1)`, [keys]);
  await db.query(
    `INSERT INTO "Setting" (key, value, "updatedAt") VALUES ('tracking.ga4Id', '"G-E2ETEST123"', now()), ('tracking.metaPixelId', '"123456789012345"', now())`,
  );
  const started = new Date(Date.now() - 2000);
  try {
    // 1) a visitor who has not chosen, and one who picked "only necessary": nothing is requested
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const seen = await trackerRequests(page);
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Folosim cookie-uri' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(seen).toEqual([]);
    expect(
      await page.locator('script[src*="googletagmanager"], script[src*="facebook"]').count(),
    ).toBe(0);
    await clickUntil(
      page.getByRole('button', { name: 'Doar necesare' }),
      page
        .getByRole('link', { name: 'Setări cookie-uri' })
        .or(page.getByRole('button', { name: 'Setări cookie-uri' })),
    );
    await page.waitForTimeout(500);
    expect(seen).toEqual([]);
    await expect(async () => {
      const rows = await consentRows(started);
      // a retried (hydration-safe) click may log the same choice twice: compare the distinct choices
      const distinct = [...new Set(rows.map((r) => `${r.kind}:${r.granted}`))].sort();
      expect(distinct).toEqual(['COOKIES_MARKETING:false', 'COOKIES_STATISTICS:false']);
      expect(rows[0]!.locale).toBe('ro');
      expect(rows[0]!.text).toContain('Folosim cookie-uri');
    }).toPass();
    await ctx.close();

    // 2) "accept all": both trackers load, and the decision is logged as granted
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    const seen2 = await trackerRequests(page2);
    await page2.goto('/');
    await clickUntil(
      page2.getByRole('button', { name: 'Acceptă toate' }),
      page2.getByRole('button', { name: 'Setări cookie-uri' }),
    );
    await expect
      .poll(() => seen2.some((u) => u.includes('googletagmanager.com/gtag/js?id=G-E2ETEST123')), {
        timeout: 15_000,
      })
      .toBe(true);
    await expect
      .poll(() => seen2.some((u) => u.includes('connect.facebook.net')), { timeout: 15_000 })
      .toBe(true);
    await expect(async () => {
      const granted = (await consentRows(started)).filter((r) => r.granted);
      expect([...new Set(granted.map((r) => r.kind))].sort()).toEqual([
        'COOKIES_MARKETING',
        'COOKIES_STATISTICS',
      ]);
    }).toPass();

    // 3) the choice can be changed later from the footer
    await page2.getByRole('button', { name: 'Setări cookie-uri' }).click();
    const details = page2.getByTestId('cookie-details');
    await expect(details).toBeVisible();
    await details.getByLabel('Marketing').uncheck();
    await details.getByRole('button', { name: 'Salvează alegerea' }).click();
    await expect(details).toHaveCount(0);
    await expect(async () => {
      const rows = await consentRows(started);
      const marketing = rows.filter((r) => r.kind === 'COOKIES_MARKETING');
      expect(marketing.at(-1)?.granted).toBe(false);
    }).toPass();
    await ctx2.close();
  } finally {
    await db.query(`DELETE FROM "Setting" WHERE key = ANY($1)`, [keys]);
    for (const r of before.rows)
      await db.query(`INSERT INTO "Setting" (key, value, "updatedAt") VALUES ($1, $2, now())`, [
        r.key,
        JSON.stringify(r.value),
      ]);
    await db.query(
      `DELETE FROM "ConsentLog" WHERE subject LIKE 'visitor:%' AND "createdAt" >= $1`,
      [started],
    );
  }
});

test('the withdrawal form validates, sends the notice and marks the order', async ({ page }) => {
  const order = await seedOrder(RUN, 'wd', {
    method: 'COD',
    status: 'DELIVERED',
    paymentStatus: 'COD',
  });
  try {
    await page.goto('/pagini/formular-de-retragere');
    const form = page.getByTestId('withdrawal-form');
    await clickUntil(
      form.getByRole('button', { name: 'Trimite' }),
      form.getByText('Câmp obligatoriu.').first(),
    );
    await form.getByLabel('Nume și prenume').fill('Ana Popa');
    await form.getByLabel('E-mail folosit la comandă').fill(`ord-${RUN}-wd@example.ro`);
    await form.getByLabel('Număr comandă').fill(String(order.number));
    await form.getByLabel('Produse (opțional)').fill('Geantă');
    await expect(async () => {
      await form.getByRole('button', { name: 'Trimite' }).click({ timeout: 2000 });
      await expect(
        page.getByRole('status').filter({ hasText: 'Am primit anunțul tău.' }),
      ).toBeVisible({
        timeout: 2500,
      });
    }).toPass();
    const events = await db.query(
      `SELECT 1 FROM "OrderEvent" WHERE "orderId" = $1 AND message = 'withdrawal_requested'`,
      [order.id],
    );
    expect(events.rowCount).toBe(1);
    // the model form downloads
    const dl = await page.request.get('/api/withdrawal-form?locale=ro');
    expect(dl.status()).toBe(200);
    const text = await dl.text();
    expect(text).toContain('Formular de retragere');
    expect(text).toContain('[JOGÁSZ TÖLTI KI]');
  } finally {
    await db.query(`DELETE FROM "Order" WHERE id = $1`, [order.id]);
  }
});
