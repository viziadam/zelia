import { expect, test, type Page } from '@playwright/test';
import {
  PASSWORD,
  adminRow,
  auditActions,
  createAdmin,
  currentCode,
  db,
  deleteAdmin,
} from './support/admin-users';

async function login(page: Page, email: string, password: string, code = '') {
  await page.goto('/admin/login');
  await page.getByLabel('Jelszó').fill(password);
  await page.getByLabel('E-mail').fill(email);
  if (code) await page.getByLabel('Hitelesítő kód (2FA)').fill(code);
  await page.getByRole('button', { name: 'Belépés' }).click();
}

test.afterAll(async () => {
  await db.end();
});

test('anonymous visitors are sent to the login page', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByRole('heading', { name: 'Bejelentkezés' })).toBeVisible();
});

test('wrong password is rejected without revealing which part was wrong', async ({ page }) => {
  const a = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, a.email, 'nope-nope-nope', currentCode(a.secret));
    await expect(page.locator('form [role=alert]')).toContainText('Hibás e-mail, jelszó vagy kód.');
    await expect(page).toHaveURL(/\/admin\/login$/);
  } finally {
    await deleteAdmin(a.id);
  }
});

test('owner signs in with password + TOTP and reaches the settings area', async ({ page }) => {
  const a = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, a.email, PASSWORD, currentCode(a.secret));
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Üdv, E2E OWNER!')).toBeVisible();
    await page.getByRole('link', { name: 'Beállítások' }).click();
    await expect(page.getByRole('heading', { name: 'Beállítások' })).toBeVisible();
    // audit trail
    expect(await auditActions(a.id)).toContain('admin.login.success');
  } finally {
    await deleteAdmin(a.id);
  }
});

test('operator cannot reach Settings, Integrations or Reports (menu hidden, direct URL forbidden)', async ({
  page,
}) => {
  const a = await createAdmin('OPERATOR', { enrolled: true });
  try {
    await login(page, a.email, PASSWORD, currentCode(a.secret));
    await expect(page).toHaveURL(/\/admin$/);
    const nav = page.getByRole('navigation', { name: 'Admin főmenü' });
    await expect(nav.getByRole('link', { name: 'Rendelések' })).toBeVisible();
    for (const name of ['Beállítások', 'Integrációk', 'Riportok', 'Napló'])
      await expect(nav.getByRole('link', { name })).toHaveCount(0);
    for (const path of ['settings', 'integrations', 'reports', 'audit']) {
      const res = await page.goto(`/admin/${path}`);
      expect(res?.status(), path).toBe(403);
      await expect(page.getByRole('heading', { name: 'Nincs jogosultságod' })).toBeVisible();
    }
    const ok = await page.goto('/admin/products');
    expect(ok?.status()).toBe(200);
  } finally {
    await deleteAdmin(a.id);
  }
});

test('first sign-in forces 2FA enrolment before anything else is reachable', async ({ page }) => {
  const a = await createAdmin('OWNER', { enrolled: false });
  try {
    await login(page, a.email, PASSWORD);
    await expect(page).toHaveURL(/\/admin\/setup-2fa$/);
    await page.goto('/admin/orders');
    await expect(page).toHaveURL(/\/admin\/setup-2fa$/);

    const secret = (await page.locator('code').first().innerText()).trim();
    await page.getByLabel('Hitelesítő kód').fill('000000');
    await page.getByRole('button', { name: 'Megerősítés' }).click();
    await expect(page.getByText('A kód hibás vagy lejárt.')).toBeVisible();

    await page.getByLabel('Hitelesítő kód').fill(currentCode(secret));
    await page.getByRole('button', { name: 'Megerősítés' }).click();
    await expect(page.getByRole('heading', { name: 'Helyreállító kódok' })).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveCount(8);
    await page.getByRole('link', { name: 'Tovább az adminhoz' }).click();
    await expect(page.getByText('Üdv, E2E OWNER!')).toBeVisible();
    const row = await adminRow(a.id);
    expect(row.totpEnabledAt).not.toBeNull();
    expect(row.recoveryCodeHashes).toHaveLength(8);
  } finally {
    await deleteAdmin(a.id);
  }
});

test('language switch to English translates the admin menu', async ({ page }) => {
  const a = await createAdmin('OWNER', { enrolled: true });
  try {
    await login(page, a.email, PASSWORD, currentCode(a.secret));
    await page.getByRole('button', { name: 'Felhasználói menü' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(
      page
        .getByRole('navigation', { name: 'Admin main menu' })
        .getByRole('link', { name: 'Orders' }),
    ).toBeVisible();
  } finally {
    await deleteAdmin(a.id);
  }
});
