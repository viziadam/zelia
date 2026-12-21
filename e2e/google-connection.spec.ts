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

const API_KEY = 'AIzaSyE2eFakeKeyForTests_1234567890';

const count = async (source: string) =>
  Number(
    (await db.query(`SELECT count(*)::int AS n FROM "MetricDaily" WHERE source = $1`, [source]))
      .rows[0].n,
  );

const status = (page: Page) => page.getByTestId('google-status');

test.beforeAll(async () => {
  await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'GOOGLE'`);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'GOOGLE'`);
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  await db.query(`DELETE FROM "MetricDaily" WHERE source IN ('ga4', 'crux', 'psi', 'merchant')`);
  await db.query(
    `DELETE FROM "Setting" WHERE key IN ('gsc.cursor', 'gsc.lastRunDay', 'ga4.cursor', 'ga4.lastRunDay', 'crux.lastRunDay', 'merchant.snapshot', 'merchant.lastRunDay')`,
  );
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

    // Search Console collection (mock data): the first run backfills 40 days, a repeated run adds no duplicates.
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "Setting" WHERE key IN ('gsc.cursor', 'gsc.lastRunDay')`);
    await page.reload();
    await expect(page.getByTestId('gsc-status')).toContainText('Még nincs letöltött adat.', {
      timeout: 30_000,
    });
    await clickUntil(
      page.getByTestId('gsc-collect'),
      page.getByTestId('gsc-collect-result').filter({ hasText: '40 nap letöltve' }),
      10_000,
    );
    const count = async () =>
      (
        await db.query<{ n: number; d: number; first: string }>(
          `SELECT count(*)::int AS n,
                  count(DISTINCT (date, page, query, country, device))::int AS d,
                  min(date)::text AS first FROM "SearchQueryDaily"`,
        )
      ).rows[0]!;
    const first = await count();
    expect(first.n).toBeGreaterThan(40);
    expect(first.d).toBe(first.n);
    await expect(page.getByTestId('gsc-status')).toContainText(`${first.n} sor`);
    // Caught up: running again re-fetches the last days and replaces them.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await db.query(`UPDATE "Setting" SET value = to_jsonb($1::text) WHERE key = 'gsc.cursor'`, [
      yesterday,
    ]);
    const before = (await count()).n;
    await clickUntil(
      page.getByTestId('gsc-collect'),
      page.getByTestId('gsc-collect-result').filter({ hasText: /\d+ nap letöltve/ }),
      10_000,
    );
    const after = await count();
    expect(after.d).toBe(after.n);
    expect(after.n).toBeGreaterThanOrEqual(before);
    const locales = await db.query<{ locale: string }>(
      `SELECT DISTINCT locale FROM "SearchQueryDaily" ORDER BY locale`,
    );
    expect(locales.rows.map((r) => r.locale)).toContain('hu');

    // GA4 collection (mock data): 90 days on the first run, a repeated run replaces the overlap without duplicates.
    await db.query(`DELETE FROM "MetricDaily" WHERE source = 'ga4'`);
    await db.query(`DELETE FROM "Setting" WHERE key IN ('ga4.cursor', 'ga4.lastRunDay')`);
    await page.reload();
    await expect(page.getByTestId('ga4-status')).toContainText('Még nincs letöltött adat.', {
      timeout: 30_000,
    });
    await clickUntil(
      page.getByTestId('ga4-collect'),
      page.getByTestId('ga4-collect-result').filter({ hasText: /\d+ sor mentve/ }),
      15_000,
    );
    const ga4 = async () =>
      (
        await db.query<{ n: number; d: number; days: number }>(
          `SELECT count(*)::int AS n,
                  count(DISTINCT (date, metric, "dimsKey"))::int AS d,
                  count(DISTINCT date)::int AS days
             FROM "MetricDaily" WHERE source = 'ga4'`,
        )
      ).rows[0]!;
    const g1 = await ga4();
    expect(g1.days).toBe(90);
    expect(g1.d).toBe(g1.n);
    await clickUntil(
      page.getByTestId('ga4-collect'),
      page.getByTestId('ga4-collect-result').filter({ hasText: /\d+ sor mentve/ }),
      15_000,
    );
    const g2 = await ga4();
    expect(g2.n).toBe(g1.n);
    expect(g2.d).toBe(g2.n);

    // Merchant Center statuses (mock): counts, the problem list on the SEO tab; a repeated run replaces the day.
    await db.query(`DELETE FROM "MetricDaily" WHERE source = 'merchant'`);
    await clickUntil(
      page.getByTestId('merchant-collect'),
      page.getByTestId('merchant-collect-result').filter({ hasText: /Kész: \d+ termék/ }),
      15_000,
    );
    const merchantRows = async () =>
      Number(
        (await db.query(`SELECT count(*)::int AS n FROM "MetricDaily" WHERE source = 'merchant'`))
          .rows[0].n,
      );
    const m1 = await merchantRows();
    expect(m1).toBe(6); // total, approved, demoted, disapproved, pending, productErrors
    await clickUntil(
      page.getByTestId('merchant-collect'),
      page.getByTestId('merchant-collect-result').filter({ hasText: /Kész: \d+ termék/ }),
      15_000,
    );
    expect(await merchantRows()).toBe(m1);
    await page.goto('/admin/seo/merchant');
    await expect(page.getByTestId('merchant-disapproved')).toContainText('1', { timeout: 30_000 });
    await expect(page.getByTestId('merchant-issues')).toContainText('image_link');
    await expect(page.getByTestId('merchant-product-link').first()).toHaveAttribute(
      'href',
      /\/admin\/products\/.+/,
    );
    await page.goto('/admin/integrations');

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

test('the owner adds a write-only API key, collects CrUX and PageSpeed and sees them next to the own RUM data', async ({
  page,
}) => {
  const admin = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, admin.email, admin.secret);
    await page.goto('/admin/integrations');
    // Without a key the module is "not connected" and offers no collection.
    await expect(page.getByTestId('speed-key-status')).toHaveAttribute('data-source', 'none', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('crux-collect')).toHaveCount(0);

    // A malformed key is refused.
    const form = page.getByRole('form', { name: 'Sebesség-adatok (CrUX, PageSpeed)' });
    const save = form.getByRole('button', { name: 'Mentés' });
    await form.getByLabel('Google API-kulcs').fill('short');
    await clickUntil(save, form.getByText('Érvénytelen érték.'), 5000);

    await form.getByLabel('Google API-kulcs').fill(API_KEY);
    await clickUntil(
      save,
      page.getByTestId('speed-key-status').and(page.locator('[data-source="admin"]')),
      5000,
    );

    // The key is write-only: neither the page nor the database nor the audit trail holds it in clear.
    await expect(page.locator('body')).not.toContainText(API_KEY);
    expect(await page.getByLabel('Google API-kulcs').inputValue()).toBe('');
    const stored = await db.query(
      `SELECT "encryptedCredentials" FROM "IntegrationConnection" WHERE type = 'GOOGLE'`,
    );
    expect(JSON.stringify(stored.rows)).not.toContain(API_KEY);
    const audit = await db.query(
      `SELECT before, after FROM "AuditLog" WHERE action = 'integration.google.api_key'`,
    );
    expect(audit.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit.rows)).not.toContain(API_KEY);

    // Collect now: the mock answers for the origin and the key pages.
    await clickUntil(page.getByTestId('crux-collect'), page.getByTestId('crux-result'), 15_000);
    await expect(page.getByTestId('crux-result')).toContainText('Kész', { timeout: 15_000 });
    const crux = await count('crux');
    expect(crux).toBeGreaterThan(0);
    await clickUntil(page.getByTestId('psi-collect'), page.getByTestId('psi-result'), 30_000);
    await expect(page.getByTestId('psi-result')).toContainText('Kész', { timeout: 30_000 });
    const psi = await count('psi');
    expect(psi).toBeGreaterThan(0);

    // Running again replaces the day's rows instead of duplicating them.
    await page.getByTestId('crux-collect').click();
    await expect(page.getByTestId('crux-status')).toContainText('Utolsó futás');
    await expect.poll(() => count('crux'), { timeout: 15_000 }).toBe(crux);

    // The Speed tab compares the own measurement with CrUX and lists the lab results.
    await page.goto('/admin/seo/speed');
    await expect(page.getByTestId('speed-compare')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('compare-row-LCP')).toContainText(/\d/);
    await expect(page.getByTestId('crux-empty')).toHaveCount(0);
    await expect(page.getByTestId('speed-psi').locator('tbody tr').first()).toBeVisible();
    await expect(page.getByTestId('psi-empty')).toHaveCount(0);

    // Removing the key returns the module to "not connected".
    await page.goto('/admin/integrations');
    await page.getByLabel('Mentett kulcs törlése').check();
    await clickUntil(
      page
        .getByRole('form', { name: 'Sebesség-adatok (CrUX, PageSpeed)' })
        .getByRole('button', { name: 'Mentés' }),
      page.getByTestId('speed-key-status').and(page.locator('[data-source="none"]')),
      5000,
    );
  } finally {
    await deleteAdmin(admin.id);
  }
});

test('Growth overview: the cards equal the stored sums, the language filter and the CSV agree, anonymous visitors are refused', async ({
  page,
  request,
}) => {
  const admin = await createAdmin('OWNER', { enrolled: true });
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  const row = (n: number, ago: number, locale: string, clicks: number, imp: number, pos: number) =>
    db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ($1, ${today} - $2::int, $3, $4, 'rou', 'mobile', $5, $6, $7, 0, $8)`,
      [
        `e2e-growth-${n}`,
        ago,
        `/e2e-growth-${locale}`,
        'e2e growth query',
        locale,
        clicks,
        imp,
        pos,
      ],
    );
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  // Current 7 days: 14 clicks / 300 impressions. The 7 days before: 5 clicks.
  await row(1, 2, 'ro', 10, 200, 500);
  await row(2, 2, 'hu', 4, 100, 1000);
  await row(3, 9, 'ro', 5, 100, 400);
  await db.query(
    `INSERT INTO "Promotion" (id, type, value, "startsAt", enabled) VALUES ('e2e-growth-promo', 'PERCENT', 1000, now() - interval '3 days', true)`,
  );
  await db.query(
    `INSERT INTO "PromotionTranslation" ("promotionId", locale, name) VALUES ('e2e-growth-promo', 'ro', 'E2E Winter sale')`,
  );
  try {
    await login(page, admin.email, admin.secret);
    await page.goto('/admin/growth?days=7&locale=all');
    const value = (k: string) => page.getByTestId(`kpi-${k}-value`);
    await expect(value('clicks')).toHaveText('14', { timeout: 30_000 });
    await expect(value('impressions')).toHaveText('300');
    await expect(value('ctr')).toHaveText('4,67%');
    await expect(value('position')).toHaveText('6,7');
    await expect(page.getByTestId('kpi-clicks')).toContainText('+180%');
    await expect(page.getByTestId('top-query')).toContainText('e2e growth query');
    await expect(page.getByTestId('chart-notes')).toContainText('E2E Winter sale');
    await expect(page.getByTestId('chart-note').first()).toBeAttached();

    await page.goto('/admin/growth?days=7&locale=hu');
    await expect(value('clicks')).toHaveText('4');
    await expect(page.getByTestId('top-page')).toContainText('/e2e-growth-hu');
    await expect(page.getByTestId('top-page')).not.toContainText('/e2e-growth-ro');

    // The CSV holds the same numbers (the session cookie is shared with the page's request context).
    const daily = await page.request.get('/api/admin/growth/export?kind=daily&days=7&locale=all');
    expect(daily.status()).toBe(200);
    expect(daily.headers()['content-type']).toContain('text/csv');
    const lines = (await daily.text()).replace(/^﻿/, '').trim().split('\r\n');
    expect(lines[0]).toBe('date;clicks;impressions;ctr_percent;position;sessions;orders;revenue');
    expect(lines).toHaveLength(8);
    const clicks = lines.slice(1).reduce((a, l) => a + Number(l.split(';')[1]), 0);
    expect(clicks).toBe(14);
    const queries = await page.request.get('/api/admin/growth/export?kind=query&days=7&locale=all');
    expect(await queries.text()).toContain('e2e growth query;14;300;4.67;6.67;5');
    expect((await page.request.get('/api/admin/growth/export?kind=nope')).status()).toBe(404);

    // Anonymous visitors get nothing.
    const anon = await request.get('/api/admin/growth/export?kind=daily');
    expect(anon.status()).toBe(401);
  } finally {
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "Promotion" WHERE id = 'e2e-growth-promo'`);
    await deleteAdmin(admin.id);
  }
});

test('Morning summary: findings from the rules, a preview, the owner switches it on and sends a test to themselves', async ({
  page,
  browser,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  const row = (n: number, ago: number, clicks: number) =>
    db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ($1, ${today} - $2::int, '/e2e-digest', 'e2e digest', 'rou', 'mobile', 'ro', $3, 1000, 0, 500)`,
      [`e2e-digest-${n}`, ago, clicks],
    );
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  await db.query(`DELETE FROM "Setting" WHERE key LIKE 'growth.digest%'`);
  await row(1, 3, 20); // the last 7 days: 20 clicks
  await row(2, 10, 100); // the 7 days before: 100 clicks -> -80 %
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/digest');
    const findings = page.getByTestId('digest-findings');
    await expect(findings).toContainText('80%-kal esett', { timeout: 30_000 });
    await expect(findings.locator('[data-severity="critical"]')).toHaveCount(1);
    await expect(page.getByTestId('digest-subject')).toContainText('reggeli összefoglaló');
    await expect(page.getByTestId('digest-preview')).toBeVisible();
    await expect(page.getByTestId('digest-last')).toContainText('még nem volt');

    // Off by default; the owner switches it on.
    const enabled = page.getByLabel('Napi összefoglaló küldése');
    await expect(enabled).not.toBeChecked();
    await enabled.check();
    await clickUntil(
      page.getByTestId('digest-form').getByRole('button', { name: 'Mentés' }),
      page.getByTestId('digest-form').getByText('Mentve'),
      5000,
    );
    await page.reload();
    await expect(page.getByLabel('Napi összefoglaló küldése')).toBeChecked();

    // A test goes to the signed-in owner only (the mock transport outside production).
    await clickUntil(
      page.getByTestId('digest-test'),
      page.getByTestId('digest-test-result'),
      15_000,
    );
    await expect(page.getByTestId('digest-test-result')).toContainText('Elküldve');

    // An operator may look, not switch it on.
    const ctx = await browser.newContext();
    const opPage = await ctx.newPage();
    await login(opPage, operator.email, operator.secret);
    await opPage.goto('/admin/growth/digest');
    await expect(opPage.getByTestId('digest-findings')).toBeVisible({ timeout: 30_000 });
    await expect(opPage.getByTestId('digest-form')).toHaveCount(0);
    await ctx.close();
  } finally {
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "Setting" WHERE key LIKE 'growth.digest%'`);
    await deleteAdmin(owner.id);
    await deleteAdmin(operator.id);
  }
});

test('Opportunities: rules over the collected rows are listed with their evidence; an operator can read them', async ({
  page,
}) => {
  const operator = await createAdmin('OPERATOR', { enrolled: true });
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  const row = (
    n: number,
    ago: number,
    pageUrl: string,
    query: string,
    clicks: number,
    impr: number,
    position: number,
  ) =>
    db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ($1, ${today} - $2::int, $3, $4, 'rou', 'mobile', 'ro', $5, $6, 0, $7)`,
      [`e2e-opp-${n}`, ago, pageUrl, query, clicks, impr, position],
    );
  const roPath = (
    await db.query(
      `SELECT slug FROM "ProductTranslation" WHERE locale = 'ro' ORDER BY slug LIMIT 1`,
    )
  ).rows[0].slug as string;
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  await db.query(`DELETE FROM "NotFoundLog" WHERE path LIKE '/p/e2e-opp-%'`);
  // 400 impressions, 2 clicks at position 3 -> a CTR gap; position 8 on another page -> near the first page;
  // the same query on two pages -> cannibalization.
  await row(1, 3, '/e2e-opp-gap', 'e2e opp gap query', 2, 400, 300);
  await row(2, 4, '/e2e-opp-near', 'e2e opp near query', 3, 300, 800);
  await row(3, 5, '/e2e-opp-a', 'e2e opp shared query', 10, 300, 400);
  await row(4, 5, '/e2e-opp-b', 'e2e opp shared query', 5, 100, 900);
  // a 404 that looks like a real product address
  await db.query(`INSERT INTO "NotFoundLog" (id, path, count) VALUES ($1, $2, 9)`, [
    'e2e-opp-nf',
    `/p/${roPath.split('-').slice(0, -1).join('-')}`,
  ]);
  try {
    await login(page, operator.email, operator.secret);
    // each rule is checked through its filter: the unfiltered list shows only the biggest 50
    const open = async (rule: string) => {
      await page.goto(`/admin/growth/opportunities?rule=${rule}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(page.getByTestId('opp-list')).toBeVisible({ timeout: 30_000 });
    };
    const card = (rule: string, text: string) =>
      page.locator(`[data-testid="opp-card"][data-rule="${rule}"]`, { hasText: text });
    await open('ctr_gap');
    await expect(card('ctr_gap', 'e2e opp gap query')).toContainText('CTR 0,50%');
    await open('near_first_page');
    await expect(card('near_first_page', 'e2e opp near query')).toBeVisible();
    await open('cannibalization');
    await expect(card('cannibalization', 'e2e opp shared query')).toContainText('2 saját oldal');
    await expect(
      page.locator('[data-testid="opp-card"]:not([data-rule="cannibalization"])'),
    ).toHaveCount(0);
    await open('redirect_404');
    const nf = `/p/${roPath.split('-').slice(0, -1).join('-')}`;
    await expect(
      page.locator(`[data-testid="opp-card"][data-key="redirect_404:${nf}"]`),
    ).toContainText(`/p/${roPath}`);
  } finally {
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "NotFoundLog" WHERE id = 'e2e-opp-nf'`);
    await deleteAdmin(operator.id);
  }
});

