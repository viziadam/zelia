/**
 * Playwright screenshots for the visual check (AGENTS.md step 6).
 * Usage: pnpm screenshots <slice-id> [path ...]   e.g. pnpm screenshots S0.3
 * Starts `next dev` on SCREENSHOT_PORT unless BASE_URL points to a running server.
 * Output: docs/progress/<slice-id>/<page>-<390|1440>.png (Romanian, the default locale).
 */
import 'dotenv/config';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { CONSENT_COOKIE, makeConsent } from '../src/lib/consent';
import { SCREENSHOT_TARGETS, type ScreenshotTarget } from './screenshot-targets';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PASSWORD, createAdmin, currentCode, deleteAdmin, db } from '../e2e/support/admin-users';
import { seedOrder } from '../e2e/support/orders';

/** Orders created for screenshots of the admin order pages and removed again afterwards. */
const DEMO_ORDERS: Record<string, Parameters<typeof seedOrder>[2]> = {
  shipped: {
    method: 'CARD',
    status: 'SHIPPED',
    paymentStatus: 'PAID',
    trackingNumber: 'AWB123456',
  },
  cod: { method: 'COD', status: 'CONFIRMED', paymentStatus: 'COD' },
};

const [sliceId, ...extraPaths] = process.argv.slice(2);
if (!sliceId) {
  console.error('usage: pnpm screenshots <slice-id> [path ...]');
  process.exit(1);
}
const targets: ScreenshotTarget[] = extraPaths.length
  ? extraPaths.map((p) => ({
      path: p,
      name: p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home',
    }))
  : (SCREENSHOT_TARGETS[sliceId as string] ?? []);
const port = Number(process.env.SCREENSHOT_PORT ?? 3200);
const baseURL = process.env.BASE_URL ?? `http://localhost:${port}`;

