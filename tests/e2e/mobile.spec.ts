import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, openApp, timetableBlocks } from './fixtures';

test.describe('mobile workspace @mobile', () => {
  test('navigates between courses, schedule and options with the tab bar', async ({ page }) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Workspace sections' });
    await expect(nav).toBeVisible();

    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();
    await nav.getByRole('button', { name: 'Schedule' }).click();
    await expect(page.getByRole('heading', { name: 'Schedule 1', exact: true })).toBeVisible();

    // Tapping a class opens a bottom sheet with section details.
    await timetableBlocks(page, 'CSI 2110').first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio', { name: 'Include' })).toBeChecked();
    await sheet.getByRole('button', { name: 'Close' }).click();

    await nav.getByRole('button', { name: 'Options' }).click();
    await page.getByRole('list', { name: 'All schedules' }).getByRole('button').nth(1).click();
    await expect(page.getByRole('heading', { name: 'Schedule 2', exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('tap targets in the tab bar are at least 44 px tall', async ({ page }) => {
    await openApp(page);
    const buttons = page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('button');
    for (const box of await Promise.all((await buttons.all()).map((b) => b.boundingBox()))) {
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});
