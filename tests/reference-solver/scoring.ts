/**
 * Independent scorer for docs/scoring-model.md. Time-based metrics are computed on a minute-by-minute occupancy
 * grid rather than with interval arithmetic, so that the reference and production scorers are unlikely to share
 * the same off-by-one or merge bug.
 */
import {
  AVAILABILITY_COST,
  DELIVERY_PARTIAL_MISMATCH,
  HALF_SATURATION,
  RATING_MAX,
  RATING_MIN,
  RATING_PRIOR_MEAN,
  RATING_PRIOR_STRENGTH,
} from '@/engine/scoring/constants';
import {
  METRIC_IDS,
  type Course,
  type DayOfWeek,
  type DeliveryMode,
  type MetricId,
  type ScheduleProblem,
  type Section,
  type SoftPreferences,
  type TimedMeeting,
} from '@/engine/types';
import { chosenSections, type Combination } from './enumerate';

export interface ReferenceMetric {
  readonly raw: number;
  readonly penalty: number;
  readonly active: boolean;
}

export interface ReferenceScore {
  readonly penalty: number;
  readonly metrics: Record<MetricId, ReferenceMetric>;
}

const MINUTES_PER_DAY = 1440;
const DAYS: readonly DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
const BALANCE_DAYS: readonly DayOfWeek[] = [0, 1, 2, 3, 4];

export function sat(x: number, k: number): number {
  return x / (x + k);
}

interface WeekMeeting {
  readonly meeting: TimedMeeting;
  readonly campus: boolean;
}

type Week = 'A' | 'B';

/** §3: week A = every|odd, week B = every|even; date ranges are ignored for scoring. */
function weekMeetings(combination: Combination, week: Week): WeekMeeting[] {
  const result: WeekMeeting[] = [];
  for (const section of chosenSections(combination)) {
    const campus = section.delivery === 'in-person' || section.delivery === 'hybrid';
    for (const meeting of section.meetings) {
      if (meeting.type !== 'timed') continue;
      const inWeek =
        meeting.weekPattern === 'every' || meeting.weekPattern === (week === 'A' ? 'odd' : 'even');
      if (inWeek) result.push({ meeting, campus });
    }
  }
  return result;
}

function onDay(meetings: readonly WeekMeeting[], day: DayOfWeek): WeekMeeting[] {
  return meetings.filter((m) => m.meeting.day === day);
}

/** occupied[t] is true when minute [t, t+1) is covered by some meeting (half-open intervals). */
function occupancy(meetings: readonly WeekMeeting[]): Uint8Array {
  const occupied = new Uint8Array(MINUTES_PER_DAY);
  for (const { meeting } of meetings) occupied.fill(1, meeting.start, meeting.end);
  return occupied;
}

/**
 * Idle minutes between the first start and the last end of the day. Each maximal free run inside that span is
 * exactly one `next.start − prevEnd` term of the doc's running-maximum formula, so summing free minutes gives
 * `gaps` and the longest run gives the day's `maxGap`.
 */
function dayGaps(meetings: readonly WeekMeeting[]): { total: number; longest: number } {
  if (meetings.length === 0) return { total: 0, longest: 0 };
  const occupied = occupancy(meetings);
  const first = Math.min(...meetings.map((m) => m.meeting.start));
  const last = Math.max(...meetings.map((m) => m.meeting.end));
  let total = 0;
  let longest = 0;
  let run = 0;
  for (let t = first; t < last; t++) {
    if (occupied[t] === 1) {
      run = 0;
    } else {
      total++;
      run++;
      longest = Math.max(longest, run);
    }
  }
  return { total, longest };
}

function gapsWeek(meetings: readonly WeekMeeting[]): number {
  return DAYS.reduce<number>((sum, day) => sum + dayGaps(onDay(meetings, day)).total, 0);
}

function maxGapWeek(meetings: readonly WeekMeeting[]): number {
  return DAYS.reduce<number>((max, day) => Math.max(max, dayGaps(onDay(meetings, day)).longest), 0);
}

function campusDaysWeek(meetings: readonly WeekMeeting[]): number {
  return DAYS.filter((day) => onDay(meetings, day).some((m) => m.campus)).length;
}

// "last campus meeting end" read as the latest end among campus meetings (see report: ambiguous with nesting).
function campusTimeWeek(meetings: readonly WeekMeeting[]): number {
  let total = 0;
  for (const day of DAYS) {
    const campus = onDay(meetings, day).filter((m) => m.campus);
    if (campus.length === 0) continue;
    total += Math.max(...campus.map((m) => m.meeting.end)) - Math.min(...campus.map((m) => m.meeting.start));
  }
  return total;
}

