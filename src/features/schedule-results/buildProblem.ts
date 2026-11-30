import type { Course, Instructor, ScheduleProblem } from '@/engine';
import { toEngineInputs, type ScheduleSettings } from '@/lib/settings/settings';
import type { LoadedTerm } from '@/stores/catalogStore';

/** How many ranked schedules the solver keeps. Enough to browse; small enough to render instantly. */
export const TOP_K = 30;

export interface BuiltProblem {
  readonly problem: ScheduleProblem;
  /** Selected codes that the term's data does not contain (e.g. after a dataset update). */
  readonly missingCodes: readonly string[];
}

export function buildProblem(
  term: LoadedTerm,
  selectedCodes: readonly string[],
  settings: ScheduleSettings,
): BuiltProblem {
  const courses: Course[] = [];
  const missingCodes: string[] = [];
  for (const code of selectedCodes) {
    const course = term.coursesByCode.get(code);
    if (course) courses.push(course);
    else missingCodes.push(code);
  }

  // Only send instructors the problem references, keeping worker messages small.
  const instructors: Record<string, Instructor> = {};
  for (const course of courses) {
    for (const group of course.sectionGroups) {
      for (const component of group.components) {
        for (const section of component.sections) {
          for (const id of section.instructorIds) {
            const instructor = term.instructorsById[id];
            if (instructor) instructors[id] = instructor;
          }
        }
      }
    }
  }

  const { constraints, preferences } = toEngineInputs(settings);
  return {
    problem: { term: term.dataset.term, courses, constraints, preferences, instructors, topK: TOP_K },
    missingCodes,
  };
}
