import { expect, test } from '@playwright/test';
import { addCourse, expectNoSeriousA11yViolations, openApp, timetableBlocks } from './fixtures';

const optionCount = /^(\d+ options?|No valid options)$/;

test.describe('desktop workspace', () => {
  test('starts with an empty, labelled workspace and synthetic-data notice', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('heading', { name: 'Add your courses' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your timetable appears here' })).toBeVisible();
    await page.getByRole('button', { name: 'Demo data' }).click();
    await expect(page.getByText('This is synthetic demo data')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('searches forgivingly and lists every schedule', async ({ page }) => {
    await openApp(page);
    // Lower case without a space must still find CSI 2110.
    await addCourse(page, 'csi2110', /CSI 2110/);
    await expect(timetableBlocks(page, 'CSI 2110').first()).toBeVisible();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /Every schedule found/ })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Schedule 1', exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ schedules? fits?$/).first()).toBeVisible();

    // Adding the same course twice is prevented.
    await page.getByRole('combobox', { name: 'Search courses' }).fill('CSI 2110');
    await expect(page.getByRole('option', { name: /CSI 2110/ }).first()).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  test('lists all schedules by number, and ranks a top list only once a goal is chosen', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /Second-year Computer Science 5 courses/ }).click();

    // Nothing is assumed about the student: no goal, no preference, so no ranking yet.
    await expect(page.getByRole('heading', { name: 'No top picks yet' })).toBeVisible();
    const all = page.getByRole('list', { name: 'All schedules' }).getByRole('button');
    await expect(all.first()).toHaveAttribute('aria-current', 'true');
    const count = await all.count();
    expect(count).toBeGreaterThan(1);

    await page.getByRole('button', { name: 'Next schedule' }).click();
    await expect(page.getByRole('heading', { name: 'Schedule 2', exact: true })).toBeVisible();
    await expect(all.nth(1)).toHaveAttribute('aria-current', 'true');

    await page.getByRole('tab', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: /^Fewer days/ }).click();
    const ranked = page.getByRole('list', { name: 'Top schedules' }).getByRole('button');
    await expect(ranked).toHaveCount(count);
    await expect(page.getByText('Fewest days first.')).toBeVisible();
    // Every schedule stays listed below the ranked ones.
    await expect(all).toHaveCount(count);
    await ranked.first().click();
    await expect(page.getByText(`Top pick 1 of ${count}`)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('removes or prefers a section from the timetable and remembers it after reload', async ({ page }) => {
    await openApp(page);
    await addCourse(page, 'PHI 1101', /PHI 1101/);
    const options = page.getByText(optionCount);
    await expect(options).toBeVisible();
    const before = await options.textContent();

    // Every section starts as included.
    await timetableBlocks(page, 'PHI 1101').first().click();
    await expect(page.getByRole('radio', { name: 'Include' })).toBeChecked();
    await page.getByRole('radio', { name: 'Remove' }).click();
    await page.keyboard.press('Escape');
    await expect(options).not.toHaveText(before ?? '');
    const after = await options.textContent();

    await page.reload();
    await expect(page.getByText(optionCount)).toHaveText(after ?? '');

    // Preferring a section is enough to produce a ranked list.
    if (after !== 'No valid options') {
      await timetableBlocks(page, 'PHI 1101').first().click();
      await page.getByRole('radio', { name: 'Prefer' }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('list', { name: 'Top schedules' })).toBeVisible();
    }
  });

  test('says so plainly when no schedule fits, and recovers when the requirement is relaxed', async ({
    page,
  }) => {
    await openApp(page);
    // ENG 1112 only meets on Fridays in the synthetic dataset.
    await addCourse(page, 'ENG 1112', /ENG 1112/);
    await page.getByRole('tab', { name: 'Preferences' }).click();
    // Days to keep free run Monday to Saturday: some course components meet on Saturdays.
    await expect(page.getByRole('button', { name: 'Saturday', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.getByRole('button', { name: 'Friday', exact: true }).click();
    await page.getByRole('radio', { name: 'Require' }).first().click();
    await expect(page.getByRole('heading', { name: 'No schedule found' })).toBeVisible();

    // Relaxing the requirement back to a preference restores schedules, and says what is not met.
    await page.getByRole('radio', { name: 'Prefer' }).first().click();
    await expect(timetableBlocks(page, 'ENG 1112').first()).toBeVisible();
    await expect(page.getByText(/Not met:.*class on a day you wanted off/)).toBeVisible();
  });

  test('marks schedules with a full section, and open-sections-only leaves none', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /Second-year Software Engineering 5 courses/ }).click();
    const all = page.getByRole('list', { name: 'All schedules' });
    // Full sections are included by default: such schedules are listed and marked, not hidden.
    await expect(all.getByText('Full section', { exact: true }).first()).toBeVisible();
    const withFull = await all.getByRole('button').count();

    await page.getByRole('tab', { name: 'Preferences' }).click();
    await page.getByRole('radio', { name: 'Open sections only' }).click();
    await expect(all.getByText('Full section', { exact: true })).toHaveCount(0);
    expect(await all.getByRole('button').count()).toBeLessThan(withFull);
  });

  test('adds one unavailable time for several days with a reason', async ({ page }) => {
    await openApp(page);
    await page.getByRole('tab', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: 'Add unavailable time' }).click();
    const form = page.locator('form');

    // A day is required.
    await form.getByRole('button', { name: 'Add time' }).click();
    await expect(page.getByRole('alert')).toHaveText('Choose at least one day.');

    await form.getByRole('button', { name: 'Monday' }).click();
    await form.getByRole('button', { name: 'Wednesday' }).click();
    await form.getByLabel('Reason (optional)').fill('Work');
    await form.getByRole('button', { name: 'Add time' }).click();

    await expect(
      page.getByRole('button', { name: /Remove unavailable time on Monday, Wednesday/ }),
    ).toBeVisible();
    // One entry, drawn once on each chosen day of the timetable.
    await expect(page.getByRole('group', { name: 'Weekly timetable' }).getByText('Work')).toHaveCount(2);
  });

  test('exports the schedule on screen as a calendar file', async ({ page }) => {
    await openApp(page);
    await addCourse(page, 'csi2110', /CSI 2110/);
    await expect(page.getByRole('heading', { name: 'Schedule 1', exact: true })).toBeVisible();

    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export to calendar' }).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toMatch(/-schedule-1\.ics$/);
    const stream = await download.createReadStream();
    let text = '';
    for await (const chunk of stream) text += String(chunk);
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('TZID:America/Toronto');
    // One event for each block on the timetable, each repeating weekly.
    const blocks = await timetableBlocks(page, 'CSI 2110').count();
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(blocks);
    expect(text).toMatch(/SUMMARY:CSI 2110 /);
    expect(text).toMatch(/RRULE:FREQ=WEEKLY/);
  });

  test('switches the interface to French and remembers it', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Passer au français' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('tab', { name: 'Préférences' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ajoutez vos cours' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.reload();
    await expect(page.getByRole('tab', { name: 'Préférences' })).toBeVisible();
    await page.getByRole('button', { name: 'Switch to English' }).click();
    await expect(page.getByRole('tab', { name: 'Preferences' })).toBeVisible();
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
    await expect(page.getByRole('list', { name: 'All schedules' })).toBeVisible();
    // Open a course so the section controls are part of the contrast check too.
    await page
      .getByRole('list', { name: 'Courses' })
      .getByRole('button', { name: /^CSI 2110/ })
      .click();
    await expect(page.getByRole('radio', { name: 'Include' }).first()).toBeVisible();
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

  test('discards corrupted or outdated saved data instead of crashing', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('geegee:workspace', '{"version":1,"settings":{"weights":"oops"}');
      localStorage.setItem('geegee:locale', '<script>');
    });
    await openApp(page);
    await expect(page.getByRole('heading', { name: 'Add your courses' })).toBeVisible();
  });
});
