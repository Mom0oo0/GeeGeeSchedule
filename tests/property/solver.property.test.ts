/**
 * Property-based tests (fast-check) on problems larger than the exhaustive reference can enumerate.
 * Validity is judged by the reference's independent rule checks, never by production code.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { solve } from '@/engine';
import type { HardConstraints, RankedSchedule, Schedule, ScheduleProblem } from '@/engine/types';
import type { Combination, CourseOption } from '../reference-solver/enumerate';
import { canonicalKey } from '../reference-solver/enumerate';
import { compareRanking } from '../reference-solver/ranking';
import { findViolations } from '../reference-solver/validity';
import { randomProblem } from '../support/randomProblem';

const LIMITS = { timeLimitMs: 60_000, maxNodes: Number.MAX_SAFE_INTEGER };
const RUNS = 150;

/** Maps a production schedule back to course data, asserting its structure along the way (H1). */
function toCombination(problem: ScheduleProblem, schedule: Schedule): Combination {
  expect(schedule.choices.map((c) => c.courseCode)).toEqual(problem.courses.map((c) => c.code));
  return schedule.choices.map((choice, i): CourseOption => {
    const course = problem.courses[i]!;
    const group = course.sectionGroups.find((g) => g.id === choice.groupId);
    expect(group, `${course.code} has no group ${choice.groupId}`).toBeDefined();
    // Exactly one section per component, each drawn from that component: linked sections stay linked.
    expect(choice.sectionIds).toHaveLength(group!.components.length);
    const sections = group!.components.map((component, k) => {
      const section = component.sections.find((s) => s.id === choice.sectionIds[k]);
      expect(
        section,
        `${choice.sectionIds[k]} is not in ${course.code} ${group!.id} ${component.kind}`,
      ).toBeDefined();
      return section!;
    });
    return { course, groupId: group!.id, sections };
  });
}

const seed = fc.integer({ min: 1, max: 2 ** 31 - 1 });
// Larger than the differential suite: up to 7 courses and ~10^6 combinations, which the reference
// cannot enumerate quickly but every invariant below can still be checked.
const bigProblem = (s: number, topK: number, maxListed = 200): ScheduleProblem => ({
  ...randomProblem(s, { courses: 3 + (s % 5), maxCombinations: 1_000_000, maxSectionsPerComponent: 4 }),
  topK,
  maxListed,
});
/** The same problem with a goal forced on, so there is always something to rank. */
const rankedProblem = (s: number, topK: number): ScheduleProblem => {
  const problem = bigProblem(s, topK);
  const { goals } = problem.preferences;
  return {
    ...problem,
    preferences: { ...problem.preferences, goals: { ...goals, fewerDays: true } },
  };
};

