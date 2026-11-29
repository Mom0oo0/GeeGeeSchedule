/**
 * Exact depth-first search over course options with MRV ordering, forward checking and sound
 * branch-and-bound.
 */
import { PENALTY_EPSILON } from '../scoring/constants';
import {
  computeTimeMetrics,
  MONOTONE_TIME_METRICS,
  weightedPenalty,
  type RawMetrics,
} from '../scoring/score';
import type { SlotMeeting } from '../scoring/week';
import type { ScheduleProblem } from '../types';
import { hasBit, orInto } from './bitset';
import type { PreparedOption, SearchSpace } from './prepare';
import { BoundedTopK } from './topK';

export interface FoundSchedule {
  readonly penalty: number;
  readonly key: string;
  readonly raw: RawMetrics;
  /** Chosen option per course, in problem course order. */
  readonly options: readonly PreparedOption[];
}

export interface SearchProgress {
  readonly nodesExplored: number;
  readonly schedulesKept: number;
  readonly bestPenalty: number | null;
  readonly elapsedMs: number;
}

export interface SearchOptions {
  readonly timeLimitMs: number;
  readonly maxNodes: number;
  readonly onProgress?: (progress: SearchProgress) => void;
  /** Polled periodically; return true to stop early (result is then marked best-found). */
  readonly shouldStop?: () => boolean;
  readonly now: () => number;
}

export interface SearchOutcome {
  readonly schedules: readonly FoundSchedule[];
  readonly complete: boolean;
  readonly nodesExplored: number;
  readonly prunedByBound: number;
  readonly prunedByForwardCheck: number;
  readonly completeSchedulesEvaluated: number;
}

/** How often (in nodes) the search checks its budgets and reports progress. */
const CHECK_INTERVAL = 2048;
const PROGRESS_INTERVAL_MS = 100;

export function compareFound(a: FoundSchedule, b: FoundSchedule): number {
  if (a.penalty !== b.penalty) return a.penalty < b.penalty ? -1 : 1;
  if (a.key === b.key) return 0;
  return a.key < b.key ? -1 : 1;
}

export function canonicalKey(options: readonly PreparedOption[]): string {
  const ids: string[] = [];
  for (const o of options) for (const s of o.sections) ids.push(s.id);
  ids.sort();
  return ids.join('|');
}

