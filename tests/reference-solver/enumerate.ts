import type { Course, Section } from '@/engine/types';

/** One course option (scheduling-semantics.md §2.1): a group plus one section from each of its components. */
export interface CourseOption {
  readonly course: Course;
  readonly groupId: string;
  /** In component order. */
  readonly sections: readonly Section[];
}

/** One option per requested course, in problem course order. */
export type Combination = readonly CourseOption[];

/**
 * Every option of a course, with no filtering at all. Filtering happens only on complete combinations so that
 * the oracle never depends on the correctness of a pre-filter.
 */
export function enumerateCourseOptions(course: Course): CourseOption[] {
  const options: CourseOption[] = [];
  for (const group of course.sectionGroups) {
    const chosen: Section[] = [];
    const pick = (componentIndex: number): void => {
      if (componentIndex === group.components.length) {
        options.push({ course, groupId: group.id, sections: [...chosen] });
        return;
      }
      for (const section of group.components[componentIndex]!.sections) {
        chosen.push(section);
        pick(componentIndex + 1);
        chosen.pop();
      }
    };
    pick(0);
  }
  return options;
}

/** Calls `visit` once for every element of the cartesian product of the option lists. */
export function forEachCombination(
  optionLists: readonly (readonly CourseOption[])[],
  visit: (combination: Combination) => void,
): void {
  const chosen: CourseOption[] = [];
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
