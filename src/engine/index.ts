/** Public API of the scheduling engine. App code imports from here, not from internals. */
export * from './types';
export { solve, DEFAULT_LIMITS, MAX_TOP_K, type SolveOptions } from './solver/solve';
export type { SearchProgress } from './solver/search';
export { isStatusAdmissible } from './constraints/admissibility';
export { meetingsConflict } from './constraints/conflicts';
export { adjustedRating, sectionRating, availabilityCost } from './scoring/sectionMetrics';
export { isMetricActive } from './scoring/score';
export {
  DEFAULT_WEIGHTS,
  MAX_WEIGHT,
  HALF_SATURATION,
  RATING_PRIOR_MEAN,
  RATING_PRIOR_STRENGTH,
} from './scoring/constants';
export { minutesToHhmm, hhmmToMinutes, toMinutes, MINUTES_PER_DAY } from './time';