test('SEO suggestions: "generate now" turns the top opportunity into inbox recommendations; approving writes the meta', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const started = new Date();
  const p = (
    await db.query(
      `SELECT pt.id, pt.slug, pt.name, pt."seoDescription", pt."seoTitle"
         FROM "ProductTranslation" pt JOIN "Product" pr ON pr.id = pt."productId"
        WHERE pt.locale = 'ro' AND pr.status = 'ACTIVE' ORDER BY pt.slug LIMIT 1`,
    )
  ).rows[0] as {
    id: string;
    slug: string;
    name: string;
    seoDescription: string | null;
    seoTitle: string | null;
  };
  const url = `/p/${p.slug}`;
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  await db.query(`DELETE FROM "Recommendation" WHERE evidence->>'key' IN ($1, $2)`, [
    `ctr_gap:${url}`,
    `weak_meta:${url}`,
  ]);
  await db.query(
    `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
     VALUES ('e2e-seo-1', ${today} - 3, $1, 'e2e seo query', 'rou', 'mobile', 'ro', 0, 20000, 0, 100)`,
    [url],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/opportunities', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('seo-generate')).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId('seo-generate').click({ timeout: 2000 });
      await expect
        .poll(
          async () =>
            (
              await db.query(`SELECT 1 FROM "Recommendation" WHERE evidence->>'key' = $1`, [
                `ctr_gap:${url}`,
              ])
            ).rowCount,
          { timeout: 20_000 },
        )
        .toBeGreaterThan(0);
    }).toPass({ timeout: 90_000 });
    await expect(page.getByTestId('seo-generate-form').getByRole('status')).toContainText(
      'javaslat készült',
    );

    const recs = (
      await db.query(
        `SELECT type, source, status, proposed FROM "Recommendation" WHERE evidence->>'key' = $1 ORDER BY proposed->>'field'`,
        [`ctr_gap:${url}`],
      )
    ).rows;
    expect(recs.map((r) => r.proposed.field)).toEqual(['seoDescription', 'seoTitle']);
    expect(recs.every((r) => r.source === 'ai' && r.status === 'new')).toBe(true);
    const description = recs[0].proposed.text as string;
    expect(description.length).toBeGreaterThanOrEqual(120);
    expect(description.length).toBeLessThanOrEqual(160);

    // the owner approves the description in the inbox: it becomes the product's meta description
    await page.goto('/admin/growth/recommendations', { waitUntil: 'domcontentloaded' });
    const card = page
      .locator('[data-testid="rec-card"]', { hasText: p.name })
      .filter({ hasText: 'Meta-leírás' })
      .first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await card.getByTestId('rec-approve').click({ timeout: 2000 });
      await expect
        .poll(
          async () =>
            (
              await db.query(
                `SELECT "seoDescription" AS d FROM "ProductTranslation" WHERE id = $1`,
                [p.id],
              )
            ).rows[0].d,
          { timeout: 4000 },
        )
        .toBe(description);
    }).toPass({ timeout: 30_000 });
  } finally {
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "Recommendation" WHERE source = 'ai' AND "createdAt" >= $1`, [
      started,
    ]);
    await db.query(`DELETE FROM "SuggestionJob" WHERE "createdAt" >= $1`, [started]);
    await db.query(
      `UPDATE "ProductTranslation" SET "seoDescription" = $2, "seoTitle" = $3 WHERE id = $1`,
      [p.id, p.seoDescription, p.seoTitle],
    );
    await deleteAdmin(owner.id);
  }
});

test('Measurement: an applied meta change is measured against the days before it, and a clear result becomes a lesson', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const p = (
    await db.query(
      `SELECT pt.id, pt."productId", pt.slug, pt."seoDescription"
         FROM "ProductTranslation" pt JOIN "Product" pr ON pr.id = pt."productId"
        WHERE pt.locale = 'ro' AND pr.status = 'ACTIVE' ORDER BY pt.slug LIMIT 1`,
    )
  ).rows[0] as { id: string; productId: string; slug: string; seoDescription: string | null };
  const recId = 'e2e-measure-1';
  const title = 'E2E measurement meta rewrite';
  const url = `/p/${p.slug}`;
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  const before = (await db.query(`SELECT "updatedAt" FROM "Product" WHERE id = $1`, [p.productId]))
    .rows[0].updatedAt as Date;
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  await db.query(`DELETE FROM "Recommendation" WHERE id = $1`, [recId]);
  await db.query(
    `INSERT INTO "Recommendation" (id, area, type, risk, title, proposed, evidence, source)
     VALUES ($1, 'seo', 'meta_rewrite', 'medium', $2, $3::jsonb, '{}'::jsonb, 'ai')`,
    [
      recId,
      title,
      JSON.stringify({
        kind: 'product',
        id: p.productId,
        locale: 'ro',
        field: 'seoDescription',
        text: 'E2E measured description for the product page.',
      }),
    ],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/recommendations', { waitUntil: 'domcontentloaded' });
    const card = page.locator('[data-testid="rec-card"]', { hasText: title });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await card.getByTestId('rec-approve').click({ timeout: 2000 });
      await expect
        .poll(
          async () =>
            (await db.query(`SELECT status FROM "Recommendation" WHERE id = $1`, [recId])).rows[0]
              .status,
          { timeout: 4000 },
        )
        .toBe('applied');
    }).toPass({ timeout: 30_000 });

    // applying makes the change visible: the product's lastmod moved
    const after = (await db.query(`SELECT "updatedAt" FROM "Product" WHERE id = $1`, [p.productId]))
      .rows[0].updatedAt as Date;
    expect(after.getTime()).toBeGreaterThan(before.getTime());

    // thirty days pass: the change is two days overdue for its measurement, and the page did better
    await db.query(
      `UPDATE "Recommendation" SET "appliedAt" = now() - interval '30 days', "measureAt" = now() - interval '2 days' WHERE id = $1`,
      [recId],
    );
    await db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ('e2e-meas-b', ${today} - 45, $1, 'e2e measure', 'rou', 'mobile', 'ro', 20, 1000, 200, 800),
              ('e2e-meas-a', ${today} - 15, $1, 'e2e measure', 'rou', 'mobile', 'ro', 40, 1000, 400, 800)`,
      [url],
    );
    await page.goto('/admin/growth/recommendations?view=results', {
      waitUntil: 'domcontentloaded',
    });
    const done = page.locator('[data-testid="rec-card"]', { hasText: title });
    await expect(done).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await done.getByTestId('rec-measure').click({ timeout: 2000 });
      await expect
        .poll(
          async () =>
            (await db.query(`SELECT status FROM "Recommendation" WHERE id = $1`, [recId])).rows[0]
              .status,
          { timeout: 4000 },
        )
        .toBe('measured');
    }).toPass({ timeout: 30_000 });

    const outcome = (await db.query(`SELECT outcome FROM "Recommendation" WHERE id = $1`, [recId]))
      .rows[0].outcome;
    expect(outcome).toMatchObject({ result: 'improved', clicksChangePercent: 100, path: url });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('rec-outcome-result').first()).toBeVisible({ timeout: 30_000 });
    await expect(
      page
        .locator('[data-testid="rec-card"]', { hasText: title })
        .getByTestId('rec-outcome-result'),
    ).toHaveText('Javult');

    // the clear result became a lesson (mock AI), kept for the prompts
    const notes = await db.query(
      `SELECT area, insight FROM "LearningNote" WHERE evidence->>'recommendationId' = $1`,
      [recId],
    );
    expect(notes.rowCount).toBe(1);
    expect(notes.rows[0].area).toBe('seo');
  } finally {
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "Recommendation" WHERE id = $1`, [recId]);
    await db.query(`DELETE FROM "LearningNote" WHERE evidence->>'recommendationId' = $1`, [recId]);
    await db.query(`UPDATE "ProductTranslation" SET "seoDescription" = $2 WHERE id = $1`, [
      p.id,
      p.seoDescription,
    ]);
    await deleteAdmin(owner.id);
  }
});

test('Weekly SEO report: "make the report now" writes a summary and lists the biggest opportunity as a to-do', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  const p = (
    await db.query(
      `SELECT pt.slug FROM "ProductTranslation" pt JOIN "Product" pr ON pr.id = pt."productId"
        WHERE pt.locale = 'ro' AND pr.status = 'ACTIVE' ORDER BY pt.slug LIMIT 1`,
    )
  ).rows[0] as { slug: string };
  const url = `/p/${p.slug}`;
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  const saved = (await db.query(`SELECT value FROM "Setting" WHERE key = 'growth.weeklyReport'`))
    .rows[0] as { value: unknown } | undefined;
  await db.query(`DELETE FROM "Setting" WHERE key = 'growth.weeklyReport'`);
  await db.query(`DELETE FROM "SearchQueryDaily"`);
  await db.query(
    `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
     VALUES ('e2e-weekly-1', ${today} - 3, $1, 'e2e weekly query', 'rou', 'mobile', 'ro', 0, 90000, 0, 100)`,
    [url],
  );
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/seo-report', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('weekly-empty')).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId('weekly-generate').click({ timeout: 2000 });
      await expect(page.getByTestId('weekly-report')).toBeVisible({ timeout: 8000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('weekly-narrative')).toContainText('kattintások');
    await expect(page.getByTestId('weekly-kpis')).toContainText('Organikus kattintás');
    // the biggest opportunity of the data is the first to-do, with its page address
    await expect(page.getByTestId('weekly-todos').locator('li').first()).toContainText(url);
    expect(await page.getByTestId('weekly-todos').locator('li').count()).toBeLessThanOrEqual(5);
  } finally {
    await db.query(`DELETE FROM "SearchQueryDaily"`);
    await db.query(`DELETE FROM "Setting" WHERE key = 'growth.weeklyReport'`);
    if (saved)
      await db.query(
        `INSERT INTO "Setting" (key, value, "updatedAt") VALUES ('growth.weeklyReport', $1::jsonb, now())`,
        [JSON.stringify(saved.value)],
      );
    await deleteAdmin(owner.id);
  }
});
