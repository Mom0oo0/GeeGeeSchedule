/**
 * Differential test: production solver (src/engine) against the exhaustive reference solver on seeded random
 * problems. The reference is the oracle; a mismatch means production is wrong (or the docs are ambiguous).
 *
 * Every quantity is an integer, so the comparison is exact: same total, same numbered list, same ranked list
 * in the same order with the same measures.
 *
 *   DIFF_SEED=123 npx vitest run tests/differential     rerun one seed
 *   DIFF_SEEDS=20000 npx vitest run tests/differential  scale up (default 1500)
 */
import { describe, expect, it } from 'vitest';
import { solve as productionSolve } from '@/engine';
import type { RankMeasures, ScheduleProblem, SolveLimits, SolveResult } from '@/engine/types';
import { referenceSolve, type ReferenceResult } from '../reference-solver/referenceSolver';
import { randomProblem, type RandomProblemSize } from '../support/randomProblem';

type Solve = (problem: ScheduleProblem, options?: { limits?: Partial<SolveLimits> }) => SolveResult;
// Pins the documented signature: if production drifts from it, this line stops compiling.
const solve: Solve = productionSolve;

/** Generous enough that small problems always finish, so status must be exact. */
const LIMITS: Partial<SolveLimits> = { timeLimitMs: 60_000, maxNodes: Number.MAX_SAFE_INTEGER };
const CHUNK = 50;
const MEASURES = [
  'days',
  'gapMinutes',
  'missed',
  'earlyStartDays',
  'lateEndDays',
  'daysOffBroken',
  'sectionMisses',
] as const satisfies readonly (keyof RankMeasures)[];

function seedsToRun(): number[] {
  const single = process.env.DIFF_SEED;
  if (single !== undefined && single !== '') return [Number(single)];
  const count = Number(process.env.DIFF_SEEDS ?? 1500);
  return Array.from({ length: count }, (_, i) => i + 1);
}

/** Sizes are a pure function of the seed so that DIFF_SEED reproduces a failure exactly. */
function sizeForSeed(seed: number): Partial<RandomProblemSize> {
  const size: { -readonly [K in keyof RandomProblemSize]?: RandomProblemSize[K] } = {};
  if (seed % 97 === 0) size.courses = 0;
  if (seed % 7 === 3) size.maxGroups = 1;
  if (seed % 11 === 5) size.maxMeetingsPerSection = 1;
  if (seed % 13 === 6) size.maxSectionsPerComponent = 6;
  return size;
}

function expectedStatus(problem: ScheduleProblem, reference: ReferenceResult): SolveResult['status'] {
  if (problem.courses.length === 0) return 'empty';
  return reference.valid.length === 0 ? 'infeasible' : 'complete';
}

/** Returns human-readable mismatches; empty means production agrees with the reference. */
function compare(problem: ScheduleProblem, reference: ReferenceResult, result: SolveResult): string[] {
  const issues: string[] = [];

  const status = expectedStatus(problem, reference);
  if (result.status !== status) issues.push(`status: production ${result.status}, expected ${status}`);
  if (result.totalSchedules !== reference.valid.length) {
    issues.push(`total: production ${result.totalSchedules}, reference ${reference.valid.length}`);
  }
  if (result.rankingActive !== reference.rankingActive) {
    issues.push(`rankingActive: production ${result.rankingActive}, reference ${reference.rankingActive}`);
  }

  for (const schedule of [...result.schedules, ...result.ranked]) {
    // The key must be the canonical form of the schedule's own choices.
    const ownKey = [...schedule.choices.flatMap((c) => c.sectionIds)].sort().join('|');
    if (ownKey !== schedule.key) issues.push(`key ${schedule.key} does not match its choices (${ownKey})`);
  }

  // The numbered list: the first maxListed valid schedules in canonical order.
  const expectedListed = reference.valid.slice(0, problem.maxListed);
  if (result.schedules.length !== expectedListed.length) {
    issues.push(`listed: production ${result.schedules.length}, expected ${expectedListed.length}`);
  }
  expectedListed.forEach((ref, i) => {
    const got = result.schedules[i];
    if (got === undefined) return;
    if (got.key !== ref.key || got.number !== ref.number) {
      issues.push(`listed #${i}: production ${got.number} ${got.key}, reference ${ref.number} ${ref.key}`);
    }
    if (got.hasTba !== ref.hasTba) issues.push(`listed #${i} hasTba ${got.hasTba}, reference ${ref.hasTba}`);
  });

  // The ranked list: the first topK in ranking order, with identical numbers and measures.
  const expectedRanked = reference.ranked.slice(0, problem.topK);
  if (result.ranked.length !== expectedRanked.length) {
    issues.push(`ranked: production ${result.ranked.length}, expected ${expectedRanked.length}`);
  }
  expectedRanked.forEach((ref, i) => {
    const got = result.ranked[i];
    if (got === undefined) return;
    if (got.key !== ref.key || got.number !== ref.number) {
      issues.push(`ranked #${i}: production ${got.number} ${got.key}, reference ${ref.number} ${ref.key}`);
      return;
    }
    if (got.hasTba !== ref.hasTba) issues.push(`ranked #${i} hasTba ${got.hasTba}, reference ${ref.hasTba}`);
    for (const m of MEASURES) {
      if (got.measures[m] !== ref.measures[m]) {
        issues.push(
          `ranked #${i} ${ref.key} ${m}: production ${got.measures[m]}, reference ${ref.measures[m]}`,
        );
      }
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
  const minimal = {
    seed,
    topK: problem.topK,
    maxListed: problem.maxListed,
    courses: problem.courses.length,
    validCount: reference.valid.length,
    status: result?.status ?? 'threw',
    preferences: problem.preferences,
    productionRanked: result?.ranked.slice(0, 5).map((s) => [s.number, s.key]) ?? [],
    referenceRanked: reference.ranked.slice(0, 5).map((s) => [s.number, s.key]),
  };
  return [
    `seed ${seed}: ${issues.slice(0, 8).join('; ')}${issues.length > 8 ? ` (+${issues.length - 8} more)` : ''}`,
    JSON.stringify(minimal),
    `rerun: DIFF_SEED=${seed} npx vitest run tests/differential`,
  ].join('\n');
}

function runSeed(seed: number): string | null {
  const problem = randomProblem(seed, sizeForSeed(seed));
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
