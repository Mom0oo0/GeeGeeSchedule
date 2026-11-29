/**
 * Combines raw metric values into a ranked penalty (docs/scoring-model.md §1, §5, §6).
 */
import { METRIC_IDS } from '../types';
import type { MetricId, MetricResult, ScoreBreakdown, SoftPreferences } from '../types';
import { HALF_SATURATION } from './constants';
import { saturate } from './normalize';
import {
  campusDayCount,
  campusMinutes,
  dailyLoadStdDev,
  earlyStartMinutes,
  lateEndMinutes,
  lunchViolations,
  maxGapMinutes,
  preferredDaysOffViolations,
  totalGapMinutes,
} from './timeMetrics';
import { expandWeeks, type SlotMeeting, type Week } from './week';

export type RawMetrics = Record<MetricId, number>;

/** Metrics whose raw value can only grow as meetings are added (safe for branch-and-bound). */
export const MONOTONE_TIME_METRICS = [
  'campusDays',
  'campusTime',
  'earlyStart',
  'lateEnd',
  'daysOff',
  'lunch',
] as const satisfies readonly MetricId[];

/** Metrics that adding a class can decrease (e.g. filling a gap); their only valid lower bound is 0. */
export const NON_MONOTONE_METRICS = ['gaps', 'maxGap', 'balance'] as const satisfies readonly MetricId[];

/** Metrics that are sums (or a fixed-denominator mean) over courses; bounded by per-course minima. */
export const ADDITIVE_METRICS = [
  'rating',
  'instructors',
  'availability',
  'delivery',
] as const satisfies readonly MetricId[];

export type TimeMetricId = (typeof MONOTONE_TIME_METRICS)[number] | (typeof NON_MONOTONE_METRICS)[number];
export type AdditiveMetricId = (typeof ADDITIVE_METRICS)[number];

export function isMetricActive(id: MetricId, prefs: SoftPreferences): boolean {
  if (prefs.weights[id] <= 0) return false;
  switch (id) {
    case 'earlyStart':
      return prefs.preferredStart !== null;
    case 'lateEnd':
      return prefs.preferredEnd !== null;
    case 'daysOff':
      return prefs.preferredDaysOff.length > 0;
    case 'lunch':
      return prefs.lunch !== null;
    case 'instructors':
      return prefs.preferredInstructorIds.length > 0 || prefs.avoidedInstructorIds.length > 0;
    case 'delivery':
      return prefs.preferredDelivery !== null;
    default:
      return true;
  }
}

export function metricPenalty(id: MetricId, raw: number): number {
  return id === 'rating' ? raw : saturate(raw, HALF_SATURATION[id]);
}

function perWeek(weeks: readonly [Week, Week], f: (w: Week) => number): number {
  return (f(weeks[0]) + f(weeks[1])) / 2;
}

/** Time-based raw metrics for a set of meetings (a full or partial schedule). */
export function computeTimeMetrics(
  meetings: readonly SlotMeeting[],
  prefs: SoftPreferences,
): Record<TimeMetricId, number> {
  const weeks = expandWeeks(meetings);
  const { preferredStart, preferredEnd, lunch } = prefs;
  return {
    gaps: perWeek(weeks, totalGapMinutes),
    maxGap: Math.max(maxGapMinutes(weeks[0]), maxGapMinutes(weeks[1])),
    campusDays: perWeek(weeks, campusDayCount),
    campusTime: perWeek(weeks, campusMinutes),
    earlyStart: preferredStart === null ? 0 : perWeek(weeks, (w) => earlyStartMinutes(w, preferredStart)),
    lateEnd: preferredEnd === null ? 0 : perWeek(weeks, (w) => lateEndMinutes(w, preferredEnd)),
    daysOff: perWeek(weeks, (w) => preferredDaysOffViolations(w, prefs.preferredDaysOff)),
    lunch: lunch === null ? 0 : perWeek(weeks, (w) => lunchViolations(w, lunch)),
    balance: perWeek(weeks, dailyLoadStdDev),
  };
}

/**
 * Weighted average penalty P over active metrics. Iterates in METRIC_IDS order so equal raw values
 * always produce bit-identical results (deterministic tie-breaking).
 */
export function weightedPenalty(raw: RawMetrics, prefs: SoftPreferences): number {
  let numerator = 0;
  let denominator = 0;
  for (const id of METRIC_IDS) {
    if (!isMetricActive(id, prefs)) continue;
    const w = prefs.weights[id];
    numerator += w * metricPenalty(id, raw[id]);
    denominator += w;
  }
  return denominator === 0 ? 0 : numerator / denominator;
}

export function scoreBreakdown(raw: RawMetrics, prefs: SoftPreferences): ScoreBreakdown {
  const metrics = {} as Record<MetricId, MetricResult>;
  for (const id of METRIC_IDS) {
    metrics[id] = {
      raw: raw[id],
      penalty: metricPenalty(id, raw[id]),
      weight: prefs.weights[id],
      active: isMetricActive(id, prefs),
    };
  }
  const penalty = weightedPenalty(raw, prefs);
  return { penalty, score: 100 * (1 - penalty), metrics };
}
