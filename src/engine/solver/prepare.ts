/**
 * Turns a ScheduleProblem into the search space: filtered options per course with precomputed
 * scoring contributions, plus a pairwise conflict bitset matrix between options of different courses.
 */
import { createFilterContext, enumerateCourseOptions, type CourseOption } from '../constraints/options';
import { meetingListsConflict } from '../constraints/conflicts';
import { metricPenalty, type AdditiveMetricId } from '../scoring/score';
import {
  availabilityCost,
  courseRatingPenalty,
  deliveryMismatch,
  sectionHasInstructorIn,
} from '../scoring/sectionMetrics';
import type { SlotMeeting } from '../scoring/week';
import type { Course, CourseDiagnostics, LockConflict, ScheduleProblem, Section } from '../types';
import { setBit, wordsFor } from './bitset';

/** Additive contributions in ADDITIVE_METRICS order: rating, instructors, availability, delivery. */
export type AdditiveVector = readonly [number, number, number, number];
export const ADDITIVE_ORDER: readonly AdditiveMetricId[] = [
  'rating',
  'instructors',
  'availability',
  'delivery',
];

export interface PreparedOption {
  /** Global index across all courses; the bit position in conflict rows. */
  readonly index: number;
  readonly courseIndex: number;
  readonly groupId: string;
  readonly sections: readonly Section[];
  readonly slots: readonly SlotMeeting[];
  readonly hasTba: boolean;
  readonly waitlisted: boolean;
  readonly additive: AdditiveVector;
  /** Value-ordering heuristic: weighted additive penalty. Affects speed only, never results. */
  readonly heuristic: number;
}

export interface PreparedCourse {
  readonly course: Course;
  /** Sorted by heuristic, then by enumeration order (deterministic). */
  readonly options: readonly PreparedOption[];
}

export interface SearchSpace {
  readonly courses: readonly PreparedCourse[];
  readonly optionCount: number;
  readonly words: number;
  /** Row i (offset i * words) marks options of other courses that conflict with option i. */
  readonly conflicts: Uint32Array;
  readonly diagnostics: readonly CourseDiagnostics[];
  readonly lockConflicts: readonly LockConflict[];
  readonly optionLimitExceeded: readonly string[];
  readonly candidateSections: number;
}

/**
 * Bounds the conflict matrix to a few tens of megabytes even for unrealistic inputs; beyond this the
 * problem is rejected rather than risking an out-of-memory crash on mobile.
 */
export const MAX_TOTAL_OPTIONS = 12_000;

function toSlots(option: CourseOption): SlotMeeting[] {
  const slots: SlotMeeting[] = [];
  for (const section of option.sections) {
    const campus = section.delivery !== 'online';
    for (const m of section.meetings) {
      if (m.type === 'timed')
        slots.push({ day: m.day, start: m.start, end: m.end, weekPattern: m.weekPattern, campus });
    }
  }
  return slots;
}

function dayMaskOf(option: CourseOption): number {
  let mask = 0;
  for (const m of option.timed) mask |= 1 << m.day;
  return mask;
}

export function buildSearchSpace(problem: ScheduleProblem): SearchSpace {
  const { constraints, preferences, instructors, term } = problem;
  const ctx = createFilterContext(constraints, term);
  const preferred = new Set(preferences.preferredInstructorIds);
  const avoided = new Set(preferences.avoidedInstructorIds);

  const diagnostics: CourseDiagnostics[] = [];
  const lockConflicts: LockConflict[] = [];
  const optionLimitExceeded: string[] = [];
  const rawOptions: CourseOption[][] = [];
  let candidateSections = 0;

  for (const course of problem.courses) {
    const result = enumerateCourseOptions(course, ctx);
    diagnostics.push(result.diagnostics);
    lockConflicts.push(...result.lockConflicts);
    if (result.limitExceeded) optionLimitExceeded.push(course.code);
    rawOptions.push([...result.options]);
    candidateSections += result.diagnostics.totalSections;
  }

  const totalRaw = rawOptions.reduce((n, opts) => n + opts.length, 0);
  if (totalRaw > MAX_TOTAL_OPTIONS) {
    for (const course of problem.courses) optionLimitExceeded.push(course.code);
    for (const opts of rawOptions) opts.length = 0;
  }

  const prepared: PreparedCourse[] = [];
  const masks: number[] = [];
  const timedByIndex: CourseOption['timed'][] = [];
  let nextIndex = 0;

  problem.courses.forEach((course, courseIndex) => {
    // "Preferred instructor available" is judged on the unfiltered course (scoring-model.md §4.2).
    const offersPreferred =
      preferred.size > 0 &&
      course.sectionGroups.some((g) =>
        g.components.some((c) => c.sections.some((s) => sectionHasInstructorIn(s, preferred))),
      );

    const scored = rawOptions[courseIndex]!.map((option, enumerationOrder) => {
      const hitsPreferred = option.sections.some((s) => sectionHasInstructorIn(s, preferred));
      const avoidedCount = option.sections.filter((s) => sectionHasInstructorIn(s, avoided)).length;
      const additive: AdditiveVector = [
        courseRatingPenalty(option.sections, instructors),
        (offersPreferred && !hitsPreferred ? 1 : 0) + avoidedCount,
        option.sections.reduce((sum, s) => sum + availabilityCost(s), 0),
        preferences.preferredDelivery === null
          ? 0
          : option.sections.reduce(
              (sum, s) => sum + deliveryMismatch(s.delivery, preferences.preferredDelivery!),
              0,
            ),
      ];
      const heuristic = ADDITIVE_ORDER.reduce(
        (sum, id, i) => sum + preferences.weights[id] * metricPenalty(id, additive[i]!),
        0,
      );
      return { option, enumerationOrder, additive, heuristic };
    });
    scored.sort((a, b) => a.heuristic - b.heuristic || a.enumerationOrder - b.enumerationOrder);

    const options = scored.map(({ option, additive, heuristic }): PreparedOption => {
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
        waitlisted: option.sections.some((s) => s.availability.status === 'waitlist'),
        additive,
        heuristic,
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
    lockConflicts,
    optionLimitExceeded,
    candidateSections,
  };
}
