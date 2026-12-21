import { randomUUID } from 'node:crypto';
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
test.setTimeout(120_000);

const TAG = 'r99';

async function clean() {
  await db.query(`DELETE FROM "Order" WHERE email LIKE '${TAG}-%@example.test'`);
  await db.query(`DELETE FROM "Campaign" WHERE id LIKE '${TAG}%'`);
  await db.query(`DELETE FROM "MetricDaily" WHERE id LIKE '${TAG}-%'`);
  await db.query(`DELETE FROM "LearningNote" WHERE evidence->>'kind' = 'campaign_review'`);
}

async function order(
  n: number,
  o: {
    status?: string;
    total: number;
    refunded?: number;
    campaign: string | null;
    source: string | null;
    medium: string | null;
    channel: string | null;
  },
) {
  await db.query(
    `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty", "shipCity",
       "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "refundedBani", "paymentMethod", "paymentStatus",
       "shippingMethodCode", "shippingMethodName", "termsAcceptedAt", "utmCampaign", "utmSource", "utmMedium", channel, "updatedAt")
     VALUES ($1, $2, $3::"OrderStatus", 'ro', $4, '+40721000111', 'Test', 'Client', 'Cluj', 'Cluj-Napoca',
       'Strada Test 1', '400114', 'HU_SUBJECT_EXEMPT', $5, $5, $6, 'COD', 'COD', 'courier', 'Curier', now(), $7, $8, $9, $10, now())`,
    [
      `${TAG}${n}-${randomUUID().slice(0, 8)}`,
      `${TAG}-pub-${n}-${randomUUID().slice(0, 8)}`,
      o.status ?? 'CONFIRMED',
      `${TAG}-${n}@example.test`,
      o.total,
      o.refunded ?? 0,
      o.campaign,
      o.source,
      o.medium,
      o.channel,
    ],
  );
}

test('Campaign report: revenue from tagged orders against ad cost, per campaign and channel, plus the monthly review', async ({
  page,
}) => {
  await clean();
  await db.query(
    `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", status, channels, "utmCampaign", "budgetBani", "updatedAt")
     VALUES ('${TAG}c1', 'Primăvara 2031', 'sales', now(), now() + interval '10 days', 'running',
             ARRAY['ads_google','email'], 'primavara-2031', 150000, now())`,
  );
  const g = { campaign: 'primavara-2031', source: 'google', medium: 'cpc', channel: 'paid' };
  await order(1, { ...g, total: 20_000 });
  await order(2, { ...g, total: 30_000, refunded: 5000 });
  await order(3, { ...g, total: 99_000, status: 'CANCELLED' });
  await order(4, {
    campaign: 'primavara-2031',
    source: 'brevo',
    medium: 'email',
    channel: 'email',
    total: 12_000,
  });
  await order(5, {
    campaign: 'primavara-2031',
    source: 'facebook',
    medium: 'paid_social',
    channel: 'paid',
    total: 8000,
  });
  await order(6, { ...g, campaign: 'necunoscut', total: 4000 });
  await order(7, { campaign: null, source: null, medium: null, channel: 'direct', total: 7000 });
  const cost = (id: string, platform: string, campaign: string, name: string, v: number) =>
    db.query(
      `INSERT INTO "MetricDaily" (id, date, source, metric, dims, "dimsKey", value)
       VALUES ($1, (now() at time zone 'Europe/Bucharest')::date, 'ads', 'cost_bani', $2::jsonb, $3, $4)`,
      [
        `${TAG}-${id}`,
        JSON.stringify({ platform, campaign, name }),
        `platform=${platform}|campaign=${campaign}`,
        v,
      ],
    );
  await cost('g', 'google_ads', 'r99-1', 'Primăvara 2031 – Search RO', 9000);
  await cost('m', 'meta', 'r99-2', 'Primăvara 2031 – Meta RO', 3000);
  await cost('x', 'google_ads', 'r99-3', 'Altceva', 1500);

  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, owner.email, owner.secret);
    await page.goto('/admin/growth/campaign-report', { waitUntil: 'domcontentloaded' });
    const totals = page.getByTestId('report-totals');
    await expect(totals).toBeVisible({ timeout: 60_000 });
    // the report of the month reads the whole shop, so assert the fixture's share, not the absolute totals
    const campaign = page.locator(`[data-testid="report-campaign"][data-campaign="${TAG}c1"]`);
    await expect(campaign).toBeVisible();
    await expect(campaign.getByTestId('report-campaign-revenue')).toContainText('650,00');
    await expect(campaign.getByTestId('report-campaign-roas')).toContainText('442%');
    await expect(campaign).toContainText('Google-hirdetés: 2 · 450,00 lej · 90,00 lej · 500%');
    await expect(campaign).toContainText('Meta-hirdetés: 1 · 80,00 lej · 30,00 lej · 267%');
    await expect(campaign).toContainText('E-mail: 1 · 120,00 lej');
    // the unknown campaign tag and the unmapped ad campaign stay apart
    await expect(page.getByTestId('report-unassigned')).toContainText('1 rendelés');
    await expect(page.getByTestId('report-unassigned')).toContainText('40,00 lej');
    await expect(page.getByTestId('report-unassigned')).toContainText('15,00 lej');
    const google = page.locator('[data-testid="report-channel"][data-channel="ads_google"]');
    await expect(google).toBeVisible();

    // the monthly review writes one lesson (mock AI) for the strategy area
    await expect(async () => {
      await page.getByTestId('report-review').click({ timeout: 2000 });
      await expect(page.getByTestId('report-lesson')).toBeVisible({ timeout: 15_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('report-lesson')).toContainText('In this case');
    const notes = await db.query(
      `SELECT area, active FROM "LearningNote" WHERE evidence->>'kind' = 'campaign_review'`,
    );
    expect(notes.rows).toEqual([{ area: 'strategy', active: true }]);
    // reviewing again replaces it, it does not pile up
    await expect(async () => {
      await page.getByTestId('report-review').click({ timeout: 2000 });
      await expect(page.getByTestId('report-review')).toBeEnabled({ timeout: 15_000 });
    }).toPass({ timeout: 60_000 });
    const active = await db.query(
      `SELECT count(*)::int AS n FROM "LearningNote" WHERE evidence->>'kind' = 'campaign_review' AND active`,
    );
    expect(active.rows[0].n).toBe(1);
    const audit = await db.query(
      `SELECT 1 FROM "AuditLog" WHERE action = 'campaign_report.review' AND "adminUserId" = $1`,
      [owner.id],
    );
    expect(audit.rowCount).toBeGreaterThan(0);
  } finally {
    await clean();
    await deleteAdmin(owner.id);
  }
});
