/**
 * Captures the README screenshots from a running app (default http://localhost:5173).
 *   npx tsx scripts/capture-screenshots.ts [baseUrl]
 */
import { chromium, devices, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5173';

async function loadSample(page: Page): Promise<void> {
  await page.goto(base);
  await page.getByRole('button', { name: /Second-year Software Engineering 5 courses/ }).click();
  // Option counts appear once the first solve finishes (on every layout).
  await page
    .getByText(/^\d+ options?$/)
    .first()
    .waitFor();
}

const browser = await chromium.launch();
for (const theme of ['light', 'dark'] as const) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    colorScheme: theme,
    deviceScaleFactor: 2,
  });
  await page.addInitScript((t) => localStorage.setItem('geegee:theme', t), theme);
  await loadSample(page);
  await page.screenshot({ path: `docs/screenshots/desktop-${theme}.png` });
  await page.close();
}
const phone = await browser.newPage({ ...devices['Pixel 7'], colorScheme: 'light' });
await phone.addInitScript(() => localStorage.setItem('geegee:theme', 'light'));
await loadSample(phone);
await phone
  .getByRole('navigation', { name: 'Workspace sections' })
  .getByRole('button', { name: 'Schedule' })
  .click();
await phone.screenshot({ path: 'docs/screenshots/mobile-schedule.png' });
await phone.getByRole('group', { name: 'Weekly timetable' }).getByRole('button').first().click();
await phone.getByRole('dialog').waitFor();
await phone.waitForTimeout(400); // let the sheet's entrance animation finish
await phone.screenshot({ path: 'docs/screenshots/mobile-details.png' });
await browser.close();
console.log('Screenshots written to docs/screenshots/');
