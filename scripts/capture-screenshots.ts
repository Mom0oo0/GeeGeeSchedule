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
  // Show the ranked list too: one goal and one preference.
  await nav(page, 'Preferences');
  await page.getByRole('button', { name: /^Fewer days/ }).click();
  await page.getByRole('button', { name: 'Friday', exact: true }).click();
  await nav(page, 'Courses');
  // The solver waits for a pause in edits before re-running; give the new result time to render.
  await page.waitForTimeout(800);
}

/** Opens a workspace panel on either layout: sidebar tabs on desktop, the tab bar on phones. */
async function nav(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('tab', { name });
  if (await tab.count()) await tab.click();
  else
    await page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('button', { name }).click();
}

const browser = await chromium.launch();
for (const theme of ['light', 'dark'] as const) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    colorScheme: theme,
    deviceScaleFactor: 2,
  });
  await page.addInitScript((t) => {
    localStorage.setItem('geegee:theme', t);
    localStorage.setItem('geegee:locale', 'en');
  }, theme);
  await loadSample(page);
  await page.screenshot({ path: `docs/screenshots/desktop-${theme}.png` });
  await page.close();
}
const phone = await browser.newPage({ ...devices['Pixel 7'], colorScheme: 'light' });
await phone.addInitScript(() => {
  localStorage.setItem('geegee:theme', 'light');
  localStorage.setItem('geegee:locale', 'en');
});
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
