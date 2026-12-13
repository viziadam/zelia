import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });

const PRODUCT = '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg';

/** Collects every Content-Security-Policy violation the browser reports on the page (also after navigations). */
async function watchViolations(page: Page) {
  const messages: string[] = [];
  page.on('console', (m) => {
    if (/content security policy/i.test(m.text())) messages.push(m.text());
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(
        `${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`,
      ),
    );
  });
  return async () => [
    ...messages,
    ...((await page.evaluate(
      () => (window as unknown as { __csp?: string[] }).__csp ?? [],
    )) as string[]),
  ];
}

test('pages carry a policy with a fresh nonce, and the scripts use it', async ({ request }) => {
  const get = async () => {
    const res = await request.get('/', { headers: { cookie: 'NEXT_LOCALE=ro' } });
    const csp = res.headers()['content-security-policy'] ?? '';
    return { csp, html: await res.text() };
  };
  const a = await get();
  const b = await get();
  const nonce = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1] ?? '';
  expect(nonce(a.csp)).not.toBe('');
  expect(nonce(a.csp)).not.toBe(nonce(b.csp));
  const scriptSrc = a.csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
  expect(scriptSrc).not.toContain("'unsafe-inline'");
  expect(scriptSrc).toContain("'strict-dynamic'");
  // every executable script in the page carries this request's nonce
  const executable = [...a.html.matchAll(/<script\b([^>]*)>/g)]
    .map((m) => m[1]!)
    .filter((attrs) => !/type="application\/ld\+json"/.test(attrs));
  expect(executable.length).toBeGreaterThan(3);
  for (const attrs of executable) expect(attrs).toContain(`nonce="${nonce(a.csp)}"`);
});

test('the main storefront pages open without a single policy violation', async ({ page }) => {
  test.setTimeout(120_000);
  const violations = await watchViolations(page);
  // put something in the cart so the cart and checkout pages are real
  await page.goto(PRODUCT);
  const add = page.getByRole('button', { name: 'Adaugă în coș', exact: true }).first();
  await expect(async () => {
    await add.click();
    await expect(page.getByRole('status').filter({ hasText: /adăugat în coș/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  for (const path of [
    '/',
    '/hu',
    '/en',
    '/genti',
    PRODUCT,
    '/cos',
    '/finalizare-comanda',
    '/cautare?q=geanta',
    '/cont/autentificare',
    '/pagini/retur-si-rambursare',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    // the cookie banner, the menus and the lazy header parts have all run by now
    expect(await violations(), path).toEqual([]);
  }
});

test('an injected inline script without the nonce does not run', async ({ page }) => {
  // Simulates an XSS hole: the server's HTML gets a parser-inserted inline script with no nonce.
  await page.route('**/', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const res = await route.fetch();
    const html = (await res.text()).replace(
      '</body>',
      '<script>window.__injected = true</script></body>',
    );
    return route.fulfill({ response: res, body: html });
  });
  const violations = await watchViolations(page);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(
    await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected),
  ).toBe(undefined);
  expect((await violations()).some((v) => v.includes('script-src'))).toBe(true);
});

test('the admin pages open without a policy violation either', async ({ page }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    const violations = await watchViolations(page);
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    for (const path of ['/admin', '/admin/orders', '/admin/products', '/admin/content/pages']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await violations(), path).toEqual([]);
    }
  } finally {
    await deleteAdmin(owner.id);
  }
});
