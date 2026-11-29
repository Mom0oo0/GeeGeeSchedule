import type { Course, DayOfWeek, DeliveryMode, Instructor, Language, Minutes, Term } from './model';

/**
 * Hard constraints (docs/scheduling-semantics.md §4). A schedule violating any of these is invalid.
 * "Any" is expressed as null, never as an empty array.
 */
export interface HardConstraints {
  readonly lockedSectionIds: readonly string[];
  readonly excludedSectionIds: readonly string[];
  readonly excludedInstructorIds: readonly string[];
  readonly blockedTimes: readonly TimeBlock[];
  readonly requiredDaysOff: readonly DayOfWeek[];
  readonly earliestStart: Minutes | null;
  readonly latestEnd: Minutes | null;
  readonly languages: readonly Language[] | null;
  readonly deliveryModes: readonly DeliveryMode[] | null;
  readonly availabilityMode: AvailabilityMode;
  readonly allowUnknownAvailability: boolean;
  readonly maxWaitlistSize: number | null;
  readonly maxWaitlistedCourses: number | null;
  readonly allowTba: boolean;
}

export type AvailabilityMode = 'open-only' | 'allow-waitlist' | 'planning';

export interface TimeBlock {
  readonly day: DayOfWeek;
  readonly start: Minutes;
  readonly end: Minutes;
}

/** Metric identifiers, in canonical evaluation order (docs/scoring-model.md §4). */
export const METRIC_IDS = [
  'gaps',
  'maxGap',
  'campusDays',
  'campusTime',
  'earlyStart',
  'lateEnd',
  'daysOff',
  'lunch',
  'balance',
  'rating',
  'instructors',
  'availability',
  'delivery',
] as const;

export type MetricId = (typeof METRIC_IDS)[number];

/** Integer weights 0–10; 0 turns a metric off. */
export type MetricWeights = Readonly<Record<MetricId, number>>;

/** Soft preferences (docs/scoring-model.md). */
export interface SoftPreferences {
  readonly weights: MetricWeights;
  readonly preferredStart: Minutes | null;
  readonly preferredEnd: Minutes | null;
  readonly preferredDaysOff: readonly DayOfWeek[];
  readonly lunch: LunchPreference | null;
  readonly preferredInstructorIds: readonly string[];
  readonly avoidedInstructorIds: readonly string[];
  readonly preferredDelivery: DeliveryMode | null;
}

export interface LunchPreference {
  readonly windowStart: Minutes;
  readonly windowEnd: Minutes;
  readonly minutes: Minutes;
}

export interface ScheduleProblem {
  readonly term: Term;
  /** Requested courses with full section data. */
  readonly courses: readonly Course[];
  readonly constraints: HardConstraints;
  readonly preferences: SoftPreferences;
  /** Instructors referenced by the courses; missing entries are treated as unrated. */
  readonly instructors: Readonly<Record<string, Instructor>>;
  readonly topK: number;
}

export interface SolveLimits {
  /** Wall-clock budget; when exceeded the result is marked best-found. */
  readonly timeLimitMs: number;
  /** Search-node budget; when exceeded the result is marked best-found. */
  readonly maxNodes: number;
}
