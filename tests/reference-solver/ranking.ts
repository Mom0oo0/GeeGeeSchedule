/**
 * Independent implementation of docs/ranking-model.md: the three measures (§3) and the order (§4).
 * Gap time is counted on a minute-by-minute occupancy grid rather than with the document's running-maximum
 * formula, so that the reference and production code are unlikely to share the same off-by-one or merge bug.
 */
import type {
  ComponentKind,
  Course,
  DayOfWeek,
  RankMeasures,
  RankingGoals,
  RankingPreferences,
  ScheduleProblem,
  Section,
  TimedMeeting,
} from '@/engine/types';
import { chosenSections, type Combination } from './enumerate';

const MINUTES_PER_DAY = 1440;
const DAYS: readonly DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];

type Week = 'A' | 'B';

/** §2: week A = every|odd, week B = every|even. Dates are ignored; tba and async meetings contribute nothing. */
function weekMeetings(combination: Combination, week: Week): TimedMeeting[] {
  const result: TimedMeeting[] = [];
  for (const section of chosenSections(combination)) {
    for (const meeting of section.meetings) {
      if (meeting.type !== 'timed') continue;
      const inWeek =
        meeting.weekPattern === 'every' || meeting.weekPattern === (week === 'A' ? 'odd' : 'even');
      if (inWeek) result.push(meeting);
    }
  }
  return result;
}

function onDay(meetings: readonly TimedMeeting[], day: DayOfWeek): TimedMeeting[] {
  return meetings.filter((meeting) => meeting.day === day);
}

/** §3.1 */
function daysInWeek(meetings: readonly TimedMeeting[]): number {
  return DAYS.filter((day) => onDay(meetings, day).length > 0).length;
}

/** §3.2: days whose earliest timed meeting starts before `preferredStart`. */
function earlyStartDaysInWeek(meetings: readonly TimedMeeting[], preferredStart: number): number {
  return DAYS.filter((day) => {
    const today = onDay(meetings, day);
    return today.length > 0 && Math.min(...today.map((m) => m.start)) < preferredStart;
  }).length;
}

/** §3.2: days whose latest timed meeting ends after `preferredEnd`. */
function lateEndDaysInWeek(meetings: readonly TimedMeeting[], preferredEnd: number): number {
  return DAYS.filter((day) => {
    const today = onDay(meetings, day);
    return today.length > 0 && Math.max(...today.map((m) => m.end)) > preferredEnd;
  }).length;
}

/** §3.2: distinct preferred days off that have a timed meeting. */
function daysOffBrokenInWeek(
  meetings: readonly TimedMeeting[],
  preferredDaysOff: readonly DayOfWeek[],
): number {
  return [...new Set(preferredDaysOff)].filter((day) => onDay(meetings, day).length > 0).length;
}

/**
 * §3.3 for one day: the minutes between the first start and the last end that no meeting covers. Each maximal
 * free run inside that span is exactly one positive `start − prevEnd` term of the document's formula.
 */
function gapMinutesOnDay(today: readonly TimedMeeting[]): number {
  if (today.length === 0) return 0;
  const occupied = new Uint8Array(MINUTES_PER_DAY);
  for (const meeting of today) occupied.fill(1, meeting.start, meeting.end);
  const first = Math.min(...today.map((m) => m.start));
  const last = Math.max(...today.map((m) => m.end));
  let idle = 0;
  for (let t = first; t < last; t++) {
    if (occupied[t] === 0) idle++;
  }
  return idle;
}

function gapMinutesInWeek(meetings: readonly TimedMeeting[]): number {
  return DAYS.reduce<number>((sum, day) => sum + gapMinutesOnDay(onDay(meetings, day)), 0);
}

/** §2: a per-week measure is computed on week A and on week B and the two values are added. */
function overBothWeeks(
  combination: Combination,
  perWeek: (meetings: readonly TimedMeeting[]) => number,
): number {
  return perWeek(weekMeetings(combination, 'A')) + perWeek(weekMeetings(combination, 'B'));
}

function allSectionsOf(course: Course): Section[] {
  return course.sectionGroups.flatMap((group) => group.components.flatMap((component) => component.sections));
}

/**
 * §3.2 "Preferred sections". For each requested course, K is every kind that has a preferred section anywhere
 * in the course (any group, whether or not a hard constraint removes it). The chosen option misses kind k when
 * none of its sections is a preferred section of kind k. Kinds are read from the sections themselves.
 */
function sectionMisses(problem: ScheduleProblem, combination: Combination): number {
  const preferredIds = problem.preferences.preferredSectionIds;
  const isPreferred = (section: Section): boolean => preferredIds.includes(section.id);
  let misses = 0;
  combination.forEach((option, courseIndex) => {
    const course = problem.courses[courseIndex]!;
    const kinds = new Set<ComponentKind>(
      allSectionsOf(course)
        .filter(isPreferred)
        .map((section) => section.kind),
    );
    for (const kind of kinds) {
      const satisfied = option.sections.some((section) => section.kind === kind && isPreferred(section));
      if (!satisfied) misses++;
    }
  });
  return misses;
}

/** All measures of §3 for a combination whose i-th option belongs to the i-th requested course. */
export function measureCombination(problem: ScheduleProblem, combination: Combination): RankMeasures {
  const { preferredStart, preferredEnd, preferredDaysOff } = problem.preferences;
  const days = overBothWeeks(combination, daysInWeek);
  const gapMinutes = overBothWeeks(combination, gapMinutesInWeek);
  const earlyStartDays =
    preferredStart === null
      ? 0
      : overBothWeeks(combination, (week) => earlyStartDaysInWeek(week, preferredStart));
  const lateEndDays =
    preferredEnd === null ? 0 : overBothWeeks(combination, (week) => lateEndDaysInWeek(week, preferredEnd));
  const daysOffBroken = overBothWeeks(combination, (week) => daysOffBrokenInWeek(week, preferredDaysOff));
  const misses = sectionMisses(problem, combination);
  return {
    days,
    gapMinutes,
    missed: earlyStartDays + lateEndDays + daysOffBroken + 2 * misses,
    earlyStartDays,
    lateEndDays,
    daysOffBroken,
    sectionMisses: misses,
  };
}

/** §4.1 */
export function isRankingActive(preferences: RankingPreferences): boolean {
  return (
    preferences.goals.fewerDays ||
    preferences.goals.compactDays ||
    preferences.preferredStart !== null ||
    preferences.preferredEnd !== null ||
    preferences.preferredDaysOff.length > 0 ||
    preferences.preferredSectionIds.length > 0
  );
}

export interface Rankable {
  readonly number: number;
  readonly measures: RankMeasures;
}

/** §4: negative when `a` ranks before `b`. Steps 1 and 3 apply only when their goal is switched on. */
export function compareRanking(goals: RankingGoals, a: Rankable, b: Rankable): number {
  if (goals.fewerDays && a.measures.days !== b.measures.days) return a.measures.days - b.measures.days;
  if (a.measures.missed !== b.measures.missed) return a.measures.missed - b.measures.missed;
  if (goals.compactDays && a.measures.gapMinutes !== b.measures.gapMinutes) {
    return a.measures.gapMinutes - b.measures.gapMinutes;
  }
  return a.number - b.number;
}
