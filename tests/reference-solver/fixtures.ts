/**
 * Terse builders for the oracle's hand-written fixtures. Kept separate from tests/support so the oracle's
 * fixtures do not depend on helpers written for production-engine tests. Defaults are permissive so each test
 * isolates one rule.
 */
import type {
  Availability,
  Course,
  DayOfWeek,
  HardConstraints,
  Instructor,
  Meeting,
  MetricWeights,
  ScheduleProblem,
  Section,
  SectionGroup,
  SoftPreferences,
  Term,
  TimedMeeting,
} from '@/engine/types';
import { METRIC_IDS } from '@/engine/types';

export const TERM: Term = {
  id: '2026-fall',
  name: 'Fall 2026',
  startDate: '2026-09-02',
  endDate: '2026-12-02',
};

type TimedExtras = Partial<Pick<TimedMeeting, 'weekPattern' | 'startDate' | 'endDate'>>;

export function timed(day: DayOfWeek, start: number, end: number, extras: TimedExtras = {}): TimedMeeting {
  return { type: 'timed', day, start, end, weekPattern: 'every', ...extras };
}

export const TBA: Meeting = { type: 'tba' };
export const ASYNC: Meeting = { type: 'async' };

export function availability(overrides: Partial<Availability> = {}): Availability {
  return {
    status: 'open',
    capacity: 100,
    enrolled: 50,
    waitlistCapacity: null,
    waitlistSize: null,
    reservedSeats: null,
    restrictions: [],
    updatedAt: '2026-08-15T12:00:00Z',
    ...overrides,
  };
}

export interface SectionOptions {
  readonly meetings?: readonly Meeting[];
  readonly instructorIds?: readonly string[];
  readonly language?: Section['language'];
  readonly delivery?: Section['delivery'];
  readonly kind?: Section['kind'];
  readonly availability?: Partial<Availability>;
}

export function section(id: string, options: SectionOptions = {}): Section {
  return {
    id,
    code: id.slice(id.lastIndexOf('-') + 1),
    kind: options.kind ?? 'LEC',
    instructorIds: options.instructorIds ?? [],
    language: options.language ?? 'en',
    delivery: options.delivery ?? 'in-person',
    meetings: options.meetings ?? [timed(0, 510, 600)],
    availability: availability(options.availability),
  };
}

/** Each inner array is one component's alternatives. */
export function group(id: string, components: readonly (readonly Section[])[]): SectionGroup {
  return { id, components: components.map((sections) => ({ kind: sections[0]?.kind ?? 'LEC', sections })) };
}

export function course(code: string, groups: readonly SectionGroup[]): Course {
  return { code, title: code, credits: 3, faculty: 'Test', department: 'Test', sectionGroups: groups };
}

/** A course with a single group "A" whose single component offers the given alternatives. */
export function simpleCourse(code: string, ...alternatives: readonly Section[]): Course {
  return course(code, [group('A', [alternatives])]);
}

export function weights(nonZero: Partial<MetricWeights>): MetricWeights {
  const zero = Object.fromEntries(METRIC_IDS.map((id) => [id, 0])) as Record<keyof MetricWeights, number>;
  return { ...zero, ...nonZero };
}

export const PERMISSIVE_CONSTRAINTS: HardConstraints = {
  lockedSectionIds: [],
  excludedSectionIds: [],
  excludedInstructorIds: [],
  blockedTimes: [],
  requiredDaysOff: [],
  earliestStart: null,
  latestEnd: null,
  languages: null,
  deliveryModes: null,
  availabilityMode: 'planning',
  allowUnknownAvailability: true,
  maxWaitlistSize: null,
  maxWaitlistedCourses: null,
  allowTba: true,
};

/** Every weight zero and no targets, so P = 0 unless a test opts in. */
export const NEUTRAL_PREFERENCES: SoftPreferences = {
  weights: weights({}),
  preferredStart: null,
  preferredEnd: null,
  preferredDaysOff: [],
  lunch: null,
  preferredInstructorIds: [],
  avoidedInstructorIds: [],
  preferredDelivery: null,
};

export function instructor(id: string, rating: { overall: number; reviewCount: number } | null): Instructor {
  return {
    id,
    name: id,
    rating:
      rating === null
        ? null
        : { ...rating, difficulty: null, sourceUrl: null, updatedAt: '2026-08-15T12:00:00Z' },
  };
}

export interface ProblemOptions {
  readonly constraints?: Partial<HardConstraints>;
  readonly preferences?: Partial<SoftPreferences>;
  readonly instructors?: readonly Instructor[];
  readonly topK?: number;
}

export function problem(courses: readonly Course[], options: ProblemOptions = {}): ScheduleProblem {
  return {
    term: TERM,
    courses,
    constraints: { ...PERMISSIVE_CONSTRAINTS, ...options.constraints },
    preferences: { ...NEUTRAL_PREFERENCES, ...options.preferences },
    instructors: Object.fromEntries((options.instructors ?? []).map((i) => [i.id, i])),
    topK: options.topK ?? 10,
  };
}
