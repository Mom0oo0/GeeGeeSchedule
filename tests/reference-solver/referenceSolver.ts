/**
 * Exhaustive reference solver: the oracle for differential tests against src/engine.
 * Enumerate every combination, check every hard rule on the complete combination, number the valid ones in
 * canonical order, measure them, sort. Nothing clever, no pruning.
 * Only engine types may be imported from src/engine (enforced by ESLint).
 */
import type { RankMeasures, ScheduleProblem } from '@/engine/types';
import {
  canonicalKey,
  chosenSections,
  enumerateCourseOptions,
  forEachCombination,
  type EnumeratedOption,
} from './enumerate';
import { compareRanking, isRankingActive, measureCombination } from './ranking';
import { isValidCombination } from './validity';

export interface ReferenceSchedule {
  /** One-based canonical position among valid schedules (scheduling-semantics.md §6.1). */
  number: number;
  /** Canonical key (scheduling-semantics.md §7). */
  key: string;
  /** Sorted ascending, i.e. the canonical key split on "|". */
  sectionIds: string[];
  /** Whether any chosen section has a tba meeting (scheduling-semantics.md §3). */
  hasTba: boolean;
  /** Always computed, whether or not ranking is active (ranking-model.md §3). */
  measures: RankMeasures;
}

export interface ReferenceResult {
  /** ALL valid schedules in canonical order (number = index + 1). */
  valid: ReferenceSchedule[];
  /** ALL valid schedules in ranking order (ranking-model.md §4); empty when ranking is not active. */
  ranked: ReferenceSchedule[];
  rankingActive: boolean;
  /** Size of the unfiltered cartesian product; 0 for an empty course list. */
  totalCombinations: number;
}

/** Keeps fixtures and random problems small enough that brute force stays fast. */
export const MAX_REFERENCE_COMBINATIONS = 200_000;

/** Lexicographic comparison of two position vectors (scheduling-semantics.md §6.1). */
function comparePositions(a: readonly number[], b: readonly number[]): number {
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i++) {
    if (a[i]! !== b[i]!) return a[i]! - b[i]!;
  }
  return a.length - b.length;
}

/** `topK` and `maxListed` are ignored: both lists are complete and callers slice them. */
export function referenceSolve(problem: ScheduleProblem): ReferenceResult {
  const codes = problem.courses.map((course) => course.code);
  const duplicated = codes.find((code, index) => codes.indexOf(code) !== index);
  if (duplicated !== undefined) {
    throw new Error(`referenceSolve: course ${duplicated} is requested more than once`);
  }

  const rankingActive = isRankingActive(problem.preferences);
  if (problem.courses.length === 0) return { valid: [], ranked: [], rankingActive, totalCombinations: 0 };

  const optionLists = problem.courses.map(enumerateCourseOptions);
  const totalCombinations = optionLists.reduce((product, options) => product * options.length, 1);
  if (totalCombinations > MAX_REFERENCE_COMBINATIONS) {
    throw new Error(
      `referenceSolve: ${totalCombinations} combinations exceeds the limit of ${MAX_REFERENCE_COMBINATIONS}`,
    );
  }

  const validCombinations: { position: number[]; combination: readonly EnumeratedOption[] }[] = [];
  forEachCombination(optionLists, (combination) => {
    if (!isValidCombination(problem, combination)) return;
    validCombinations.push({ position: combination.flatMap((option) => option.position), combination });
  });
  validCombinations.sort((a, b) => comparePositions(a.position, b.position));

  const valid = validCombinations.map(({ combination }, index): ReferenceSchedule => {
    const sections = chosenSections(combination);
    const sectionIds = sections.map((section) => section.id).sort();
    return {
      number: index + 1,
      key: canonicalKey(sectionIds),
      sectionIds,
      hasTba: sections.some((section) => section.meetings.some((meeting) => meeting.type === 'tba')),
      measures: measureCombination(problem, combination),
    };
  });

  const ranked = rankingActive
    ? [...valid].sort((a, b) => compareRanking(problem.preferences.goals, a, b))
    : [];
  return { valid, ranked, rankingActive, totalCombinations };
}
