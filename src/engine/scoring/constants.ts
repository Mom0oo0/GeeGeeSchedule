/**
 * Numeric constants of the scoring model (docs/scoring-model.md).
 * Shared by the production scorer and the independent reference scorer: the reference re-implements
 * the formulas, but the numbers themselves are part of the specification, not of either implementation.
 */
import type { MetricId, MetricWeights } from '../types/problem';

/** Half-saturation constants k for sat(x, k) = x / (x + k). */
export const HALF_SATURATION = {
  gaps: 180,
  maxGap: 90,
  campusDays: 3,
  campusTime: 900,
  earlyStart: 120,
  lateEnd: 120,
  daysOff: 1,
  lunch: 1,
  balance: 60,
  instructors: 1,
  availability: 1,
  delivery: 2,
} as const satisfies Record<Exclude<MetricId, 'rating'>, number>;

/** Bayesian rating prior: strength C (in reviews) and mean m on the 1–5 scale. */
export const RATING_PRIOR_STRENGTH = 8;
export const RATING_PRIOR_MEAN = 3.5;
export const RATING_MAX = 5;
export const RATING_MIN = 1;

/** Availability cost per section status (docs/scoring-model.md §4.3). */
export const AVAILABILITY_COST = {
  open: 0,
  unknown: 0.25,
  waitlistBase: 0.5,
  waitlistSpan: 0.5,
  waitlistUnknownSize: 0.75,
  closed: 1,
} as const;

export const DELIVERY_PARTIAL_MISMATCH = 0.5;

/** Floating-point tolerance used when comparing penalties and when pruning. */
export const PENALTY_EPSILON = 1e-9;

export const MAX_WEIGHT = 10;

export const DEFAULT_WEIGHTS: MetricWeights = {
  gaps: 6,
  maxGap: 2,
  campusDays: 5,
  campusTime: 2,
  earlyStart: 4,
  lateEnd: 3,
  daysOff: 6,
  lunch: 3,
  balance: 0,
  rating: 4,
  instructors: 6,
  availability: 5,
  delivery: 4,
};
