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

interface ResultsState {
  readonly solver: SolverState;
  /** Key of the schedule being viewed; survives re-solves when the same schedule is still ranked. */
  readonly selectedKey: string | null;
  setSolver: (state: SolverState) => void;
  selectSchedule: (key: string) => void;
}

export const useResultsStore = create<ResultsState>()((set) => ({
  solver: { status: 'idle' },
  selectedKey: null,
  setSolver: (solver) => set({ solver }),
  selectSchedule: (key) => set({ selectedKey: key }),
}));

/** The latest complete result, including while a new search is running. */
export function latestResult(state: SolverState): SolveResult | null {
  if (state.status === 'done') return state.result;
  if (state.status === 'running') return state.previous;
  return null;
}
