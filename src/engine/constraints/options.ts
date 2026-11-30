/**
 * Enumerates the valid options ("bundles") of one course: one section group and one surviving
 * section per component (docs/scheduling-semantics.md §2.1), after per-section filtering and
 * internal-conflict checks. Options come out in canonical order (§6.1): by group position, then by
 * section position in each component in turn.
 */
import type {
  Course,
  CourseDiagnostics,
  HardConstraints,
  Section,
  SectionRejectionReason,
  Term,
  TimedMeeting,
} from '../types';
import { sectionRejectionReason } from './admissibility';
import { isTimed, meetingListHasInternalConflict, meetingListsConflict } from './conflicts';

/**
 * Upper bound on options enumerated per course. Real uOttawa courses have at most a few hundred
 * combinations; anything beyond this indicates malformed data, and enumerating it would risk
 * exhausting memory on a phone.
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
  readonly limitExceeded: boolean;
}

export interface FilterContext {
  readonly constraints: HardConstraints;
  readonly term: Term;
  readonly excludedSections: ReadonlySet<string>;
}

export function createFilterContext(constraints: HardConstraints, term: Term): FilterContext {
  return { constraints, term, excludedSections: new Set(constraints.excludedSectionIds) };
}

interface Survivor {
  readonly section: Section;
  readonly timed: TimedMeeting[];
}

export function enumerateCourseOptions(course: Course, ctx: FilterContext): CourseOptionsResult {
  const rejectedSections: Partial<Record<SectionRejectionReason, number>> = {};
  const emptiedComponents: string[] = [];
  let totalSections = 0;
  let internalConflictOptions = 0;
  // Boxed so the flag set inside the recursive closure is visible to flow analysis afterwards.
  const limit = { exceeded: false };
  const options: CourseOption[] = [];

  for (const group of course.sectionGroups) {
    const survivors: Survivor[][] = [];
    for (const component of group.components) {
      const kept: Survivor[] = [];
      for (const section of component.sections) {
        totalSections++;
        const reason = sectionRejectionReason(section, ctx.constraints, ctx.excludedSections);
        if (reason) {
          rejectedSections[reason] = (rejectedSections[reason] ?? 0) + 1;
          continue;
        }
        const timed = section.meetings.filter(isTimed);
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

    // Depth-first cartesian product in section order, pruning internal conflicts early.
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

  const limitExceeded = limit.exceeded;
  return {
    options: limitExceeded ? [] : options,
    limitExceeded,
    diagnostics: {
      courseCode: course.code,
      totalSections,
      rejectedSections,
      internalConflictOptions,
      emptiedComponents,
      remainingOptions: limitExceeded ? 0 : options.length,
    },
  };
}