function earlyStartWeek(meetings: readonly WeekMeeting[], preferredStart: number): number {
  let total = 0;
  for (const day of DAYS) {
    const today = onDay(meetings, day);
    if (today.length === 0) continue;
    total += Math.max(0, preferredStart - Math.min(...today.map((m) => m.meeting.start)));
  }
  return total;
}

function lateEndWeek(meetings: readonly WeekMeeting[], preferredEnd: number): number {
  let total = 0;
  for (const day of DAYS) {
    const today = onDay(meetings, day);
    if (today.length === 0) continue;
    total += Math.max(0, Math.max(...today.map((m) => m.meeting.end)) - preferredEnd);
  }
  return total;
}

function daysOffWeek(meetings: readonly WeekMeeting[], preferredDaysOff: readonly DayOfWeek[]): number {
  return [...new Set(preferredDaysOff)].filter((day) => onDay(meetings, day).length > 0).length;
}

/** A day passes if some run of free minutes inside [windowStart, windowEnd) is at least `minutes` long. */
function lunchWeek(
  meetings: readonly WeekMeeting[],
  windowStart: number,
  windowEnd: number,
  minutes: number,
): number {
  let violations = 0;
  for (const day of DAYS) {
    const today = onDay(meetings, day);
    if (today.length === 0) continue;
    const occupied = occupancy(today);
    let longest = 0;
    let run = 0;
    for (let t = windowStart; t < windowEnd; t++) {
      run = occupied[t] === 1 ? 0 : run + 1;
      longest = Math.max(longest, run);
    }
    if (longest < minutes) violations++;
  }
  return violations;
}

// Total class minutes is the plain sum of durations (literal reading), not the length of their union.
function balanceWeek(meetings: readonly WeekMeeting[]): number {
  const totals = BALANCE_DAYS.map((day) =>
    onDay(meetings, day).reduce((sum, m) => sum + (m.meeting.end - m.meeting.start), 0),
  );
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
  const variance = totals.reduce((sum, t) => sum + (t - mean) * (t - mean), 0) / totals.length;
  return Math.sqrt(variance);
}

export function bayesianRating(overall: number, reviewCount: number): number {
  return (
    (RATING_PRIOR_STRENGTH * RATING_PRIOR_MEAN + reviewCount * overall) /
    (RATING_PRIOR_STRENGTH + reviewCount)
  );
}

function sectionRating(problem: ScheduleProblem, section: Section): number {
  const adjusted: number[] = [];
  for (const id of section.instructorIds) {
    const rating = problem.instructors[id]?.rating ?? null;
    if (rating !== null) adjusted.push(bayesianRating(rating.overall, rating.reviewCount));
  }
  if (adjusted.length === 0) return RATING_PRIOR_MEAN;
  return adjusted.reduce((a, b) => a + b, 0) / adjusted.length;
}

function ratingRaw(problem: ScheduleProblem, combination: Combination): number {
  const coursePenalties = combination.map((option) => {
    const penalties = option.sections.map(
      (section) => (RATING_MAX - sectionRating(problem, section)) / (RATING_MAX - RATING_MIN),
    );
    return penalties.reduce((a, b) => a + b, 0) / penalties.length;
  });
  return coursePenalties.reduce((a, b) => a + b, 0) / coursePenalties.length;
}

function listsAny(section: Section, instructorIds: readonly string[]): boolean {
  return section.instructorIds.some((id) => instructorIds.includes(id));
}

function allSectionsOf(course: Course): Section[] {
  return course.sectionGroups.flatMap((group) => group.components.flatMap((component) => component.sections));
}

function instructorsRaw(problem: ScheduleProblem, combination: Combination): number {
  const { preferredInstructorIds, avoidedInstructorIds } = problem.preferences;
  const missedPreferred = combination.filter(
    (option) =>
      allSectionsOf(option.course).some((section) => listsAny(section, preferredInstructorIds)) &&
      !option.sections.some((section) => listsAny(section, preferredInstructorIds)),
  ).length;
  const avoidedSections = chosenSections(combination).filter((section) =>
    listsAny(section, avoidedInstructorIds),
  ).length;
  return missedPreferred + avoidedSections;
}

