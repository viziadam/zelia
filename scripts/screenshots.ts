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
import { PASSWORD, createAdmin, currentCode, deleteAdmin, db } from '../e2e/support/admin-users';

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
  : (SCREENSHOT_TARGETS[sliceId] ?? []);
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

async function main() {
  let server: ChildProcess | undefined;
  let adminId: string | undefined;
  let admin: Awaited<ReturnType<typeof createAdmin>> | undefined;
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
        for (const product of t.addProducts ?? []) {
          await page.goto(`${baseURL}${product}`, { waitUntil: 'networkidle' });
          const add = page
            .getByRole('button', { name: 'Adaugă în coș' })
            .locator('visible=true')
            .first();
          await add.click();
          await page.getByRole('status').filter({ hasText: 'adăugat în coș' }).waitFor();
        }
        await page.goto(`${baseURL}${t.path}`, { waitUntil: 'networkidle' });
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
        console.log(`${outDir}/${t.name}-${width}.png`);
      }
      await context.close();
    }
    await browser.close();
  } finally {
    if (adminId) await deleteAdmin(adminId);
    await db.end();
    server?.kill('SIGTERM');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
