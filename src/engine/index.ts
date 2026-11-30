/** Public API of the scheduling engine. App code imports from here, not from internals. */
export * from './types';
export { solve, DEFAULT_LIMITS, MAX_TOP_K, MAX_LISTED, type SolveOptions } from './solver/solve';
export type { SearchProgress } from './solver/search';
export { isStatusAdmissible } from './constraints/admissibility';
export { meetingsConflict } from './constraints/conflicts';
export { isRankingActive } from './ranking/order';
export { minutesToHhmm, hhmmToMinutes, toMinutes, MINUTES_PER_DAY } from './time';