export function runSearch(space: SearchSpace, problem: ScheduleProblem, opts: SearchOptions): SearchOutcome {
  const { courses, words, conflicts } = space;
  const n = courses.length;
  const prefs = problem.preferences;
  const maxWaitlisted = problem.constraints.maxWaitlistedCourses;
  const heap = new BoundedTopK<FoundSchedule>(problem.topK, compareFound);
  const startedAt = opts.now();

  const assigned: (PreparedOption | null)[] = new Array<PreparedOption | null>(n).fill(null);
  // forbidden[d] (offset d * words) = union of conflict rows of the options chosen at depths < d.
  const forbidden = new Uint32Array((n + 1) * words);
  const slots: SlotMeeting[] = [];
  // Additive sums per depth (offset d * 4). A stack instead of add/subtract avoids float drift.
  const additiveStack = new Float64Array((n + 1) * 4);
  let waitlistedCount = 0;

  let nodesExplored = 0;
  let prunedByBound = 0;
  let prunedByForwardCheck = 0;
  let completeSchedulesEvaluated = 0;
  let stopped = false;
  let lastProgressAt = startedAt;
  // Read through a function: `stopped` changes inside nested recursion, which flow analysis can't see.
  const isStopped = (): boolean => stopped;

  const isViable = (option: PreparedOption, fOff: number): boolean =>
    !hasBit(forbidden, fOff, option.index) &&
    !(option.waitlisted && maxWaitlisted !== null && waitlistedCount >= maxWaitlisted);

  const rawFrom = (time: Record<string, number>, additive: readonly number[]): RawMetrics => ({
    gaps: time.gaps ?? 0,
    maxGap: time.maxGap ?? 0,
    campusDays: time.campusDays ?? 0,
    campusTime: time.campusTime ?? 0,
    earlyStart: time.earlyStart ?? 0,
    lateEnd: time.lateEnd ?? 0,
    daysOff: time.daysOff ?? 0,
    lunch: time.lunch ?? 0,
    balance: time.balance ?? 0,
    // Rating is a mean over all requested courses, so the denominator is fixed at n.
    rating: additive[0]! / n,
    instructors: additive[1]!,
    availability: additive[2]!,
    delivery: additive[3]!,
  });

  const checkBudget = (): void => {
    const now = opts.now();
    const elapsed = now - startedAt;
    if (elapsed > opts.timeLimitMs || nodesExplored > opts.maxNodes || opts.shouldStop?.()) {
      stopped = true;
      return;
    }
    if (opts.onProgress && now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
      lastProgressAt = now;
      opts.onProgress({
        nodesExplored,
        schedulesKept: heap.size,
        bestPenalty: heap.size > 0 ? heap.toSortedArray()[0]!.penalty : null,
        elapsedMs: elapsed,
      });
    }
  };

  const evaluateLeaf = (): void => {
    completeSchedulesEvaluated++;
    // Sum in course order so the same schedule always yields a bit-identical penalty,
    // whichever search path reached it (needed for deterministic tie-breaking).
    const sums = [0, 0, 0, 0];
    for (const option of assigned) for (let i = 0; i < 4; i++) sums[i]! += option!.additive[i]!;
    const raw = rawFrom(computeTimeMetrics(slots, prefs), sums);
    const penalty = weightedPenalty(raw, prefs);
    const worst = heap.peekWorst();
    if (heap.isFull && worst && penalty > worst.penalty) return;
    const chosen = assigned as PreparedOption[];
    heap.offer({ penalty, raw, key: canonicalKey(chosen), options: [...chosen] });
  };

  /**
   * Lower bound on the penalty of every completion of the current partial schedule.
   * Monotone time metrics use their partial value; additive metrics add each remaining course's
   * cheapest viable option; non-monotone metrics use 0 (they can decrease as classes are added).
   */
  const lowerBound = (depth: number, remainingMin: readonly number[]): number => {
    const time = computeTimeMetrics(slots, prefs);
    const bounded: Record<string, number> = {};
    for (const id of MONOTONE_TIME_METRICS) bounded[id] = time[id];
    const additive = remainingMin.map((min, i) => additiveStack[depth * 4 + i]! + min);
    return weightedPenalty(rawFrom(bounded, additive), prefs);
  };

  const recurse = (depth: number): void => {
    nodesExplored++;
    if (nodesExplored % CHECK_INTERVAL === 0) checkBudget();
    if (stopped) return;

    if (depth === n) {
      evaluateLeaf();
      return;
    }

    const fOff = depth * words;
    let branchCourse = -1;
    let branchCount = Infinity;
    const remainingMin = [0, 0, 0, 0];

    for (let c = 0; c < n; c++) {
      if (assigned[c]) continue;
      let count = 0;
      const mins = [Infinity, Infinity, Infinity, Infinity];
      for (const option of courses[c]!.options) {
        if (!isViable(option, fOff)) continue;
        count++;
        for (let i = 0; i < 4; i++) if (option.additive[i]! < mins[i]!) mins[i] = option.additive[i]!;
      }
      if (count === 0) {
        prunedByForwardCheck++;
        return;
      }
      for (let i = 0; i < 4; i++) remainingMin[i]! += mins[i]!;
      if (count < branchCount) {
        branchCount = count;
        branchCourse = c;
      }
    }

    if (heap.isFull) {
      const worst = heap.peekWorst()!;
      if (lowerBound(depth, remainingMin) > worst.penalty + PENALTY_EPSILON) {
        prunedByBound++;
        return;
      }
    }

    const nextOff = fOff + words;
    for (const option of courses[branchCourse]!.options) {
      if (!isViable(option, fOff)) continue;

      assigned[branchCourse] = option;
      orInto(forbidden, nextOff, forbidden, fOff, conflicts, option.index * words, words);
      const slotCount = slots.length;
      for (const s of option.slots) slots.push(s);
      for (let i = 0; i < 4; i++) {
        additiveStack[(depth + 1) * 4 + i] = additiveStack[depth * 4 + i]! + option.additive[i]!;
      }
      if (option.waitlisted) waitlistedCount++;

      recurse(depth + 1);

      if (option.waitlisted) waitlistedCount--;
      slots.length = slotCount;
      assigned[branchCourse] = null;
      if (isStopped()) return;
    }
  };

  if (n > 0) recurse(0);

  return {
    schedules: heap.toSortedArray(),
    complete: !stopped,
    nodesExplored,
    prunedByBound,
    prunedByForwardCheck,
    completeSchedulesEvaluated,
  };
}
