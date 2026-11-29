import { buildDiagnostics } from '../explanations/diagnose';
import { scoreBreakdown } from '../scoring/score';
import type { ScheduleProblem, Schedule, SolveLimits, SolveResult, SolveStatus } from '../types';
import { buildSearchSpace } from './prepare';
import { runSearch, type FoundSchedule, type SearchProgress } from './search';

export const DEFAULT_LIMITS: SolveLimits = {
  timeLimitMs: 8000,
  maxNodes: 50_000_000,
};

/** Hard cap so a malicious or mistaken request cannot make the heap itself unbounded. */
export const MAX_TOP_K = 500;

export interface SolveOptions {
  readonly limits?: Partial<SolveLimits>;
  readonly onProgress?: (progress: SearchProgress) => void;
  readonly shouldStop?: () => boolean;
}

function assertValidProblem(problem: ScheduleProblem): void {
  if (!Number.isInteger(problem.topK) || problem.topK < 1 || problem.topK > MAX_TOP_K) {
    throw new RangeError(`topK must be an integer between 1 and ${MAX_TOP_K}`);
  }
  const seen = new Set<string>();
  for (const course of problem.courses) {
    if (seen.has(course.code)) throw new Error(`Course ${course.code} is requested more than once`);
    seen.add(course.code);
  }
}

function toSchedule(found: FoundSchedule, problem: ScheduleProblem): Schedule {
  return {
    key: found.key,
    choices: found.options.map((o) => ({
      courseCode: problem.courses[o.courseIndex]!.code,
      groupId: o.groupId,
      sectionIds: o.sections.map((s) => s.id),
    })),
    score: scoreBreakdown(found.raw, problem.preferences),
    hasTba: found.options.some((o) => o.hasTba),
  };
}

const now = (): number => globalThis.performance.now();

/**
 * Finds the top-K valid schedules for a problem (docs/scheduling-semantics.md, docs/scoring-model.md).
 * Pure and synchronous: run it in a Web Worker for UI work.
 */
export function solve(problem: ScheduleProblem, options: SolveOptions = {}): SolveResult {
  assertValidProblem(problem);
  const startedAt = now();
  const limits = { ...DEFAULT_LIMITS, ...options.limits };

  const space = buildSearchSpace(problem);
  const outcome = runSearch(space, problem, {
    timeLimitMs: limits.timeLimitMs,
    maxNodes: limits.maxNodes,
    now,
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
    ...(options.shouldStop ? { shouldStop: options.shouldStop } : {}),
  });

  let status: SolveStatus;
  if (problem.courses.length === 0) status = 'empty';
  else if (outcome.schedules.length > 0) status = outcome.complete ? 'optimal' : 'best-found';
  else status = outcome.complete ? 'infeasible' : 'stopped';

  return {
    status,
    schedules: outcome.schedules.map((s) => toSchedule(s, problem)),
    diagnostics: buildDiagnostics(space, status === 'infeasible'),
    stats: {
      nodesExplored: outcome.nodesExplored,
      prunedByBound: outcome.prunedByBound,
      prunedByForwardCheck: outcome.prunedByForwardCheck,
      completeSchedulesEvaluated: outcome.completeSchedulesEvaluated,
      optionsPerCourse: space.courses.map((c) => c.options.length),
      candidateSections: space.candidateSections,
      elapsedMs: now() - startedAt,
    },
  };
}
