import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, openApp, timetableBlocks } from './fixtures';

test.describe('mobile workspace @mobile', () => {
  test('navigates between courses, schedule and the schedule list with the tab bar', async ({ page }) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Workspace sections' });
    await expect(nav).toBeVisible();

    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();
    await nav.getByRole('button', { name: 'Schedule', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Schedule 1', exact: true })).toBeVisible();

    // Tapping a class opens a bottom sheet with section details.
    await timetableBlocks(page, 'CSI 2110').first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio', { name: 'Include' })).toBeChecked();
    await sheet.getByRole('button', { name: 'Close' }).click();

    await nav.getByRole('button', { name: /^Schedule list/ }).click();
    await page.getByRole('list', { name: 'All schedules' }).getByRole('button').nth(1).click();
    await expect(page.getByRole('heading', { name: 'Schedule 2', exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('steps through the top picks or through every schedule from the timetable', async ({ page }) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Workspace sections' });
    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();

    // With nothing to rank by there is one list, so no switch.
    await nav.getByRole('button', { name: 'Schedule', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Schedule 1', exact: true })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Schedule list' })).toHaveCount(0);

    await nav.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: /^Fewer days/ }).click();
    await nav.getByRole('button', { name: 'Schedule', exact: true }).click();
    const lists = page.getByRole('radiogroup', { name: 'Schedule list' });
    await expect(lists.getByRole('radio', { name: /^Top \d+$/ })).toBeChecked();
    await expect(page.getByText(/^Top pick 1 of \d+$/)).toBeVisible();
    const topPick = await page.getByRole('heading', { name: /^Schedule \d+$/ }).textContent();

    // Switching lists keeps the schedule in view; the arrows then follow the chosen list.
    await lists.getByRole('radio', { name: 'All' }).click();
    await expect(page.getByRole('heading', { name: topPick ?? '', exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ schedules fit$/)).toBeVisible();
    await page.getByRole('button', { name: 'Next schedule' }).click();
    await expect(page.getByText(/^\d+ schedules fit$/)).toBeVisible();

    await lists.getByRole('radio', { name: /^Top \d+$/ }).click();
    await expect(page.getByText(/^Top pick \d+ of \d+$/)).toBeVisible();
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
