/**
 * Exhaustive depth-first enumeration of every valid schedule, in canonical order
 * (docs/scheduling-semantics.md §6.1). Courses are assigned in problem order and options are tried
 * in canonical order, so the n-th valid schedule reached is schedule number n.
 *
 * The only shortcut is forward checking: a branch is abandoned when some later course has no option
 * left that fits the choices made so far. Such a branch contains no valid schedule, so abandoning it
 * changes neither the numbering nor the count. Nothing is ever pruned on ranking grounds.
 */
import { measureSchedule } from '../ranking/measures';
import { compareRanked } from '../ranking/order';
import type { SlotMeeting } from '../ranking/week';
import type { RankMeasures, ScheduleProblem } from '../types';
import { hasBit, orInto } from './bitset';
import type { PreparedOption, SearchSpace } from './prepare';
import { BoundedTopK } from './topK';

export interface FoundSchedule {
  readonly number: number;
  /** Chosen option per course, in problem course order. */
  readonly options: readonly PreparedOption[];
}

export interface RankedFound extends FoundSchedule {
  readonly measures: RankMeasures;
}

export interface SearchProgress {
  readonly nodesExplored: number;
  readonly schedulesFound: number;
  readonly elapsedMs: number;
}

export interface SearchOptions {
  readonly timeLimitMs: number;
  readonly maxNodes: number;
  /** Whether to measure and rank schedules at all (docs/ranking-model.md §4.1). */
  readonly rank: boolean;
  readonly onProgress?: (progress: SearchProgress) => void;
  /** Polled periodically; return true to stop early (the result is then marked partial). */
  readonly shouldStop?: () => boolean;
  readonly now: () => number;
}

export interface SearchOutcome {
  /** Valid schedules visited. */
  readonly total: number;
  /** The first `maxListed` valid schedules, in canonical order. */
  readonly listed: readonly FoundSchedule[];
  /** Best first; empty when ranking is off. */
  readonly ranked: readonly RankedFound[];
  readonly complete: boolean;
  readonly nodesExplored: number;
  readonly prunedByForwardCheck: number;
}

/** How often (in nodes) the search checks its budgets and reports progress. */
const CHECK_INTERVAL = 2048;
const PROGRESS_INTERVAL_MS = 100;

export function runSearch(space: SearchSpace, problem: ScheduleProblem, opts: SearchOptions): SearchOutcome {
  const { courses, words, conflicts } = space;
  const n = courses.length;
  const prefs = problem.preferences;
  const { goals } = prefs;
  const heap = new BoundedTopK<RankedFound>(problem.topK, (a, b) => compareRanked(a, b, goals));
  const listed: FoundSchedule[] = [];
  const startedAt = opts.now();

  const assigned: PreparedOption[] = [];
  // forbidden[d] (offset d * words) = union of conflict rows of the options chosen at depths < d.
  const forbidden = new Uint32Array((n + 1) * words);
  const slots: SlotMeeting[] = [];

  let total = 0;
  let nodesExplored = 0;
  let prunedByForwardCheck = 0;
  let stopped = false;
  let lastProgressAt = startedAt;
  // Read through a function: `stopped` changes inside nested recursion, which flow analysis can't see.
  const isStopped = (): boolean => stopped;

  const checkBudget = (): void => {
    const now = opts.now();
    const elapsed = now - startedAt;
    if (elapsed > opts.timeLimitMs || nodesExplored > opts.maxNodes || opts.shouldStop?.()) {
      stopped = true;
      return;
    }
    if (opts.onProgress && now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
      lastProgressAt = now;
      opts.onProgress({ nodesExplored, schedulesFound: total, elapsedMs: elapsed });
    }
  };

  const visitSchedule = (): void => {
    total++;
    if (listed.length < problem.maxListed) listed.push({ number: total, options: [...assigned] });
    if (!opts.rank) return;
    let sectionMisses = 0;
    for (const option of assigned) sectionMisses += option.sectionMisses;
    const candidate = { number: total, measures: measureSchedule(slots, prefs, sectionMisses) };
    const worst = heap.peekWorst();
    if (heap.isFull && worst && compareRanked(candidate, worst, goals) >= 0) return;
    heap.offer({ ...candidate, options: [...assigned] });
  };

  const recurse = (depth: number): void => {
    nodesExplored++;
    if (nodesExplored % CHECK_INTERVAL === 0) checkBudget();
    if (stopped) return;

    if (depth === n) {
      visitSchedule();
      return;
    }

    // Forward check: every course still to assign must keep at least one compatible option.
    const fOff = depth * words;
    for (let c = depth + 1; c < n; c++) {
      let viable = false;
      for (const option of courses[c]!.options) {
        if (!hasBit(forbidden, fOff, option.index)) {
          viable = true;
          break;
        }
      }
      if (!viable) {
        prunedByForwardCheck++;
        return;
      }
    }

    const nextOff = fOff + words;
    for (const option of courses[depth]!.options) {
      if (hasBit(forbidden, fOff, option.index)) continue;

      assigned.push(option);
      orInto(forbidden, nextOff, forbidden, fOff, conflicts, option.index * words, words);
      const slotCount = slots.length;
      for (const s of option.slots) slots.push(s);

      recurse(depth + 1);

      slots.length = slotCount;
      assigned.pop();
      if (isStopped()) return;
    }
  };

  if (n > 0) recurse(0);

  return {
    total,
    listed,
    ranked: heap.toSortedArray(),
    complete: !stopped,
    nodesExplored,
    prunedByForwardCheck,
  };
}
