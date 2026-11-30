// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { buildCourseIndex } from '@/data/catalog/search';
import { CourseSearch } from '@/features/course-selection/CourseSearch';
import { course } from '../../support/builders';

const index = buildCourseIndex([
  { ...course('CSI2110', []), title: 'Data Structures and Algorithms' },
  { ...course('CSI2101', []), title: 'Discrete Structures' },
]);

function setup(selected: string[] = []) {
  const onAdd = vi.fn();
  render(<CourseSearch index={index} selectedCodes={new Set(selected)} onAdd={onAdd} />);
  return { onAdd, input: screen.getByRole('combobox', { name: 'Search courses' }) };
}

describe('CourseSearch', () => {
  it('exposes results as an ARIA listbox and adds with the keyboard', async () => {
    const user = userEvent.setup();
    const { onAdd, input } = setup();
    await user.type(input, 'struct');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option')).toHaveLength(2);

    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1]!.id);

    await user.keyboard('{Enter}');
    // Equal scores tie-break by code: CSI 2101 first, so the second option is CSI 2110.
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ code: 'CSI2110' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('does not add a course that is already selected', async () => {
    const user = userEvent.setup();
    const { onAdd, input } = setup(['CSI2110']);
    await user.type(input, 'CSI2110');
    expect(screen.getByRole('option', { name: /CSI 2110/ })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('says so when nothing matches and clears on Escape', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'quantum basket weaving');
    expect(screen.getByText(/No courses match/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');
  });

  it('focuses from anywhere with the / shortcut', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.keyboard('/');
    expect(input).toHaveFocus();
  });
});
