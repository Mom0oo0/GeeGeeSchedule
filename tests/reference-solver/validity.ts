/**
 * Hard constraints, transcribed one rule at a time from docs/scheduling-semantics.md §3–§5.
 * Each check looks only at a complete combination and favours the most literal, brute-force reading.
 */
import type {
  AvailabilityMode,
  AvailabilityStatus,
  Meeting,
  ScheduleProblem,
  Section,
  TimedMeeting,
} from '@/engine/types';
import { chosenSections, type Combination } from './enumerate';

export type HardRuleId = 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6' | 'H7' | 'H8' | 'H9';

type Check = (problem: ScheduleProblem, combination: Combination) => boolean;

function isTimed(meeting: Meeting): meeting is TimedMeeting {
  return meeting.type === 'timed';
}

function timedMeetings(combination: Combination): TimedMeeting[] {
  return chosenSections(combination).flatMap((section) => section.meetings.filter(isTimed));
}

/**
 * H1: exactly one option per requested course, where an option is one group of that course and exactly one
 * section from each of the group's components, in component order (§2.1). Combinations built by the oracle's
 * own enumeration satisfy this by construction; the check matters for combinations built from elsewhere.
 */
export const violatesStructure: Check = (problem, combination) => {
  if (combination.length !== problem.courses.length) return true;
  return combination.some((option, courseIndex) => {
    const course = problem.courses[courseIndex]!;
    if (option.course !== undefined && option.course.code !== course.code) return true;
    const isOptionOfSomeGroup = course.sectionGroups.some(
      (group) =>
        group.id === option.groupId &&
        group.components.length === option.sections.length &&
        group.components.every((component, componentIndex) =>
          component.sections.some((section) => section.id === option.sections[componentIndex]!.id),
        ),
    );
    return !isOptionOfSomeGroup;
  });
};

/** §3, all four conditions, with missing dates replaced by the term bounds. */
export function meetingsConflict(problem: ScheduleProblem, m1: TimedMeeting, m2: TimedMeeting): boolean {
  const sameDay = m1.day === m2.day;
  const timesOverlap = m1.start < m2.end && m2.start < m1.end;
  const patternsIntersect =
    m1.weekPattern === 'every' || m2.weekPattern === 'every' || m1.weekPattern === m2.weekPattern;
  const s1 = m1.startDate ?? problem.term.startDate;
  const e1 = m1.endDate ?? problem.term.endDate;
  const s2 = m2.startDate ?? problem.term.startDate;
  const e2 = m2.endDate ?? problem.term.endDate;
  const datesIntersect = s1 <= e2 && s2 <= e1;
  return sameDay && timesOverlap && patternsIntersect && datesIntersect;
}

// H2: every unordered pair, including two meetings of one section, so internal conflicts are caught too.
export const violatesMeetingConflict: Check = (problem, combination) => {
  const meetings = timedMeetings(combination);
  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      if (meetingsConflict(problem, meetings[i]!, meetings[j]!)) return true;
    }
  }
  return false;
};

// H3: in every mode.
export const violatesCancelled: Check = (_problem, combination) =>
  chosenSections(combination).some((section) => section.availability.status === 'cancelled');

// H4: excluded IDs of sections that are in no requested course can never match a chosen section.
export const violatesExcluded: Check = (problem, combination) =>
  chosenSections(combination).some((section) => problem.constraints.excludedSectionIds.includes(section.id));

// H5: weekly, so week pattern and date range are deliberately ignored.
export const violatesBlockedTime: Check = (problem, combination) =>
  timedMeetings(combination).some((meeting) =>
    problem.constraints.blockedTimes.some(
      (block) => block.day === meeting.day && meeting.start < block.end && block.start < meeting.end,
    ),
  );

// H6: any timed meeting on a listed day, whatever the delivery, week pattern or dates.
export const violatesRequiredDayOff: Check = (problem, combination) =>
  timedMeetings(combination).some((meeting) => problem.constraints.requiredDaysOff.includes(meeting.day));

// H7
export const violatesEarliestStart: Check = (problem, combination) => {
  const earliest = problem.constraints.earliestStart;
  if (earliest === null) return false;
  return timedMeetings(combination).some((meeting) => meeting.start < earliest);
};

// H8
export const violatesLatestEnd: Check = (problem, combination) => {
  const latest = problem.constraints.latestEnd;
  if (latest === null) return false;
  return timedMeetings(combination).some((meeting) => meeting.end > latest);
};

/**
 * §5.1 table, transcribed cell by cell in the document's row order. `include-full` keeps full (`closed`) and
 * waitlisted sections. The cancelled row reads "no (H3)": inadmissible in both modes.
 */
const ADMISSIBILITY: Readonly<Record<AvailabilityStatus, Readonly<Record<AvailabilityMode, boolean>>>> = {
  open: { 'open-only': true, 'include-full': true },
  waitlist: { 'open-only': false, 'include-full': true },
  closed: { 'open-only': false, 'include-full': true },
  unknown: { 'open-only': true, 'include-full': true },
  cancelled: { 'open-only': false, 'include-full': false },
};

export function isAdmissible(section: Section, mode: AvailabilityMode): boolean {
  return ADMISSIBILITY[section.availability.status][mode];
}

// H9: the counts are display only; status alone decides.
export const violatesAvailability: Check = (problem, combination) =>
  chosenSections(combination).some((section) => !isAdmissible(section, problem.constraints.availabilityMode));

const CHECKS: readonly (readonly [HardRuleId, Check])[] = [
  ['H1', violatesStructure],
  ['H2', violatesMeetingConflict],
  ['H3', violatesCancelled],
  ['H4', violatesExcluded],
  ['H5', violatesBlockedTime],
  ['H6', violatesRequiredDayOff],
  ['H7', violatesEarliestStart],
  ['H8', violatesLatestEnd],
  ['H9', violatesAvailability],
];

/** All violated rules, in rule order H1..H9. A cancelled section is reported under both H3 and H9 (§5.1). */
export function findViolations(problem: ScheduleProblem, combination: Combination): HardRuleId[] {
  return CHECKS.filter(([, check]) => check(problem, combination)).map(([id]) => id);
}

export function isValidCombination(problem: ScheduleProblem, combination: Combination): boolean {
  return !CHECKS.some(([, check]) => check(problem, combination));
}