async function waitForServer(url: string, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not start: ${url}`);
}

/** A throw-away customer with an address, two seeded orders and two favourites (removed afterwards). */
async function seedScreenshotCustomer(linkedOrders: string[]) {
  const id = randomUUID();
  const email = `screenshots-${Date.now().toString(36)}@example.test`;
  await db.query(
    `INSERT INTO "Customer" (id, email, "passwordHash", "firstName", "lastName", phone, locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, $3, 'Ana', 'Popescu', '+40721234567', 'ro', '{}', false, now())`,
    [id, email, await bcrypt.hash(PASSWORD, 4)],
  );
  await db.query(
    `INSERT INTO "Address" (id, "customerId", "firstName", "lastName", phone, county, city, street, details, "postalCode", "isDefault")
     VALUES ($1, $2, 'Ana', 'Popescu', '+40721234567', 'Cluj', 'Cluj-Napoca', 'Strada Memorandumului 10', 'Bl. 2, ap. 5', '400114', true)`,
    [randomUUID(), id],
  );
  const orders = await db.query(
    `SELECT id FROM "Order" WHERE "customerId" IS NULL ORDER BY number LIMIT 2`,
  );
  for (const row of orders.rows) linkedOrders.push(row.id);
  await db.query(`UPDATE "Order" SET "customerId" = $1 WHERE id = ANY($2)`, [id, linkedOrders]);
  // loyalty: points earned long ago (usable), a welcome bonus and an order still pending
  const account = randomUUID();
  await db.query(`INSERT INTO "LoyaltyAccount" (id, "customerId") VALUES ($1, $2)`, [account, id]);
  await db.query(
    `INSERT INTO "LoyaltyLedgerEntry" (id, "accountId", type, points, reason, "availableAt", "expiresAt", "createdAt") VALUES
       ($1, $4, 'ADJUST', 50, 'registration_bonus', NULL, now() + interval '10 months', now() - interval '60 days'),
       ($2, $4, 'EARN_AVAILABLE', 600, NULL, now() - interval '30 days', now() + interval '11 months', now() - interval '45 days'),
       ($3, $4, 'EARN_PENDING', 85, NULL, now() + interval '9 days', now() + interval '12 months', now() - interval '5 days')`,
    [randomUUID(), randomUUID(), randomUUID(), account],
  );
  const wishlistId = randomUUID();
  await db.query(`INSERT INTO "Wishlist" (id, "customerId") VALUES ($1, $2)`, [wishlistId, id]);
  await db.query(
    `INSERT INTO "WishlistItem" ("wishlistId", "productId")
     SELECT $1, id FROM "Product" WHERE status = 'ACTIVE' ORDER BY sku LIMIT 3`,
    [wishlistId],
  );
  return { id, email };
}

async function main() {
  let server: ChildProcess | undefined;
  let adminId: string | undefined;
  let admin: Awaited<ReturnType<typeof createAdmin>> | undefined;
  let customer: { id: string; email: string } | undefined;
  const linkedOrders: string[] = [];
  const demoOrders = new Map<string, string>();
  if (!process.env.BASE_URL) {
    server = spawn('pnpm', ['exec', 'next', 'dev', '-p', String(port)], {
      stdio: 'ignore',
      detached: false,
    });
  }
  try {
    await waitForServer(`${baseURL}/api/health`);
    const outDir = `docs/progress/${sliceId}`;
    mkdirSync(outDir, { recursive: true });
    const browser = await chromium.launch();
    for (const width of [390, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        deviceScaleFactor: 1,
        locale: 'ro-RO',
        reducedMotion: 'reduce',
      });
      // Necessary-only consent, so the cookie banner does not cover the page in screenshots.
      await context.addCookies([
        {
          name: CONSENT_COOKIE,
          value: encodeURIComponent(JSON.stringify(makeConsent(false, false, 0))),
          url: baseURL,
        },
      ]);
      const page = await context.newPage();
      let loggedIn = false;
      let signedIn = false;
      for (const t of targets) {
        if (t.auth === 'admin' && !loggedIn) {
          admin ??= await createAdmin('OWNER', { enrolled: true });
          adminId = admin.id;
          loggedIn = true;
          await page.goto(`${baseURL}/admin/login`, { waitUntil: 'networkidle' });
          await page.getByLabel('E-mail').fill(admin.email);
          await page.getByLabel('Jelszó').fill(PASSWORD);
          await page.getByLabel(/2FA/).fill(currentCode(admin.secret, width === 390 ? 0 : 1));
          await page.getByRole('button', { name: 'Belépés' }).click();
          await page.waitForURL(`${baseURL}/admin`);
        }
        if (t.auth === 'customer' && !customer) {
          customer = await seedScreenshotCustomer(linkedOrders);
        }
        if (t.auth === 'customer' && !signedIn) {
          signedIn = true;
          await page.goto(`${baseURL}/cont/autentificare`, { waitUntil: 'networkidle' });
          await page.getByLabel('E-mail', { exact: true }).fill(customer!.email);
          await page.getByLabel('Parolă', { exact: true }).fill(PASSWORD);
          await page.getByRole('button', { name: 'Intră în cont' }).click();
          await page.waitForURL(`${baseURL}/cont`);
        }
        await t.before?.();
        for (const product of t.addProducts ?? []) {
          await page.goto(`${baseURL}${product}`, { waitUntil: 'networkidle' });
          const add = page
            .getByRole('button', { name: 'Adaugă în coș' })
            .locator('visible=true')
            .first();
          await add.click();
          await page.getByRole('status').filter({ hasText: 'adăugat în coș' }).waitFor();
        }
        let path = t.path;
        const demo = /\{\{orderId:([a-z]+)\}\}/.exec(path);
        if (demo) {
          const tag = demo[1]!;
          if (!demoOrders.has(tag)) {
            const spec = DEMO_ORDERS[tag];
            if (!spec) throw new Error(`Unknown demo order "${tag}"`);
            demoOrders.set(tag, (await seedOrder('shot', tag, spec)).id);
          }
          path = path.replace(demo[0], demoOrders.get(tag)!);
        }
        if (path.includes('{{firstProductId}}')) {
          const first = await db.query<{ id: string }>(
            `SELECT p.id FROM "Product" p JOIN "ProductTranslation" t ON t."productId" = p.id AND t.locale = 'ro'
             WHERE p.status = 'ACTIVE' ORDER BY p.sku LIMIT 1`,
          );
          path = path.replace('{{firstProductId}}', first.rows[0]!.id);
        }
        for (const [token, table] of [
          ['categoryId', 'Category'],
          ['attributeId', 'Attribute'],
        ] as const) {
          const m = path.match(new RegExp(`\\{\\{${token}:([a-z0-9-]+)\\}\\}`));
          if (m) {
            const row = await db.query<{ id: string }>(`SELECT id FROM "${table}" WHERE key = $1`, [
              m[1],
            ]);
            path = path.replace(m[0], row.rows[0]!.id);
          }
        }
        await page.goto(`${baseURL}${path}`, { waitUntil: 'networkidle' });
        if (t.click) {
          await page.getByRole('tab', { name: t.click }).click();
        }
        if (t.steps) await t.steps(page);
        if (t.typeSearch) {
          // Mobile keeps the search inside the menu drawer; desktop shows it in the header.
          const box = page.getByRole('combobox', { name: 'Caută' }).locator('visible=true').first();
          if (!(await box.isVisible())) {
            await page.getByRole('button', { name: 'Meniu', exact: true }).click();
          }
          const field = page
            .getByRole('combobox', { name: 'Caută' })
            .locator('visible=true')
            .first();
          await field.pressSequentially(t.typeSearch);
          await page.getByRole('listbox').getByRole('option').first().waitFor();
        }
        await page.screenshot({ path: `${outDir}/${t.name}-${width}.png`, fullPage: true });
        await t.after?.();
        console.log(`${outDir}/${t.name}-${width}.png`);
      }
      await context.close();
    }
    await browser.close();
  } finally {
    if (linkedOrders.length) {
      await db.query(`UPDATE "Order" SET "customerId" = NULL WHERE id = ANY($1)`, [linkedOrders]);
    }
    if (customer) {
      await db.query(`DELETE FROM "Customer" WHERE id = $1`, [customer.id]);
    }
    if (demoOrders.size) {
      await db.query(`DELETE FROM "Order" WHERE id = ANY($1)`, [[...demoOrders.values()]]);
    }
    for (const t of SCREENSHOT_TARGETS[sliceId as string] ?? [])
      await t.after?.().catch(() => undefined);
    if (adminId) await deleteAdmin(adminId);
    await db.end();
    server?.kill('SIGTERM');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
