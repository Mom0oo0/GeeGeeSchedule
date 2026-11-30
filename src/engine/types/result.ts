/** One chosen option per requested course. */
export interface CourseChoice {
  readonly courseCode: string;
  readonly groupId: string;
  /** One section ID per component of the chosen group, in component order. */
  readonly sectionIds: readonly string[];
}

export interface Schedule {
  /** One-based position among all valid schedules in canonical order (docs/scheduling-semantics.md §6.1). */
  readonly number: number;
  /** Canonical key: sorted section IDs joined by "|" (docs/scheduling-semantics.md §7). */
  readonly key: string;
  /** In problem course order. */
  readonly choices: readonly CourseChoice[];
  /** Whether any chosen section has a TBA meeting, whose conflicts cannot be checked. */
  readonly hasTba: boolean;
}

/** Whole numbers over the two-week cycle (docs/ranking-model.md §2–§3). */
export interface RankMeasures {
  readonly days: number;
  readonly gapMinutes: number;
  /** earlyStartDays + lateEndDays + daysOffBroken + 2 · sectionMisses. */
  readonly missed: number;
  readonly earlyStartDays: number;
  readonly lateEndDays: number;
  readonly daysOffBroken: number;
  readonly sectionMisses: number;
}

export interface RankedSchedule extends Schedule {
  readonly measures: RankMeasures;
}

export interface SolverStats {
  readonly nodesExplored: number;
  readonly prunedByForwardCheck: number;
  /** Options per course after filtering, in problem course order. */
  readonly optionsPerCourse: readonly number[];
  readonly candidateSections: number;
  readonly elapsedMs: number;
}

/**
 * - `complete`: every valid schedule was visited; the total and the ranking are exact.
 * - `partial`: a budget or cancellation stopped the search; everything reported is valid but incomplete.
 * - `infeasible`: the search finished and no valid schedule exists.
 * - `empty`: no courses were requested.
 */
export type SolveStatus = 'complete' | 'partial' | 'infeasible' | 'empty';

export interface SolveResult {
  readonly status: SolveStatus;
  /** Valid schedules counted. Exact when complete; a lower bound when partial. */
  readonly totalSchedules: number;
  /** The first min(totalSchedules, maxListed) valid schedules in canonical order. */
  readonly schedules: readonly Schedule[];
  /** Best first; empty when ranking is not active (docs/ranking-model.md §4.1). */
  readonly ranked: readonly RankedSchedule[];
  readonly rankingActive: boolean;
  readonly stats: SolverStats;
  /** Explains an infeasible result (and is useful otherwise). */
  readonly diagnostics: Diagnostics;
}

/** In the order diagnostics report them (docs/scheduling-semantics.md §4). */
export type SectionRejectionReason =
  'cancelled' | 'excluded' | 'availability' | 'blockedTime' | 'dayOff' | 'tooEarly' | 'tooLate';

export interface CourseDiagnostics {
  readonly courseCode: string;
  readonly totalSections: number;
  /** For every rejected section, the first reason it failed. */
  readonly rejectedSections: Readonly<Partial<Record<SectionRejectionReason, number>>>;
  /** Sections or section combinations of this course eliminated because their own meetings overlap. */
  readonly internalConflictOptions: number;
  /** Components (by group/kind) that lost every section, e.g. "A LAB". */
  readonly emptiedComponents: readonly string[];
  readonly remainingOptions: number;
}

export interface Diagnostics {
  readonly courses: readonly CourseDiagnostics[];
  /** Pairs of courses for which every remaining option pair conflicts. */
  readonly incompatiblePairs: readonly (readonly [string, string])[];
  /** Courses with too many section combinations to search safely. */
  readonly optionLimitExceeded: readonly string[];
}
