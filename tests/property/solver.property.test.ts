/**
 * Property-based tests (fast-check) on problems larger than the exhaustive reference can enumerate.
 * Validity is judged by the reference's independent rule checks, never by production code.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { solve } from '@/engine';
import type { HardConstraints, Schedule, ScheduleProblem } from '@/engine/types';
import type { Combination, CourseOption } from '../reference-solver/enumerate';
import { canonicalKey } from '../reference-solver/enumerate';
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
const bigProblem = (s: number, topK: number) => ({
  ...randomProblem(s, { courses: 3 + (s % 5), maxCombinations: 1_000_000, maxSectionsPerComponent: 4 }),
  topK,
});

describe('solver properties', () => {
  it('every returned schedule satisfies every hard constraint', () => {
    fc.assert(
      fc.property(seed, fc.constantFrom(1, 5, 20), (s, topK) => {
        const problem = bigProblem(s, topK);
        const result = solve(problem, { limits: LIMITS });
        for (const schedule of result.schedules) {
          const combination = toCombination(problem, schedule);
          expect(findViolations(problem, combination), `seed ${s}`).toEqual([]);
          expect(schedule.key).toBe(canonicalKey(combination.flatMap((o) => o.sections.map((x) => x.id))));
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('results are sorted, distinct and at most topK', () => {
    fc.assert(
      fc.property(seed, fc.constantFrom(1, 7, 30), (s, topK) => {
        const result = solve(bigProblem(s, topK), { limits: LIMITS });
        expect(result.schedules.length).toBeLessThanOrEqual(topK);
        expect(new Set(result.schedules.map((x) => x.key)).size).toBe(result.schedules.length);
        for (let i = 1; i < result.schedules.length; i++) {
          const a = result.schedules[i - 1]!;
          const b = result.schedules[i]!;
          expect(
            a.score.penalty < b.score.penalty || (a.score.penalty === b.score.penalty && a.key < b.key),
          ).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('a smaller topK returns a prefix of a larger one', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const small = solve(bigProblem(s, 3), { limits: LIMITS }).schedules.map((x) => x.key);
        const large = solve(bigProblem(s, 15), { limits: LIMITS }).schedules.map((x) => x.key);
        expect(large.slice(0, small.length)).toEqual(small);
      }),
      { numRuns: RUNS },
    );
  });

  it('adding a hard constraint never improves the best schedule', () => {
    fc.assert(
      fc.property(seed, fc.integer({ min: 0, max: 4 }), (s, day) => {
        const problem = bigProblem(s, 1);
        const base = solve(problem, { limits: LIMITS });
        const tighter: HardConstraints = {
          ...problem.constraints,
          blockedTimes: [
            ...problem.constraints.blockedTimes,
            { day: day as 0, start: 11 * 60, end: 13 * 60 },
          ],
        };
        const constrained = solve({ ...problem, constraints: tighter }, { limits: LIMITS });
        if (constrained.status === 'infeasible' || base.status === 'infeasible') {
          // Tightening can make a feasible problem infeasible, never the reverse.
          if (base.status === 'infeasible') expect(constrained.status).toBe('infeasible');
          return;
        }
        expect(constrained.schedules[0]!.score.penalty).toBeGreaterThanOrEqual(
          base.schedules[0]!.score.penalty - 1e-12,
        );
      }),
      { numRuns: RUNS },
    );
  });

  it('is deterministic for identical input', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const problem = bigProblem(s, 10);
        const a = solve(problem, { limits: LIMITS }).schedules.map((x) => [x.key, x.score.penalty]);
        const b = solve(problem, { limits: LIMITS }).schedules.map((x) => [x.key, x.score.penalty]);
        expect(b).toEqual(a);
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
