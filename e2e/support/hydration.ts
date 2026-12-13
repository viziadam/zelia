import { expect, type Locator } from '@playwright/test';

/**
 * Clicks `target` and retries the click until `outcome` holds. A click that lands before React has
 * hydrated the page is silently lost, so a plain click followed by an assertion is flaky.
 * Only use it for clicks that are safe to repeat (form validation, opening a form, a read-only send).
 */
export async function clickUntil(target: Locator, outcome: Locator, timeout = 1500) {
  await expect(async () => {
    await target.click();
    await expect(outcome).toBeVisible({ timeout });
  }).toPass();
}
