/**
 * Enumerates the valid options ("bundles") of one course: one section group and one surviving
 * section per component (docs/scheduling-semantics.md §2.1), after unary filtering, internal-conflict
 * checks and lock checks.
 */
import type {
  Course,
  CourseDiagnostics,
  HardConstraints,
  LockConflict,
  Section,
  SectionRejectionReason,
  Term,
  TimedMeeting,
} from '../types';
import { sectionRejectionReason } from './admissibility';
import { isTimed, meetingListHasInternalConflict, meetingListsConflict } from './conflicts';

/**
 * Upper bound on raw (pre-lock) options enumerated per course. Real uOttawa courses have at most a
 * few hundred combinations; anything beyond this indicates malformed data, and enumerating it would
 * risk exhausting memory on a phone.
 */
export const MAX_OPTIONS_PER_COURSE = 5000;

export interface CourseOption {
  readonly groupId: string;
  /** One section per component of the group, in component order. */
  readonly sections: readonly Section[];
  readonly timed: readonly TimedMeeting[];
}

export interface CourseOptionsResult {
  readonly options: readonly CourseOption[];
  readonly diagnostics: CourseDiagnostics;
  readonly lockConflicts: readonly LockConflict[];
  readonly limitExceeded: boolean;
}

export interface FilterContext {
  readonly constraints: HardConstraints;
  readonly term: Term;
  readonly excludedSections: ReadonlySet<string>;
  readonly excludedInstructors: ReadonlySet<string>;
  readonly lockedSections: ReadonlySet<string>;
}

export function createFilterContext(constraints: HardConstraints, term: Term): FilterContext {
  return {
    constraints,
    term,
    excludedSections: new Set(constraints.excludedSectionIds),
    excludedInstructors: new Set(constraints.excludedInstructorIds),
    lockedSections: new Set(constraints.lockedSectionIds),
  };
}

function timedMeetingsOf(section: Section): TimedMeeting[] {
  return section.meetings.filter(isTimed);
}

function findLockConflicts(
  course: Course,
  ctx: FilterContext,
  rejection: Map<string, SectionRejectionReason>,
) {
  const conflicts: LockConflict[] = [];
  const lockedGroups = new Set<string>();
  for (const group of course.sectionGroups) {
    for (const component of group.components) {
      const locked = component.sections.filter((s) => ctx.lockedSections.has(s.id));
      if (locked.length > 0) lockedGroups.add(group.id);
      if (locked.length > 1) {
        for (const s of locked)
          conflicts.push({ sectionId: s.id, courseCode: course.code, reason: 'sameComponent' });
      }
      for (const s of locked) {
        const reason = rejection.get(s.id);
        if (reason) conflicts.push({ sectionId: s.id, courseCode: course.code, reason });
      }
    }
  }
  if (lockedGroups.size > 1) {
    for (const group of course.sectionGroups) {
      for (const component of group.components) {
        for (const s of component.sections) {
          if (ctx.lockedSections.has(s.id)) {
            conflicts.push({ sectionId: s.id, courseCode: course.code, reason: 'differentGroups' });
          }
        }
      }
    }
  }
  return conflicts;
}

export function enumerateCourseOptions(course: Course, ctx: FilterContext): CourseOptionsResult {
  const rejectedSections: Partial<Record<SectionRejectionReason, number>> = {};
  const rejection = new Map<string, SectionRejectionReason>();
  const emptiedComponents: string[] = [];
  const lockedInCourse: string[] = [];
  let totalSections = 0;
  let internalConflictOptions = 0;
  let lockMismatchOptions = 0;
  // Boxed so the flag set inside the recursive closure is visible to flow analysis afterwards.
  const limit = { exceeded: false };
  const options: CourseOption[] = [];

  for (const group of course.sectionGroups) {
    const survivors: { section: Section; timed: TimedMeeting[] }[][] = [];
    for (const component of group.components) {
      const kept: { section: Section; timed: TimedMeeting[] }[] = [];
      for (const section of component.sections) {
        totalSections++;
        if (ctx.lockedSections.has(section.id)) lockedInCourse.push(section.id);
        const reason = sectionRejectionReason(
          section,
          ctx.constraints,
          ctx.excludedSections,
          ctx.excludedInstructors,
        );
        if (reason) {
          rejection.set(section.id, reason);
          rejectedSections[reason] = (rejectedSections[reason] ?? 0) + 1;
          continue;
        }
        const timed = timedMeetingsOf(section);
        // A section whose own meetings overlap can never be attended (H2).
        if (meetingListHasInternalConflict(timed, ctx.term)) {
          internalConflictOptions++;
          continue;
        }
        kept.push({ section, timed });
      }
      if (kept.length === 0) emptiedComponents.push(`${group.id} ${component.kind}`);
      survivors.push(kept);
    }
    if (survivors.some((kept) => kept.length === 0)) continue;

    // Depth-first cartesian product with early pruning of internal conflicts.
    const chosen: Section[] = [];
    const chosenTimed: TimedMeeting[][] = [];
    const extend = (componentIndex: number): void => {
      if (limit.exceeded) return;
      if (componentIndex === survivors.length) {
        if (options.length >= MAX_OPTIONS_PER_COURSE) {
          limit.exceeded = true;
          return;
        }
        options.push({ groupId: group.id, sections: [...chosen], timed: chosenTimed.flat() });
        return;
      }
      for (const candidate of survivors[componentIndex]!) {
        if (chosenTimed.some((prev) => meetingListsConflict(prev, candidate.timed, ctx.term))) {
          internalConflictOptions++;
          continue;
        }
        chosen.push(candidate.section);
        chosenTimed.push(candidate.timed);
        extend(componentIndex + 1);
        chosen.pop();
        chosenTimed.pop();
      }
    };
    extend(0);
  }

  let finalOptions: CourseOption[] = options;
  if (lockedInCourse.length > 0) {
    finalOptions = options.filter((o) => lockedInCourse.every((id) => o.sections.some((s) => s.id === id)));
    lockMismatchOptions = options.length - finalOptions.length;
  }

  const limitExceeded = limit.exceeded;
  return {
    options: limitExceeded ? [] : finalOptions,
    limitExceeded,
    lockConflicts: lockedInCourse.length > 0 ? findLockConflicts(course, ctx, rejection) : [],
    diagnostics: {
      courseCode: course.code,
      totalSections,
      rejectedSections,
      internalConflictOptions,
      lockMismatchOptions,
      emptiedComponents,
      remainingOptions: limitExceeded ? 0 : finalOptions.length,
    },
  };
}
