import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);
// The measurement table is global state shared with every other spec's page visits.
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, secret: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(PASSWORD);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(secret));
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const total = async () =>
  (await db.query<{ n: number }>(`SELECT coalesce(sum(count), 0)::int AS n FROM "RumBucket"`))
    .rows[0]!.n;

test('a storefront visit reports its vitals once, anonymously, when the tab is hidden', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 800 },
    extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` },
  });
  const page = await ctx.newPage();
  const before = await total();
  const seen: import('@playwright/test').Request[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/rum') && r.method() === 'POST') seen.push(r);
  });
  await page.goto('/ro');
  await page.waitForLoadState('load');
  // The observers are registered when the browser is idle: hide the tab like a leaving visitor until it reports.
  await expect(async () => {
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(seen.length).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
  const request = seen[0]!;
  const body = JSON.parse(request.postData() ?? '{}') as {
    path: string;
    device: string;
    metrics: { name: string; value: number }[];
  };
  expect(body.path).toBe('/');
  expect(body.device).toBe('mobile');
  expect(body.metrics.length).toBeGreaterThan(0);
  expect(Object.keys(body).sort()).toEqual(['device', 'metrics', 'path']);
  expect(request.headers()['cookie']).toBeUndefined();
  await expect.poll(total, { timeout: 15_000 }).toBeGreaterThan(before);
  await ctx.close();
});

test('the beacon endpoint rejects bad payloads and limits the rate per client', async ({
  request,
}) => {
  const post = (data: string, ip: string) =>
    request.post('/api/rum', { data, headers: { 'x-forwarded-for': ip } });
  const ip = `10.${octet()}.${octet()}.${octet()}`;
  expect((await post('not json', ip)).status()).toBe(400);
  expect(
    (await post(JSON.stringify({ path: '/ro', device: 'tv', metrics: [] }), ip)).status(),
  ).toBe(400);
  expect(
    (
      await post(
        JSON.stringify({ path: '/ro', device: 'mobile', metrics: [{ name: 'LCP', value: -5 }] }),
        ip,
      )
    ).status(),
  ).toBe(400);
  expect((await post('x'.repeat(5000), ip)).status()).toBe(413);

  const limited = `10.${octet()}.${octet()}.${octet()}`;
  let last = 0;
  for (let i = 0; i < 35; i += 1) {
    last = (await post('{}', limited)).status();
    if (last === 429) break;
  }
  expect(last).toBe(429);
});

test('the speed tab shows p75 values with ratings from stored counts', async ({ page }) => {
  const admin = await createAdmin('OPERATOR', { enrolled: true });
  const ids = ['e2e-rum-1', 'e2e-rum-2'];
  try {
    // Five days back (real beacons only write today's row). 1000 fast LCP samples and 1000 very slow INP samples: a few extra beacons from other specs cannot flip it.
    await db.query(
      `INSERT INTO "RumBucket" (id, day, metric, "pageType", device, bucket, count) VALUES
       ('e2e-rum-1', (now() at time zone 'utc')::date - 5, 'LCP', 'account', 'desktop', 2, 1000),
       ('e2e-rum-2', (now() at time zone 'utc')::date - 5, 'INP', 'account', 'desktop', 6, 1000)`,
    );
    await login(page, admin.email, admin.secret);
    await page.goto('/admin/seo/speed');
    const row = page.getByTestId('speed-row-account-desktop');
    await expect(row).toBeVisible();
    // Columns: device, LCP, INP, CLS, FCP, TTFB, samples (other specs add a few real beacons to other metrics).
    await expect(row.locator('td').nth(1)).toHaveAttribute('data-rating', 'good');
    await expect(row.locator('td').nth(2)).toHaveAttribute('data-rating', 'poor');
    await expect(row.locator('td').nth(2)).toContainText('1000 ms');
    await expect(page.getByTestId('speed-trend')).toBeVisible();
    await page.getByRole('link', { name: '7 nap' }).click();
    await expect(page).toHaveURL(/days=7/);
    await expect(page.getByTestId('speed-row-account-desktop')).toBeVisible();
  } finally {
    await db.query(`DELETE FROM "RumBucket" WHERE id = ANY($1)`, [ids]);
    await deleteAdmin(admin.id);
  }
});

test('the speed tab refuses anonymous visitors', async ({ request }) => {
  const res = await request.get('/admin/seo/speed', { maxRedirects: 0 });
  expect([301, 302, 303, 307, 308]).toContain(res.status());
  expect(res.headers()['location']).toContain('/admin/login');
});
