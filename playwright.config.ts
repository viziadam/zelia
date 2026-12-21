import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: process.env.CI ? `pnpm start -p ${port}` : `pnpm dev -p ${port}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Small pages so the seed (a few dozen products) exercises pagination and "load more".
    env: {
      CATALOG_PAGE_SIZE: '4',
      GOOGLE_OAUTH_MOCK: '1',
      META_MOCK: '1',
      AI_MOCK: '1',
      BREVO_MOCK: '1',
      ADS_MOCK: '1',
    },
  },
});
