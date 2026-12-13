import { expect, test } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, deleteAdmin } from './support/admin-users';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });

const PATHS = ['/', '/hu', '/en/cart', '/admin/login', '/api/health'];

for (const path of PATHS) {
  test(`baseline security headers on ${path}`, async ({ request }) => {
    const res = await request.get(path);
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('SAMEORIGIN');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['permissions-policy']).toContain('camera=()');
    expect(h['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(h['content-security-policy']).toContain("object-src 'none'");
    expect(h['x-powered-by']).toBeUndefined();
  });
}

test('the admin session cookie is HttpOnly and SameSite', async ({ page, context }) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    const session = (await context.cookies()).filter((c) => /admin\.session$/.test(c.name));
    expect(session.length).toBeGreaterThan(0);
    for (const c of session) {
      expect(c.httpOnly, c.name).toBe(true);
      expect(c.sameSite, c.name).not.toBe('None');
    }
  } finally {
    await deleteAdmin(owner.id);
  }
});

test('admin endpoints refuse anonymous requests', async ({ request }) => {
  for (const path of [
    '/api/admin/orders/export',
    '/api/admin/products/export',
    '/api/admin/newsletter/export',
    '/api/admin/reports/epr',
    '/api/admin/orders/x/invoice',
  ]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect([401, 403, 404, 405], path).toContain(res.status());
    expect(res.status(), path).not.toBe(200);
  }
});