describe('solver properties', () => {
  it('every listed and ranked schedule satisfies every hard constraint', () => {
    fc.assert(
      fc.property(seed, fc.constantFrom(1, 5, 20), (s, topK) => {
        const problem = bigProblem(s, topK);
        const result = solve(problem, { limits: LIMITS });
        for (const schedule of [...result.schedules, ...result.ranked]) {
          const combination = toCombination(problem, schedule);
          expect(findViolations(problem, combination), `seed ${s}`).toEqual([]);
          expect(schedule.key).toBe(canonicalKey(combination.flatMap((o) => o.sections.map((x) => x.id))));
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('the list is numbered 1..n without gaps or repeats and never exceeds the total', () => {
    fc.assert(
      fc.property(seed, fc.constantFrom(1, 30, 500), (s, maxListed) => {
        const result = solve(bigProblem(s, 5, maxListed), { limits: LIMITS });
        expect(result.schedules).toHaveLength(Math.min(maxListed, result.totalSchedules));
        expect(result.schedules.map((x) => x.number)).toEqual(result.schedules.map((_, i) => i + 1));
        expect(new Set(result.schedules.map((x) => x.key)).size).toBe(result.schedules.length);
        expect(result.status === 'infeasible').toBe(result.totalSchedules === 0);
      }),
      { numRuns: RUNS },
    );
  });

  it('ranked schedules are in ranking order, distinct, numbered within the total, and at most topK', () => {
    fc.assert(
      fc.property(seed, fc.constantFrom(1, 7, 30), (s, topK) => {
        const problem = rankedProblem(s, topK);
        const result = solve(problem, { limits: LIMITS });
        expect(result.ranked).toHaveLength(Math.min(topK, result.totalSchedules));
        expect(new Set(result.ranked.map((x) => x.key)).size).toBe(result.ranked.length);
        for (const x of result.ranked) {
          expect(x.number).toBeGreaterThanOrEqual(1);
          expect(x.number).toBeLessThanOrEqual(result.totalSchedules);
          const listed = result.schedules[x.number - 1];
          if (listed) expect(listed.key).toBe(x.key);
        }
        for (let i = 1; i < result.ranked.length; i++) {
          // Judged by the reference's comparison, not production's.
          expect(
            compareRanking(problem.preferences.goals, result.ranked[i - 1]!, result.ranked[i]!),
          ).toBeLessThan(0);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('a smaller topK returns a prefix of a larger one, and listing does not depend on topK', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const small = solve(rankedProblem(s, 3), { limits: LIMITS });
        const large = solve(rankedProblem(s, 15), { limits: LIMITS });
        const keys = (xs: readonly RankedSchedule[]) => xs.map((x) => x.key);
        expect(keys(large.ranked).slice(0, small.ranked.length)).toEqual(keys(small.ranked));
        expect(large.schedules.map((x) => x.key)).toEqual(small.schedules.map((x) => x.key));
        expect(large.totalSchedules).toBe(small.totalSchedules);
      }),
      { numRuns: RUNS },
    );
  });

  it('adding a hard constraint never adds schedules', () => {
    fc.assert(
      fc.property(seed, fc.integer({ min: 0, max: 4 }), (s, day) => {
        const problem = bigProblem(s, 1, 2000);
        const base = solve(problem, { limits: LIMITS });
        const tighter: HardConstraints = {
          ...problem.constraints,
          blockedTimes: [
            ...problem.constraints.blockedTimes,
            { day: day as 0, start: 11 * 60, end: 13 * 60 },
          ],
        };
        const constrained = solve({ ...problem, constraints: tighter }, { limits: LIMITS });
        expect(constrained.totalSchedules).toBeLessThanOrEqual(base.totalSchedules);
        // Whatever survives was already valid before. Checked on the listed part of both results.
        if (base.totalSchedules <= base.schedules.length) {
          const before = new Set(base.schedules.map((x) => x.key));
          for (const x of constrained.schedules) expect(before.has(x.key)).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('preferences and goals never change which schedules exist or how they are numbered', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const problem = bigProblem(s, 10);
        const plain = solve(
          {
            ...problem,
            preferences: {
              goals: { fewerDays: false, compactDays: false },
              preferredStart: null,
              preferredEnd: null,
              preferredDaysOff: [],
              preferredSectionIds: [],
            },
          },
          { limits: LIMITS },
        );
        const withPreferences = solve(rankedProblem(s, 10), { limits: LIMITS });
        expect(plain.ranked).toEqual([]);
        expect(withPreferences.totalSchedules).toBe(plain.totalSchedules);
        expect(withPreferences.schedules).toEqual(plain.schedules);
      }),
      { numRuns: RUNS },
    );
  });

  it('is deterministic for identical input', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const problem = rankedProblem(s, 10);
        const strip = (r: ReturnType<typeof solve>) => ({ ...r, stats: null });
        expect(strip(solve(problem, { limits: LIMITS }))).toEqual(strip(solve(problem, { limits: LIMITS })));
      }),
      { numRuns: 50 },
    );
  });

  it('reports exactly the courses whose options were all filtered out', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const result = solve(bigProblem(s, 5), { limits: LIMITS });
        result.diagnostics.courses.forEach((course, i) => {
          expect(course.remainingOptions).toBe(result.stats.optionsPerCourse[i]);
          if (course.remainingOptions === 0) expect(result.status).toBe('infeasible');
        });
      }),
      { numRuns: RUNS },
    );
  });
});
