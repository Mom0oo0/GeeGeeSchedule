/**
 * Turns a ScheduleProblem into the search space: filtered options per course, in canonical order,
 * plus a pairwise conflict bitset matrix between options of different courses.
 */
import { meetingListsConflict } from '../constraints/conflicts';
import { createFilterContext, enumerateCourseOptions, type CourseOption } from '../constraints/options';
import { optionSectionMisses, preferredKinds } from '../ranking/measures';
import type { SlotMeeting } from '../ranking/week';
import type { Course, CourseDiagnostics, ScheduleProblem, Section } from '../types';
import { setBit, wordsFor } from './bitset';

export interface PreparedOption {
  /** Global index across all courses; the bit position in conflict rows. */
  readonly index: number;
  readonly courseIndex: number;
  readonly groupId: string;
  readonly sections: readonly Section[];
  readonly slots: readonly SlotMeeting[];
  readonly hasTba: boolean;
  /** Preferred component kinds of the course that this option does not satisfy. */
  readonly sectionMisses: number;
}

export interface PreparedCourse {
  readonly course: Course;
  /** In canonical order (docs/scheduling-semantics.md §6.1). */
  readonly options: readonly PreparedOption[];
}

export interface SearchSpace {
  readonly courses: readonly PreparedCourse[];
  readonly optionCount: number;
  readonly words: number;
  /** Row i (offset i * words) marks options of other courses that conflict with option i. */
  readonly conflicts: Uint32Array;
  readonly diagnostics: readonly CourseDiagnostics[];
  readonly optionLimitExceeded: readonly string[];
  readonly candidateSections: number;
}

/**
 * Bounds the conflict matrix to a few tens of megabytes even for unrealistic inputs; beyond this the
 * problem is rejected rather than risking an out-of-memory crash on mobile.
 */
export const MAX_TOTAL_OPTIONS = 12_000;

function toSlots(option: CourseOption): SlotMeeting[] {
  return option.timed.map((m) => ({ day: m.day, start: m.start, end: m.end, weekPattern: m.weekPattern }));
}

function dayMaskOf(option: CourseOption): number {
  let mask = 0;
  for (const m of option.timed) mask |= 1 << m.day;
  return mask;
}

export function buildSearchSpace(problem: ScheduleProblem): SearchSpace {
  const { constraints, preferences, term } = problem;
  const ctx = createFilterContext(constraints, term);
  const preferred = new Set(preferences.preferredSectionIds);

  const diagnostics: CourseDiagnostics[] = [];
  const optionLimitExceeded: string[] = [];
  const rawOptions: CourseOption[][] = [];
  let candidateSections = 0;

  for (const course of problem.courses) {
    const result = enumerateCourseOptions(course, ctx);
    diagnostics.push(result.diagnostics);
    if (result.limitExceeded) optionLimitExceeded.push(course.code);
    rawOptions.push([...result.options]);
    candidateSections += result.diagnostics.totalSections;
  }

  const totalRaw = rawOptions.reduce((n, opts) => n + opts.length, 0);
  if (totalRaw > MAX_TOTAL_OPTIONS) {
    for (const course of problem.courses) {
      if (!optionLimitExceeded.includes(course.code)) optionLimitExceeded.push(course.code);
    }
    for (const opts of rawOptions) opts.length = 0;
  }

  const prepared: PreparedCourse[] = [];
  const masks: number[] = [];
  const timedByIndex: CourseOption['timed'][] = [];
  let nextIndex = 0;

  problem.courses.forEach((course, courseIndex) => {
    const kinds = preferredKinds(course, preferred);
    const options = rawOptions[courseIndex]!.map((option): PreparedOption => {
      const index = nextIndex++;
      masks.push(dayMaskOf(option));
      timedByIndex.push(option.timed);
      return {
        index,
        courseIndex,
        groupId: option.groupId,
        sections: option.sections,
        slots: toSlots(option),
        hasTba: option.sections.some((s) => s.meetings.some((m) => m.type === 'tba')),
        sectionMisses: optionSectionMisses(option.sections, kinds, preferred),
      };
    });
    prepared.push({ course, options });
  });

  const optionCount = nextIndex;
  const words = wordsFor(optionCount);
  const conflicts = new Uint32Array(optionCount * words);

  for (let a = 0; a < prepared.length; a++) {
    for (let b = a + 1; b < prepared.length; b++) {
      for (const oa of prepared[a]!.options) {
        for (const ob of prepared[b]!.options) {
          if ((masks[oa.index]! & masks[ob.index]!) === 0) continue;
          if (meetingListsConflict(timedByIndex[oa.index]!, timedByIndex[ob.index]!, term)) {
            setBit(conflicts, oa.index * words, ob.index);
            setBit(conflicts, ob.index * words, oa.index);
          }
        }
      }
    }
  }

  return {
    courses: prepared,
    optionCount,
    words,
    conflicts,
    diagnostics,
    optionLimitExceeded,
    candidateSections,
  };
}
