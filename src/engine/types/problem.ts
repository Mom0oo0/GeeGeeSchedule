import type { Course, DayOfWeek, Minutes, Term } from './model';

/**
 * Hard constraints (docs/scheduling-semantics.md §4). A schedule violating any of these is invalid.
 */
export interface HardConstraints {
  /** Sections the student removed. */
  readonly excludedSectionIds: readonly string[];
  readonly blockedTimes: readonly TimeBlock[];
  readonly requiredDaysOff: readonly DayOfWeek[];
  readonly earliestStart: Minutes | null;
  readonly latestEnd: Minutes | null;
  readonly availabilityMode: AvailabilityMode;
}

/** `include-full` also admits sections that are full or have a waitlist (docs/scheduling-semantics.md §5.1). */
export type AvailabilityMode = 'open-only' | 'include-full';

export interface TimeBlock {
  readonly day: DayOfWeek;
  readonly start: Minutes;
  readonly end: Minutes;
}

/** Optional goals, applied in a fixed order (docs/ranking-model.md §4). */
export interface RankingGoals {
  readonly fewerDays: boolean;
  readonly compactDays: boolean;
}

/** What orders the ranked schedules (docs/ranking-model.md). None of this can make a schedule invalid. */
export interface RankingPreferences {
  readonly goals: RankingGoals;
  readonly preferredStart: Minutes | null;
  readonly preferredEnd: Minutes | null;
  readonly preferredDaysOff: readonly DayOfWeek[];
  readonly preferredSectionIds: readonly string[];
}

export interface ScheduleProblem {
  readonly term: Term;
  /** Requested courses with full section data. Their order defines schedule numbering. */
  readonly courses: readonly Course[];
  readonly constraints: HardConstraints;
  readonly preferences: RankingPreferences;
  /** How many ranked schedules to return. */
  readonly topK: number;
  /** How many schedules to list, in canonical order. */
  readonly maxListed: number;
}

export interface SolveLimits {
  /** Wall-clock budget; when exceeded the result is marked partial. */
  readonly timeLimitMs: number;
  /** Search-node budget; when exceeded the result is marked partial. */
  readonly maxNodes: number;
}
