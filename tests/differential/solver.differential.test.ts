/**
 * Differential test: production solver (src/engine) against the exhaustive reference solver on seeded random
 * problems. The reference is the oracle; a mismatch means production is wrong (or the docs are ambiguous).
 *
 *   DIFF_SEED=123 npx vitest run tests/differential     rerun one seed
 *   DIFF_SEEDS=20000 npx vitest run tests/differential  scale up (default 1500)
 */
import { describe, expect, it } from 'vitest';
import { solve as productionSolve } from '@/engine';
import { PENALTY_EPSILON } from '@/engine/scoring/constants';
import { METRIC_IDS, type ScheduleProblem, type SolveLimits, type SolveResult } from '@/engine/types';
import { metricHasTarget, referenceSolve, type ReferenceResult } from '../reference-solver/referenceSolver';
import { randomProblem, type RandomProblemSize } from '../support/randomProblem';

type Solve = (problem: ScheduleProblem, options?: { limits?: Partial<SolveLimits> }) => SolveResult;
// Pins the documented signature: if production drifts from it, this line stops compiling.
const solve: Solve = productionSolve;

/** Generous enough that small problems always finish, so status must be exact. */
const LIMITS: Partial<SolveLimits> = { timeLimitMs: 60_000, maxNodes: Number.MAX_SAFE_INTEGER };
const TOP_KS = [1, 3, 10, 50] as const;
/** Positions closer than this in P may legitimately swap between implementations (summation order). */
const NEAR_TIE = 1e-7;
const RAW_TOLERANCE = 1e-9;
const CHUNK = 50;

function seedsToRun(): number[] {
  const single = process.env.DIFF_SEED;
  if (single !== undefined && single !== '') return [Number(single)];
  const count = Number(process.env.DIFF_SEEDS ?? 1500);
  return Array.from({ length: count }, (_, i) => i + 1);
}

/** Sizes and top-K are a pure function of the seed so that DIFF_SEED reproduces a failure exactly. */
function caseForSeed(seed: number): { size: Partial<RandomProblemSize>; topK: number } {
  const size: { -readonly [K in keyof RandomProblemSize]?: RandomProblemSize[K] } = {};
  if (seed % 97 === 0) size.courses = 0;
  if (seed % 7 === 3) size.maxGroups = 1;
  if (seed % 11 === 5) size.maxMeetingsPerSection = 1;
  if (seed % 13 === 6) size.maxSectionsPerComponent = 6;
  return { size, topK: TOP_KS[seed % TOP_KS.length]! };
}

function close(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
}

function expectedStatus(problem: ScheduleProblem, reference: ReferenceResult): SolveResult['status'] {
  if (problem.courses.length === 0) return 'empty';
  return reference.validSchedules.length === 0 ? 'infeasible' : 'optimal';
}

