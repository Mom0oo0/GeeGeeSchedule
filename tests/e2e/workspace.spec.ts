import { expect, test } from '@playwright/test';
import { addCourse, expectNoSeriousA11yViolations, openApp, timetableBlocks } from './fixtures';

test.describe('desktop workspace', () => {
  test('starts with an empty, labelled workspace and synthetic-data notice', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('heading', { name: 'Add your courses' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your timetable appears here' })).toBeVisible();
    await page.getByRole('button', { name: 'Demo data' }).click();
    await expect(page.getByText('This is synthetic demo data')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('searches forgivingly and generates a schedule', async ({ page }) => {
    await openApp(page);
    // Lower case without a space must still find CSI 2110.
    await addCourse(page, 'csi2110', /CSI 2110/);
    await expect(timetableBlocks(page, 'CSI 2110').first()).toBeVisible();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /Exact best/ })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Schedule 1 of \d+/ })).toBeVisible();

    // Adding the same course twice is prevented.
    await page.getByRole('combobox', { name: 'Search courses' }).fill('CSI 2110');
    await expect(page.getByRole('option', { name: /CSI 2110/ }).first()).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  test('loads a sample, browses ranked schedules and explains the score', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();
    const ranked = page.getByRole('list', { name: 'Ranked schedules' }).getByRole('button');
    await expect(ranked.first()).toHaveAttribute('aria-current', 'true');
    const count = await ranked.count();
    expect(count).toBeGreaterThan(1);

    await page.getByRole('button', { name: 'Next schedule' }).click();
    await expect(page.getByRole('heading', { name: `Schedule 2 of ${count}` })).toBeVisible();
    await expect(ranked.nth(1)).toHaveAttribute('aria-current', 'true');

    await page.getByRole('button', { name: /^Match \d+\. How well/ }).click();
    await expect(page.getByText(/weighted average of how well each preference/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('locks a section from the timetable and remembers it after reload', async ({ page }) => {
    await openApp(page);
    await addCourse(page, 'PHI 1101', /PHI 1101/);
    const block = timetableBlocks(page, 'PHI 1101').first();
    await block.click();
    await page.getByRole('button', { name: 'Lock section' }).click();
    await expect(page.getByRole('button', { name: 'Unlock section' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByText('1 option')).toBeVisible();

    await page.reload();
    await expect(page.getByText('1 option')).toBeVisible();
  });

  test('explains why no schedule exists instead of showing nothing', async ({ page }) => {
    await openApp(page);
    // ENG 1112 only meets on Fridays in the synthetic dataset.
    await addCourse(page, 'ENG 1112', /ENG 1112/);
    await page.getByRole('tab', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: 'Friday', exact: true }).click();
    await page.getByRole('radio', { name: 'Require' }).first().click();
    await expect(page.getByRole('heading', { name: 'No schedule fits every requirement' })).toBeVisible();
    await expect(page.getByText(/sections? removed: required days off/)).toBeVisible();

    // Relaxing the requirement back to a preference restores schedules.
    await page.getByRole('radio', { name: 'Prefer' }).first().click();
    await expect(timetableBlocks(page, 'ENG 1112').first()).toBeVisible();
  });

  test('open-only mode excludes waitlisted and closed sections', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();
    await page.getByRole('tab', { name: 'Preferences' }).click();
    await page.getByRole('radio', { name: 'Open only' }).click();
    const timetable = page.getByRole('group', { name: 'Weekly timetable' });
    await expect(
      timetable.or(page.getByRole('heading', { name: 'No schedule fits every requirement' })).first(),
    ).toBeVisible();
    // No waitlisted or closed status icon can appear in an open-only schedule.
    await expect(
      page
        .getByText(/0 waitlisted/)
        .or(page.getByRole('heading', { name: 'No schedule fits every requirement' }))
        .first(),
    ).toBeVisible();
  });

  test('supports keyboard-only course entry', async ({ page }) => {
    await openApp(page);
    await page.locator('body').click();
    await page.keyboard.press('/');
    await expect(page.getByRole('combobox', { name: 'Search courses' })).toBeFocused();
    await page.keyboard.type('data structures');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^CSI 2110/, expanded: false })).toBeVisible();
  });

  test('toggles dark mode and keeps it accessible', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();
    await expect(page.getByRole('list', { name: 'Ranked schedules' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('shows a recoverable error when course data fails to load', async ({ page }) => {
    let fail = true;
    await page.route('**/data/v1/manifest.json', (route) =>
      fail ? route.fulfill({ status: 500, body: 'error' }) : route.continue(),
    );
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Course data could not be loaded' })).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('combobox', { name: 'Search courses' })).toBeEnabled();
  });

  test('discards corrupted saved data instead of crashing', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('geegee:workspace', '{"version":1,"settings":{"weights":"oops"}'),
    );
    await openApp(page);
    await expect(page.getByRole('heading', { name: 'Add your courses' })).toBeVisible();
  });
});
