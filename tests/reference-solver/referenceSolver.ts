/**
 * Exhaustive reference solver: the oracle for differential tests against src/engine.
 * Enumerate every combination, check every hard rule on the complete combination, score, sort. Nothing clever.
 * Only engine types and scoring constants may be imported from src/engine (enforced by ESLint).
 */
import type { MetricId, ScheduleProblem } from '@/engine/types';
import { canonicalKey, chosenSections, enumerateCourseOptions, forEachCombination } from './enumerate';
import { scoreCombination } from './scoring';
import { isValidCombination } from './validity';

export interface ReferenceSchedule {
  key: string;
  penalty: number;
  /** Sorted ascending, i.e. the canonical key split on "|". */
  sectionIds: string[];
  metrics: Record<MetricId, { raw: number; penalty: number; active: boolean }>;
}

export interface ReferenceResult {
  /** All valid schedules, sorted by ranking (scoring-model.md §6). */
  validSchedules: ReferenceSchedule[];
  /** Size of the unfiltered cartesian product; 0 for an empty course list. */
  totalCombinations: number;
}

/** Keeps fixtures and random problems small enough that brute force stays fast. */
export const MAX_REFERENCE_COMBINATIONS = 200_000;

/** §6: P ascending, then canonical key by UTF-16 code units. Exact P comparison: ties are resolved by key only. */
export function compareRanking(
  a: { penalty: number; key: string },
  b: { penalty: number; key: string },
): number {
  if (a.penalty !== b.penalty) return a.penalty < b.penalty ? -1 : 1;
  if (a.key === b.key) return 0;
  return a.key < b.key ? -1 : 1;
}

export function referenceSolve(problem: ScheduleProblem): ReferenceResult {
  if (problem.courses.length === 0) return { validSchedules: [], totalCombinations: 0 };

  const optionLists = problem.courses.map(enumerateCourseOptions);
  const totalCombinations = optionLists.reduce((product, options) => product * options.length, 1);
  if (totalCombinations > MAX_REFERENCE_COMBINATIONS) {
    throw new Error(
      `referenceSolve: ${totalCombinations} combinations exceeds the limit of ${MAX_REFERENCE_COMBINATIONS}`,
    );
  }

  const validSchedules: ReferenceSchedule[] = [];
  forEachCombination(optionLists, (combination) => {
    if (!isValidCombination(problem, combination)) return;
    const sectionIds = chosenSections(combination).map((section) => section.id);
    const key = canonicalKey(sectionIds);
    const score = scoreCombination(problem, combination);
    validSchedules.push({
      key,
      penalty: score.penalty,
      sectionIds: [...sectionIds].sort(),
      metrics: score.metrics,
    });
  });
  validSchedules.sort(compareRanking);
  return { validSchedules, totalCombinations };
}

export { metricHasTarget } from './scoring';
