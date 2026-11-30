import { buildDiagnostics } from '../explanations/diagnose';
import { isRankingActive } from '../ranking/order';
import type { ScheduleProblem, Schedule, SolveLimits, SolveResult, SolveStatus } from '../types';
import { buildSearchSpace } from './prepare';
import { runSearch, type FoundSchedule, type SearchProgress } from './search';

export const DEFAULT_LIMITS: SolveLimits = {
  timeLimitMs: 8000,
  maxNodes: 50_000_000,
};

/** Hard caps so a malicious or mistaken request cannot make the result itself unbounded. */
export const MAX_TOP_K = 500;
export const MAX_LISTED = 10_000;

export interface SolveOptions {
  readonly limits?: Partial<SolveLimits>;
  readonly onProgress?: (progress: SearchProgress) => void;
  readonly shouldStop?: () => boolean;
}

function assertIntegerInRange(name: string, value: number, max: number): void {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new RangeError(`${name} must be an integer between 1 and ${max}`);
  }
}

function assertValidProblem(problem: ScheduleProblem): void {
  assertIntegerInRange('topK', problem.topK, MAX_TOP_K);
  assertIntegerInRange('maxListed', problem.maxListed, MAX_LISTED);
  const seen = new Set<string>();
  for (const course of problem.courses) {
    if (seen.has(course.code)) throw new Error(`Course ${course.code} is requested more than once`);
    seen.add(course.code);
  }
}

function canonicalKey(found: FoundSchedule): string {
  const ids: string[] = [];
  for (const o of found.options) for (const s of o.sections) ids.push(s.id);
  ids.sort();
  return ids.join('|');
}

function toSchedule(found: FoundSchedule, problem: ScheduleProblem): Schedule {
  return {
    number: found.number,
    key: canonicalKey(found),
    choices: found.options.map((o) => ({
      courseCode: problem.courses[o.courseIndex]!.code,
      groupId: o.groupId,
      sectionIds: o.sections.map((s) => s.id),
    })),
    hasTba: found.options.some((o) => o.hasTba),
  };
}

const now = (): number => globalThis.performance.now();

/**
 * Lists every valid schedule for a problem in canonical order and picks out the top-ranked ones
 * (docs/scheduling-semantics.md, docs/ranking-model.md).
 * Pure and synchronous: run it in a Web Worker for UI work.
 */
export function solve(problem: ScheduleProblem, options: SolveOptions = {}): SolveResult {
  assertValidProblem(problem);
  const startedAt = now();
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const rankingActive = isRankingActive(problem.preferences);

  const space = buildSearchSpace(problem);
  const outcome = runSearch(space, problem, {
    timeLimitMs: limits.timeLimitMs,
    maxNodes: limits.maxNodes,
    rank: rankingActive,
    now,
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
    ...(options.shouldStop ? { shouldStop: options.shouldStop } : {}),
  });

  let status: SolveStatus;
  if (problem.courses.length === 0) status = 'empty';
  else if (!outcome.complete) status = 'partial';
  else status = outcome.total > 0 ? 'complete' : 'infeasible';

  return {
    status,
    totalSchedules: outcome.total,
    schedules: outcome.listed.map((s) => toSchedule(s, problem)),
    ranked: outcome.ranked.map((s) => ({ ...toSchedule(s, problem), measures: s.measures })),
    rankingActive,
    diagnostics: buildDiagnostics(space, status === 'infeasible'),
    stats: {
      nodesExplored: outcome.nodesExplored,
      prunedByForwardCheck: outcome.prunedByForwardCheck,
      optionsPerCourse: space.courses.map((c) => c.options.length),
      candidateSections: space.candidateSections,
      elapsedMs: now() - startedAt,
    },
  };
}
