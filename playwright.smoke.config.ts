import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests against an already running stack (the Docker containers in CI, or any deployed shop):
 * `SMOKE_BASE_URL=https://example.ro pnpm test:smoke`. No dev server is started. The admin step needs
 * DATABASE_URL (to create a throw-away admin with a known TOTP secret) and the stack's APP_ENCRYPTION_KEY.
 */
export default defineConfig({
  testDir: './e2e-smoke',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env.SMOKE_BASE_URL ?? 'http://localhost:3000',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  outputDir: 'test-results-smoke',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
