import type { ScheduleProblem, SearchProgress, SolveLimits, SolveResult } from '@/engine';

/** Messages between the UI thread and the solver worker. `id` ties responses to their request. */
export interface SolverRequest {
  readonly id: number;
  readonly problem: ScheduleProblem;
  readonly limits: Partial<SolveLimits>;
}

export type SolverResponse =
  | { readonly type: 'progress'; readonly id: number; readonly progress: SearchProgress }
  | { readonly type: 'result'; readonly id: number; readonly result: SolveResult }
  | { readonly type: 'error'; readonly id: number; readonly message: string };
