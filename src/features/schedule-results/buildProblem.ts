import type { Course, ScheduleProblem } from '@/engine';
import { toEngineInputs, type ScheduleSettings } from '@/lib/settings/settings';
import type { LoadedTerm } from '@/stores/catalogStore';
import type { SelectedCourse } from '@/stores/persistence';

/** How many schedules are ranked: enough to give a good starting point, few enough to read. */
export const TOP_K = 20;

/**
 * How many schedules are listed in canonical order. Selections with more than this are still
 * counted in full; the interface says how many there are and that only the first ones are listed.
 */
export const MAX_LISTED = 2000;

export interface BuiltProblem {
  readonly problem: ScheduleProblem;
  /** Selected codes that the term's data does not contain (e.g. after a dataset update). */
  readonly missingCodes: readonly string[];
}

export function buildProblem(
  term: LoadedTerm,
  selected: readonly SelectedCourse[],
  settings: ScheduleSettings,
): BuiltProblem {
  const courses: Course[] = [];
  const missingCodes: string[] = [];
  const present: SelectedCourse[] = [];
  for (const entry of selected) {
    const course = term.coursesByCode.get(entry.code);
    if (course) {
      courses.push(course);
      present.push(entry);
    } else {
      missingCodes.push(entry.code);
    }
  }

  const { constraints, preferences } = toEngineInputs(
    settings,
    present.map((entry) => entry.sections),
  );
  return {
    problem: {
      term: term.dataset.term,
      courses,
      constraints,
      preferences,
      topK: TOP_K,
      maxListed: MAX_LISTED,
    },
    missingCodes,
  };
}
