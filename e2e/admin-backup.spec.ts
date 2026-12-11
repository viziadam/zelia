import { rm } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { PASSWORD, createAdmin, currentCode, db, deleteAdmin } from './support/admin-users';
import { clickUntil } from './support/hydration';

const octet = () => Math.floor(Math.random() * 200) + 20;
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } });
test.setTimeout(120_000);

test('the owner starts a manual backup and sees it in the list; the action is audited', async ({
  page,
}) => {
  const owner = await createAdmin('OWNER', { enrolled: true });
  let created: string | null = null;
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Jelszó').fill(PASSWORD);
    await page.getByLabel('E-mail').fill(owner.email);
    await page.getByLabel('Hitelesítő kód (2FA)').fill(currentCode(owner.secret));
    await page.getByRole('button', { name: 'Belépés' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/admin/settings/backup');
    await expect(page.getByRole('heading', { name: 'Adatbázis-mentés' })).toBeVisible();
    // the backup runs once per click; a second click only makes another file, so retrying is safe
    const done = page
      .getByRole('status')
      .filter({ hasText: /Mentés kész: shop-\d{8}-\d{6}\.dump/ });
    await clickUntil(page.getByRole('button', { name: 'Mentés most' }), done, 15_000);
    created = /(shop-\d{8}-\d{6}\.dump)/.exec((await done.textContent()) ?? '')?.[1] ?? null;
    expect(created).not.toBeNull();
    await expect(page.getByTestId('last-backup')).toContainText('Utolsó mentés:');
    await expect(page.getByText(created!, { exact: true })).toBeVisible();

    const audit = await db.query(
      `SELECT 1 FROM "AuditLog" WHERE action = 'backup.manual' AND "adminUserId" = $1`,
      [owner.id],
    );
    expect(audit.rowCount).toBeGreaterThan(0);
  } finally {
    // the dev server writes into ./backups (gitignored): remove what this test created
    if (created) await rm(path.join(process.cwd(), 'backups', created), { force: true });
    await deleteAdmin(owner.id);
  }
});
