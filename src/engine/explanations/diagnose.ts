/**
 * Explains infeasibility using information the solver already has: what filtering removed per
 * course, and which course pairs have no compatible option pair. These are causes that can be
 * stated with certainty; it does not claim a minimal conflict set.
 */
import { hasBit } from '../solver/bitset';
import type { SearchSpace } from '../solver/prepare';
import type { Diagnostics } from '../types';

/** Pairs (a, b) such that every remaining option of a conflicts with every remaining option of b. */
export function findIncompatiblePairs(space: SearchSpace): [string, string][] {
  const pairs: [string, string][] = [];
  const { courses, words, conflicts } = space;
  for (let a = 0; a < courses.length; a++) {
    for (let b = a + 1; b < courses.length; b++) {
      const optsA = courses[a]!.options;
      const optsB = courses[b]!.options;
      if (optsA.length === 0 || optsB.length === 0) continue;
      const compatibleExists = optsA.some((oa) =>
        optsB.some((ob) => !hasBit(conflicts, oa.index * words, ob.index)),
      );
      if (!compatibleExists) pairs.push([courses[a]!.course.code, courses[b]!.course.code]);
    }
  }
  return pairs;
}

export function buildDiagnostics(space: SearchSpace, infeasible: boolean): Diagnostics {
  return {
    courses: space.diagnostics,
    incompatiblePairs: infeasible ? findIncompatiblePairs(space) : [],
    lockConflicts: space.lockConflicts,
    waitlistedOnlyCourses: space.courses
      .filter((c) => c.options.length > 0 && c.options.every((o) => o.waitlisted))
      .map((c) => c.course.code),
    optionLimitExceeded: space.optionLimitExceeded,
  };
}
