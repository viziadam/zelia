/**
 * Playwright screenshots for the visual check (AGENTS.md step 6).
 * Usage: pnpm screenshots <slice-id> [path ...]   e.g. pnpm screenshots S0.3
 * Starts `next dev` on SCREENSHOT_PORT unless BASE_URL points to a running server.
 * Output: docs/progress/<slice-id>/<page>-<390|1440>.png (Romanian, the default locale).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { SCREENSHOT_TARGETS } from './screenshot-targets';

const [sliceId, ...extraPaths] = process.argv.slice(2);
if (!sliceId) {
  console.error('usage: pnpm screenshots <slice-id> [path ...]');
  process.exit(1);
}
const targets = extraPaths.length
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
      const page = await context.newPage();
      for (const t of targets) {
        await page.goto(`${baseURL}${t.path}`, { waitUntil: 'networkidle' });
        await page.screenshot({ path: `${outDir}/${t.name}-${width}.png`, fullPage: true });
        console.log(`${outDir}/${t.name}-${width}.png`);
      }
      await context.close();
    }
    await browser.close();
  } finally {
    server?.kill('SIGTERM');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
