import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Selectors use roles and accessible names, the same contract assistive technology relies on. */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /GeeGee/ })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Search courses' })).toBeEnabled();
}

export async function addCourse(page: Page, query: string, optionName: RegExp): Promise<void> {
  const search = page.getByRole('combobox', { name: 'Search courses' });
  await search.fill(query);
  await page.getByRole('option', { name: optionName }).first().click();
  await expect(search).toHaveValue('');
}

export function timetableBlocks(page: Page, code: string) {
  return page
    .getByRole('group', { name: 'Weekly timetable' })
    .getByRole('button', { name: new RegExp(`^${code}`) });
}

/** Fails on serious or critical WCAG 2.x A/AA violations. */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`),
  ).toEqual([]);
}