export function availabilityCost(section: Section): number {
  const { status, waitlistSize, waitlistCapacity } = section.availability;
  switch (status) {
    case 'open':
      return AVAILABILITY_COST.open;
    case 'unknown':
      return AVAILABILITY_COST.unknown;
    case 'closed':
      return AVAILABILITY_COST.closed;
    case 'waitlist':
      if (waitlistSize !== null && waitlistCapacity !== null && waitlistCapacity > 0) {
        return (
          AVAILABILITY_COST.waitlistBase +
          AVAILABILITY_COST.waitlistSpan * Math.min(1, waitlistSize / waitlistCapacity)
        );
      }
      return AVAILABILITY_COST.waitlistUnknownSize;
    case 'cancelled':
      // Unreachable for valid schedules (H3); a cancelled section reaching the scorer is an oracle bug.
      throw new Error(`cancelled section ${section.id} reached the scorer`);
  }
}

function deliveryCost(delivery: DeliveryMode, preferred: DeliveryMode): number {
  if (delivery === preferred) return 0;
  if (delivery === 'hybrid' || preferred === 'hybrid') return DELIVERY_PARTIAL_MISMATCH;
  return 1;
}

/**
 * The "Active when" column of scoring-model.md §4, ignoring the weight. A metric without a target has no
 * meaningful raw value; the reference reports 0 for it.
 */
export function metricHasTarget(id: MetricId, preferences: SoftPreferences): boolean {
  switch (id) {
    case 'earlyStart':
      return preferences.preferredStart !== null;
    case 'lateEnd':
      return preferences.preferredEnd !== null;
    case 'daysOff':
      return preferences.preferredDaysOff.length > 0;
    case 'lunch':
      return preferences.lunch !== null;
    case 'instructors':
      return preferences.preferredInstructorIds.length > 0 || preferences.avoidedInstructorIds.length > 0;
    case 'delivery':
      return preferences.preferredDelivery !== null;
    default:
      return true;
  }
}

function perWeekAverage(combination: Combination, f: (meetings: readonly WeekMeeting[]) => number): number {
  return (f(weekMeetings(combination, 'A')) + f(weekMeetings(combination, 'B'))) / 2;
}

function rawValue(id: MetricId, problem: ScheduleProblem, combination: Combination): number {
  const prefs = problem.preferences;
  switch (id) {
    case 'gaps':
      return perWeekAverage(combination, gapsWeek);
    case 'maxGap':
      return Math.max(maxGapWeek(weekMeetings(combination, 'A')), maxGapWeek(weekMeetings(combination, 'B')));
    case 'campusDays':
      return perWeekAverage(combination, campusDaysWeek);
    case 'campusTime':
      return perWeekAverage(combination, campusTimeWeek);
    case 'earlyStart': {
      const preferred = prefs.preferredStart;
      return preferred === null ? 0 : perWeekAverage(combination, (w) => earlyStartWeek(w, preferred));
    }
    case 'lateEnd': {
      const preferred = prefs.preferredEnd;
      return preferred === null ? 0 : perWeekAverage(combination, (w) => lateEndWeek(w, preferred));
    }
    case 'daysOff':
      return perWeekAverage(combination, (w) => daysOffWeek(w, prefs.preferredDaysOff));
    case 'lunch': {
      const lunch = prefs.lunch;
      return lunch === null
        ? 0
        : perWeekAverage(combination, (w) => lunchWeek(w, lunch.windowStart, lunch.windowEnd, lunch.minutes));
    }
    case 'balance':
      return perWeekAverage(combination, balanceWeek);
    case 'rating':
      return ratingRaw(problem, combination);
    case 'instructors':
      return instructorsRaw(problem, combination);
    case 'availability':
      return chosenSections(combination).reduce((sum, section) => sum + availabilityCost(section), 0);
    case 'delivery': {
      const preferred = prefs.preferredDelivery;
      if (preferred === null) return 0;
      return chosenSections(combination).reduce(
        (sum, section) => sum + deliveryCost(section.delivery, preferred),
        0,
      );
    }
  }
}

function penaltyOf(id: MetricId, raw: number): number {
  return id === 'rating' ? raw : sat(raw, HALF_SATURATION[id]);
}

export function scoreCombination(problem: ScheduleProblem, combination: Combination): ReferenceScore {
  const metrics = {} as Record<MetricId, ReferenceMetric>;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const id of METRIC_IDS) {
    const raw = rawValue(id, problem, combination);
    const penalty = penaltyOf(id, raw);
    const weight = problem.preferences.weights[id];
    const active = metricHasTarget(id, problem.preferences) && weight > 0;
    metrics[id] = { raw, penalty, active };
    if (active) {
      weightedSum += weight * penalty;
      weightTotal += weight;
    }
  }
  return { penalty: weightTotal === 0 ? 0 : weightedSum / weightTotal, metrics };
}
