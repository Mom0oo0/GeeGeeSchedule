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

export type HardRuleId =
  | 'H2-conflict'
  | 'H3-cancelled'
  | 'H4-locked'
  | 'H5-excluded'
  | 'H6-excludedInstructor'
  | 'H7-blockedTime'
  | 'H8-requiredDayOff'
  | 'H9-earliestStart'
  | 'H10-latestEnd'
  | 'H11-language'
  | 'H12-delivery'
  | 'H13-availability'
  | 'H14-waitlistSize'
  | 'H15-waitlistedCourses'
  | 'H16-tba';

type Check = (problem: ScheduleProblem, combination: Combination) => boolean;

function isTimed(meeting: Meeting): meeting is TimedMeeting {
  return meeting.type === 'timed';
}

function timedMeetings(combination: Combination): TimedMeeting[] {
  return chosenSections(combination).flatMap((section) => section.meetings.filter(isTimed));
}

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

export const violatesCancelled: Check = (_problem, combination) =>
  chosenSections(combination).some((section) => section.availability.status === 'cancelled');

// H4: a locked ID only binds if some requested course actually contains a section with that ID.
export const violatesLocked: Check = (problem, combination) => {
  const requestedIds = new Set<string>();
  for (const course of problem.courses)
    for (const group of course.sectionGroups)
      for (const component of group.components)
        for (const section of component.sections) requestedIds.add(section.id);
  const chosenIds = new Set(chosenSections(combination).map((section) => section.id));
  return problem.constraints.lockedSectionIds.some((id) => requestedIds.has(id) && !chosenIds.has(id));
};

export const violatesExcluded: Check = (problem, combination) =>
  chosenSections(combination).some((section) => problem.constraints.excludedSectionIds.includes(section.id));

export const violatesExcludedInstructor: Check = (problem, combination) =>
  chosenSections(combination).some((section) =>
    section.instructorIds.some((id) => problem.constraints.excludedInstructorIds.includes(id)),
  );

// H7: weekly, so week pattern and date range are deliberately ignored.
export const violatesBlockedTime: Check = (problem, combination) =>
  timedMeetings(combination).some((meeting) =>
    problem.constraints.blockedTimes.some(
      (block) => block.day === meeting.day && meeting.start < block.end && block.start < meeting.end,
    ),
  );

export const violatesRequiredDayOff: Check = (problem, combination) =>
  timedMeetings(combination).some((meeting) => problem.constraints.requiredDaysOff.includes(meeting.day));

export const violatesEarliestStart: Check = (problem, combination) => {
  const earliest = problem.constraints.earliestStart;
  if (earliest === null) return false;
  return timedMeetings(combination).some((meeting) => meeting.start < earliest);
};

export const violatesLatestEnd: Check = (problem, combination) => {
  const latest = problem.constraints.latestEnd;
  if (latest === null) return false;
  return timedMeetings(combination).some((meeting) => meeting.end > latest);
};

// H11: lists are never empty (rejected at validation), so "bilingual satisfies any non-empty list" means always.
export const violatesLanguage: Check = (problem, combination) => {
  const languages = problem.constraints.languages;
  if (languages === null) return false;
  return chosenSections(combination).some(
    (section) => section.language !== 'bilingual' && !languages.includes(section.language),
  );
};

export const violatesDelivery: Check = (problem, combination) => {
  const modes = problem.constraints.deliveryModes;
  if (modes === null) return false;
  return chosenSections(combination).some((section) => !modes.includes(section.delivery));
};

/** §5.1 table, transcribed cell by cell. 'ifAllowUnknown' is the "only if allowUnknownAvailability" cell. */
const ADMISSIBILITY: Readonly<
  Record<AvailabilityStatus, Readonly<Record<AvailabilityMode, boolean | 'ifAllowUnknown'>>>
> = {
  open: { 'open-only': true, 'allow-waitlist': true, planning: true },
  waitlist: { 'open-only': false, 'allow-waitlist': true, planning: true },
  closed: { 'open-only': false, 'allow-waitlist': false, planning: true },
  unknown: { 'open-only': 'ifAllowUnknown', 'allow-waitlist': 'ifAllowUnknown', planning: true },
  cancelled: { 'open-only': false, 'allow-waitlist': false, planning: false },
};

export function isAdmissible(section: Section, mode: AvailabilityMode, allowUnknown: boolean): boolean {
  const cell = ADMISSIBILITY[section.availability.status][mode];
  return cell === 'ifAllowUnknown' ? allowUnknown : cell;
}

export const violatesAvailability: Check = (problem, combination) =>
  chosenSections(combination).some(
    (section) =>
      !isAdmissible(
        section,
        problem.constraints.availabilityMode,
        problem.constraints.allowUnknownAvailability,
      ),
  );

// H14 applies in every mode, planning included.
export const violatesWaitlistSize: Check = (problem, combination) => {
  const max = problem.constraints.maxWaitlistSize;
  if (max === null) return false;
  return chosenSections(combination).some((section) => {
    if (section.availability.status !== 'waitlist') return false;
    const size = section.availability.waitlistSize;
    return size === null || size > max;
  });
};

// H15 counts courses, not sections: two waitlisted components of one course count once.
export const violatesWaitlistedCourses: Check = (problem, combination) => {
  const max = problem.constraints.maxWaitlistedCourses;
  if (max === null) return false;
  const waitlistedCourses = combination.filter((option) =>
    option.sections.some((section) => section.availability.status === 'waitlist'),
  ).length;
  return waitlistedCourses > max;
};

export const violatesTba: Check = (problem, combination) =>
  !problem.constraints.allowTba &&
  chosenSections(combination).some((section) => section.meetings.some((meeting) => meeting.type === 'tba'));

const CHECKS: readonly (readonly [HardRuleId, Check])[] = [
  ['H2-conflict', violatesMeetingConflict],
  ['H3-cancelled', violatesCancelled],
  ['H4-locked', violatesLocked],
  ['H5-excluded', violatesExcluded],
  ['H6-excludedInstructor', violatesExcludedInstructor],
  ['H7-blockedTime', violatesBlockedTime],
  ['H8-requiredDayOff', violatesRequiredDayOff],
  ['H9-earliestStart', violatesEarliestStart],
  ['H10-latestEnd', violatesLatestEnd],
  ['H11-language', violatesLanguage],
  ['H12-delivery', violatesDelivery],
  ['H13-availability', violatesAvailability],
  ['H14-waitlistSize', violatesWaitlistSize],
  ['H15-waitlistedCourses', violatesWaitlistedCourses],
  ['H16-tba', violatesTba],
];

/** All violated rules (H1 holds by construction: a combination has exactly one option per course). */
export function findViolations(problem: ScheduleProblem, combination: Combination): HardRuleId[] {
  return CHECKS.filter(([, check]) => check(problem, combination)).map(([id]) => id);
}

export function isValidCombination(problem: ScheduleProblem, combination: Combination): boolean {
  return !CHECKS.some(([, check]) => check(problem, combination));
}
