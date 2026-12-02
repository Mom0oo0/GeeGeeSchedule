/**
 * Captures the README screenshots and the link-preview picture from a running app (default http://localhost:5173).
 *   npx tsx scripts/capture-screenshots.ts [baseUrl]
 */
import { chromium, devices, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5173';

/** Courses offered in both the demo data and a collected term. */
const COURSES = ['CSI 2110', 'SEG 2105', 'CEG 2136', 'MAT 1341'];

async function loadSelection(page: Page): Promise<void> {
  await page.goto(base);
  const search = page.getByRole('combobox', { name: 'Search courses' });
  for (const code of COURSES) {
    await search.fill(code);
    await page
      .getByRole('option', { name: new RegExp(code) })
      .first()
      .click();
  }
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
  await page.waitForTimeout(1500);
}

/** Opens a workspace panel on either layout: sidebar tabs on desktop, the tab bar on phones. */
async function nav(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('tab', { name });
  if (await tab.count()) await tab.click();
  else
    await page
      .getByRole('navigation', { name: 'Workspace sections' })
      .getByRole('button', { name, exact: true })
      .click();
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
  await loadSelection(page);
  await page.screenshot({ path: `docs/screenshots/desktop-${theme}.png` });
  await page.close();
}
// The picture shown when a link to the site is shared: 1200 x 630, the size link previews expect.
const preview = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'light' });
await preview.addInitScript(() => {
  localStorage.setItem('geegee:theme', 'light');
  localStorage.setItem('geegee:locale', 'en');
});
await loadSelection(preview);
await preview.screenshot({ path: 'public/preview.png' });
await preview.close();

const phone = await browser.newPage({ ...devices['Pixel 7'], colorScheme: 'light' });
await phone.addInitScript(() => {
  localStorage.setItem('geegee:theme', 'light');
  localStorage.setItem('geegee:locale', 'en');
});
await loadSelection(phone);
await phone
  .getByRole('navigation', { name: 'Workspace sections' })
  .getByRole('button', { name: 'Schedule', exact: true })
  .click();
await phone.waitForTimeout(400); // let the tab bar finish changing colour
await phone.screenshot({ path: 'docs/screenshots/mobile-schedule.png' });
await nav(phone, 'Preferences');
await phone.waitForTimeout(400); // let the tab bar finish changing colour
await phone.screenshot({ path: 'docs/screenshots/mobile-preferences.png' });
await browser.close();
console.log('Screenshots written to docs/screenshots/');
