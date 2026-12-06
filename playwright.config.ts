import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:4173';

// The user's own devices: a MacBook Pro 16 (CSS 1728x1117 at DPR 2) and an iPhone 17 Pro (402x874 pt, DPR 3;
// Playwright's closest profile is 'iPhone 16 Pro', the same point size). Phones run on WebKit, like iOS Safari.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', testIgnore: /portrait\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } } },
    {
      name: 'macbook16',
      testIgnore: /portrait\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1728, height: 1004 }, deviceScaleFactor: 2 },
    },
    { name: 'iphone-landscape', testIgnore: /portrait\.spec\.ts/, use: { ...devices['iPhone 16 Pro landscape'] } },
    { name: 'phone', testIgnore: /portrait\.spec\.ts/, use: { ...devices['Pixel 7 landscape'] } },
    {
      name: 'iphone-portrait',
      use: { ...devices['iPhone 16 Pro'] },
      testMatch: /portrait\.spec\.ts/,
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npm run build && npm run preview', url: baseURL, reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