/** Returns human-readable mismatches; empty means production agrees with the reference. */
function compare(problem: ScheduleProblem, reference: ReferenceResult, result: SolveResult): string[] {
  const issues: string[] = [];
  const valid = reference.validSchedules;
  const byKey = new Map(valid.map((s) => [s.key, s]));
  const k = problem.topK;
  const expectedTop = valid.slice(0, k);
  const produced = result.schedules;

  // (a) feasibility and status
  const status = expectedStatus(problem, reference);
  if (result.status !== status) issues.push(`status: production ${result.status}, expected ${status}`);

  // (b) count
  if (produced.length !== expectedTop.length) {
    issues.push(
      `count: production returned ${produced.length}, expected min(topK=${k}, valid=${valid.length})`,
    );
  }

  produced.forEach((schedule, i) => {
    // Key must be the canonical form of the schedule's own choices.
    const ownKey = [...schedule.choices.flatMap((c) => c.sectionIds)].sort().join('|');
    if (ownKey !== schedule.key)
      issues.push(`#${i} key ${schedule.key} does not match its choices (${ownKey})`);

    // (c) validity
    const ref = byKey.get(schedule.key);
    if (ref === undefined) {
      issues.push(`#${i} ${schedule.key} is not a valid schedule according to the reference`);
      return;
    }
    // (d) penalty of the same schedule
    if (Math.abs(schedule.score.penalty - ref.penalty) > PENALTY_EPSILON) {
      issues.push(`#${i} ${schedule.key} penalty ${schedule.score.penalty}, reference ${ref.penalty}`);
    }
    // (g) per-metric raw values (only where the metric has a target, i.e. a defined raw value) and activity
    for (const id of METRIC_IDS) {
      const prod = schedule.score.metrics[id];
      const expected = ref.metrics[id];
      if (prod.active !== expected.active)
        issues.push(`#${i} ${id}.active ${prod.active}, reference ${expected.active}`);
      if (metricHasTarget(id, problem.preferences) && !close(prod.raw, expected.raw, RAW_TOLERANCE)) {
        issues.push(`#${i} ${schedule.key} ${id}.raw ${prod.raw}, reference ${expected.raw}`);
      }
    }
  });

  // (e) the top-K penalties as a multiset (sorted, then pairwise)
  const producedPenalties = produced.map((s) => s.score.penalty).sort((a, b) => a - b);
  expectedTop.forEach((ref, i) => {
    const p = producedPenalties[i];
    if (p !== undefined && Math.abs(p - ref.penalty) > PENALTY_EPSILON) {
      issues.push(`top-K penalty #${i}: production ${p}, reference ${ref.penalty}`);
    }
  });

  // (f) exact order wherever the reference has no near-tie around a position (including the K/K+1 boundary)
  expectedTop.forEach((ref, i) => {
    const prev = valid[i - 1];
    const next = valid[i + 1];
    const isolated =
      (prev === undefined || ref.penalty - prev.penalty > NEAR_TIE) &&
      (next === undefined || next.penalty - ref.penalty > NEAR_TIE);
    const got = produced[i];
    if (isolated && got !== undefined && got.key !== ref.key) {
      issues.push(`order #${i}: production ${got.key}, reference ${ref.key}`);
    }
  });

  return issues;
}

function describeFailure(
  seed: number,
  problem: ScheduleProblem,
  reference: ReferenceResult,
  result: SolveResult | null,
  issues: readonly string[],
): string {
  const k = problem.topK;
  const minimal = {
    seed,
    topK: k,
    courses: problem.courses.length,
    validCount: reference.validSchedules.length,
    status: result?.status ?? 'threw',
    productionKeys: result?.schedules.map((s) => s.key) ?? [],
    productionPenalties: result?.schedules.map((s) => s.score.penalty) ?? [],
    referenceKeys: reference.validSchedules.slice(0, k + 1).map((s) => s.key),
    referencePenalties: reference.validSchedules.slice(0, k + 1).map((s) => s.penalty),
  };
  return [
    `seed ${seed}: ${issues.slice(0, 8).join('; ')}${issues.length > 8 ? ` (+${issues.length - 8} more)` : ''}`,
    JSON.stringify(minimal),
    `rerun: DIFF_SEED=${seed} npx vitest run tests/differential`,
  ].join('\n');
}

function runSeed(seed: number): string | null {
  const { size, topK } = caseForSeed(seed);
  const problem: ScheduleProblem = { ...randomProblem(seed, size), topK };
  const reference = referenceSolve(problem);
  let result: SolveResult;
  try {
    result = solve(problem, { limits: LIMITS });
  } catch (error) {
    return describeFailure(seed, problem, reference, null, [`production threw: ${String(error)}`]);
  }
  const issues = compare(problem, reference, result);
  return issues.length === 0 ? null : describeFailure(seed, problem, reference, result, issues);
}

describe('production solver agrees with the exhaustive reference', () => {
  const seeds = seedsToRun();
  for (let start = 0; start < seeds.length; start += CHUNK) {
    const chunk = seeds.slice(start, start + CHUNK);
    it(`seeds ${chunk[0]}–${chunk[chunk.length - 1]}`, () => {
      const failures = chunk.map(runSeed).filter((f): f is string => f !== null);
      // Report a few in full; the rest are usually the same bug.
      if (failures.length > 0) {
        expect.fail(
          `${failures.length} of ${chunk.length} seeds disagree:\n\n${failures.slice(0, 3).join('\n\n')}`,
        );
      }
    }, 120_000);
  }
});
