import type { Course, Section } from '@/engine/types';

/**
 * One course option (scheduling-semantics.md §2.1): a group plus one section from each of its components.
 * This is the minimal shape the validity checks need, so other suites can build one from any solver's output.
 */
export interface CourseOption {
  readonly groupId: string;
  /** In component order. */
  readonly sections: readonly Section[];
  /** Optional. When given, H1 also checks that it is the course at the same index of the problem. */
  readonly course?: Course;
}

/** One option per requested course, in problem course order. */
export type Combination = readonly CourseOption[];

/** An option produced by the oracle's own enumeration, which also knows where it sits in the course data. */
export interface EnumeratedOption extends CourseOption {
  readonly course: Course;
  /**
   * scheduling-semantics.md §6.1: (group index, section index in component 1, section index in component 2, ...),
   * every index zero-based in the course data as given.
   */
  readonly position: readonly number[];
}

/**
 * Every option of a course, with no filtering at all. Filtering happens only on complete combinations so that
 * the oracle never depends on the correctness of a pre-filter.
 *
 * Groups are taken in data order and the first component varies slowest, so the list is already in ascending
 * position order. Nothing relies on that: the solver sorts by position vector explicitly.
 */
export function enumerateCourseOptions(course: Course): EnumeratedOption[] {
  const options: EnumeratedOption[] = [];
  course.sectionGroups.forEach((group, groupIndex) => {
    const chosen: Section[] = [];
    const indices: number[] = [];
    const pick = (componentIndex: number): void => {
      if (componentIndex === group.components.length) {
        options.push({
          course,
          groupId: group.id,
          sections: [...chosen],
          position: [groupIndex, ...indices],
        });
        return;
      }
      group.components[componentIndex]!.sections.forEach((section, sectionIndex) => {
        chosen.push(section);
        indices.push(sectionIndex);
        pick(componentIndex + 1);
        chosen.pop();
        indices.pop();
      });
    };
    pick(0);
  });
  return options;
}

/** Calls `visit` once for every element of the cartesian product of the option lists. */
export function forEachCombination<Option extends CourseOption>(
  optionLists: readonly (readonly Option[])[],
  visit: (combination: readonly Option[]) => void,
): void {
  const chosen: Option[] = [];
  const recurse = (courseIndex: number): void => {
    if (courseIndex === optionLists.length) {
      visit([...chosen]);
      return;
    }
    for (const option of optionLists[courseIndex]!) {
      chosen.push(option);
      recurse(courseIndex + 1);
      chosen.pop();
    }
  };
  recurse(0);
}

export function chosenSections(combination: Combination): Section[] {
  return combination.flatMap((option) => option.sections);
}

/** scheduling-semantics.md §7: sorted by UTF-16 code units (default sort), joined with "|". */
export function canonicalKey(sectionIds: readonly string[]): string {
  return [...sectionIds].sort().join('|');
}
