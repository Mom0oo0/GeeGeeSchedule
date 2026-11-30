import { create } from 'zustand';
import type { SearchProgress, SolveResult } from '@/engine';

/** Solver output for the current inputs. Never persisted: it is always recomputable. */
export type SolverState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'running';
      readonly progress: SearchProgress | null;
      readonly previous: SolveResult | null;
    }
  | { readonly status: 'done'; readonly result: SolveResult }
  | { readonly status: 'error'; readonly message: string };

/** The two lists a schedule can be opened from: the ranked top picks, or every schedule in order. */
export type ScheduleList = 'ranked' | 'all';

export interface ScheduleSelection {
  readonly key: string;
  /** The list the student was browsing, so previous/next keep moving through that list. */
  readonly list: ScheduleList;
}

interface ResultsState {
  readonly solver: SolverState;
  /** The schedule being viewed; survives re-solves when the same schedule is still available. */
  readonly selected: ScheduleSelection | null;
  setSolver: (state: SolverState) => void;
  selectSchedule: (key: string, list: ScheduleList) => void;
}

export const useResultsStore = create<ResultsState>()((set) => ({
  solver: { status: 'idle' },
  selected: null,
  setSolver: (solver) => set({ solver }),
  selectSchedule: (key, list) => set({ selected: { key, list } }),
}));

/** The latest complete result, including while a new search is running. */
export function latestResult(state: SolverState): SolveResult | null {
  if (state.status === 'done') return state.result;
  if (state.status === 'running') return state.previous;
  return null;
}
