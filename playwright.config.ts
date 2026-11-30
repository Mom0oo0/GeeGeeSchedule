import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const allBrowsers = process.env.E2E_ALL_BROWSERS === '1';

/**
 * E2E tests run against the production build (vite preview), so they exercise the same bundle,
 * worker and static data files that get deployed. Firefox and WebKit run when E2E_ALL_BROWSERS=1;
 * CI runs Chromium (desktop and mobile emulation) to keep the pipeline fast.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    colorScheme: 'light',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      grepInvert: /@mobile/,
    },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
    ...(allBrowsers
      ? [
          {
            name: 'desktop-firefox',
            use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
            grepInvert: /@mobile/,
          },
          {
            name: 'desktop-webkit',
            use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
            grepInvert: /@mobile/,
          },
          { name: 'mobile-webkit', use: { ...devices['iPhone 14'] }, grep: /@mobile/ },
        ]
      : []),
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    // The tests are written against the bundled demo dataset, whatever a local .env selects.
    env: { VITE_DATA_PATH: 'data/v1/' },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
