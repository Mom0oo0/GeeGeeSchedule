import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { addCourse, openApp, timetableBlocks } from './fixtures';

/** The production Content-Security-Policy, read from the deployed headers file. */
const csp =
  /Content-Security-Policy:\s*(.+)/.exec(readFileSync('public/_headers', 'utf8'))?.[1]?.trim() ?? '';

test('works under the production Content-Security-Policy without violations', async ({ page }) => {
  expect(csp).toContain("script-src 'self'");
  await page.route('**/*', async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    // vite preview does not apply public/_headers, so add the policy to every response here.
    if (route.request().resourceType() === 'document' || route.request().url().includes('worker')) {
      headers['content-security-policy'] = csp.replace(' upgrade-insecure-requests', '');
    }
    await route.fulfill({ response, headers });
  });
  const violations: string[] = [];
  page.on('console', (msg) => {
    if (/Content Security Policy/i.test(msg.text())) violations.push(msg.text());
  });

  await openApp(page);
  await addCourse(page, 'CSI 2110', /CSI 2110/);
  // A rendered schedule proves the solver worker loaded and ran under the policy.
  await expect(timetableBlocks(page, 'CSI 2110').first()).toBeVisible();
  expect(violations).toEqual([]);
});

test('renders untrusted course text as text, never as HTML', async ({ page }) => {
  await page.route('**/data/v1/terms/2026-fall.json', async (route) => {
    const response = await route.fetch();
    const data = (await response.json()) as { courses: { title: string }[] };
    data.courses[0]!.title = '<img src=x onerror="window.__pwned=1">Injected';
    await route.fulfill({ response, json: data });
  });
  await openApp(page);
  await page.getByRole('combobox', { name: 'Search courses' }).fill('Injected');
  await expect(page.getByRole('option', { name: /Injected/ })).toContainText('<img src=x');
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
});
