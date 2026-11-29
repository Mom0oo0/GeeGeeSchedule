import type { MetricId } from './problem';

/** One chosen option per requested course. */
export interface CourseChoice {
  readonly courseCode: string;
  readonly groupId: string;
  /** One section ID per component of the chosen group, in component order. */
  readonly sectionIds: readonly string[];
}

export interface MetricResult {
  /** Raw value in the metric's natural unit (minutes, days, counts). */
  readonly raw: number;
  /** Normalized penalty in [0, 1); 0 = fully satisfied. */
  readonly penalty: number;
  readonly weight: number;
  /** Inactive metrics (no target configured or weight 0) do not affect the score. */
  readonly active: boolean;
}

export interface ScoreBreakdown {
  /** Weighted average penalty P in [0, 1); lower is better. Ranking uses this. */
  readonly penalty: number;
  /** 100 · (1 − P). See docs/scoring-model.md §1 for interpretation. */
  readonly score: number;
  readonly metrics: Readonly<Record<MetricId, MetricResult>>;
}

export interface Schedule {
  /** Canonical key: sorted section IDs joined by "|" (docs/scheduling-semantics.md §7). */
  readonly key: string;
  readonly choices: readonly CourseChoice[];
  readonly score: ScoreBreakdown;
  /** Whether any chosen section has a TBA meeting (allowed only when allowTba is on). */
  readonly hasTba: boolean;
}

export interface SolverStats {
  readonly nodesExplored: number;
  readonly prunedByBound: number;
  readonly prunedByForwardCheck: number;
  readonly completeSchedulesEvaluated: number;
  /** Options per course after filtering, in problem course order. */
  readonly optionsPerCourse: readonly number[];
  readonly candidateSections: number;
  readonly elapsedMs: number;
}

/**
 * - `optimal`: the search finished; results are the exact top-K under the documented ranking.
 * - `best-found`: a budget or cancellation stopped the search; results are valid but not proven best.
 * - `stopped`: a budget or cancellation stopped the search before any valid schedule was found;
 *   feasibility is unknown.
 * - `infeasible`: the search finished and no valid schedule exists.
 * - `empty`: no courses were requested.
 */
export type SolveStatus = 'optimal' | 'best-found' | 'stopped' | 'infeasible' | 'empty';

export interface SolveResult {
  readonly status: SolveStatus;
  readonly schedules: readonly Schedule[];
  readonly stats: SolverStats;
  /** Present when status is infeasible (and useful otherwise). */
  readonly diagnostics: Diagnostics;
}

export type SectionRejectionReason =
  | 'cancelled'
  | 'excluded'
  | 'excludedInstructor'
  | 'availability'
  | 'waitlistTooLong'
  | 'language'
  | 'delivery'
  | 'tba'
  | 'blockedTime'
  | 'dayOff'
  | 'tooEarly'
  | 'tooLate';

export interface CourseDiagnostics {
  readonly courseCode: string;
  readonly totalSections: number;
  /** For every rejected section, the first reason it failed (in the documented check order). */
  readonly rejectedSections: Readonly<Partial<Record<SectionRejectionReason, number>>>;
  /** Sections or section combinations of this course eliminated because their own meetings overlap. */
  readonly internalConflictOptions: number;
  /** Options eliminated because they omit a locked section. */
  readonly lockMismatchOptions: number;
  /** Components (by group/kind) that lost every section, e.g. "A LAB". */
  readonly emptiedComponents: readonly string[];
  readonly remainingOptions: number;
}

export interface Diagnostics {
  readonly courses: readonly CourseDiagnostics[];
  /** Pairs of courses for which every remaining option pair conflicts. */
  readonly incompatiblePairs: readonly (readonly [string, string])[];
  /** Locks that can never be satisfied together with the other hard constraints. */
  readonly lockConflicts: readonly LockConflict[];
  /** Courses whose every remaining option includes a waitlisted section (relevant to H15). */
  readonly waitlistedOnlyCourses: readonly string[];
  /** Courses with too many section combinations to search safely. */
  readonly optionLimitExceeded: readonly string[];
}

export interface LockConflict {
  readonly sectionId: string;
  readonly courseCode: string;
  /**
   * - `sameComponent`: another locked section is an alternative in the same component.
   * - `differentGroups`: locked sections belong to different section groups of the course.
   * - a SectionRejectionReason: the locked section itself fails that hard constraint.
   */
  readonly reason: 'sameComponent' | 'differentGroups' | SectionRejectionReason;
}
