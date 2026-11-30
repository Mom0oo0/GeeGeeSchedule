/** The fixed ranking order of docs/ranking-model.md §4. */
import type { RankMeasures, RankingGoals, RankingPreferences } from '../types';

/** docs/ranking-model.md §4.1: whether there is anything to rank by. */
export function isRankingActive(prefs: RankingPreferences): boolean {
  return (
    prefs.goals.fewerDays ||
    prefs.goals.compactDays ||
    prefs.preferredStart !== null ||
    prefs.preferredEnd !== null ||
    prefs.preferredDaysOff.length > 0 ||
    prefs.preferredSectionIds.length > 0
  );
}

export interface Rankable {
  readonly number: number;
  readonly measures: RankMeasures;
}

/**
 * Negative when `a` ranks before `b`: fewer days (if asked), then fewer missed preferences, then
 * less gap time (if asked), then the smaller schedule number. All integers, so the order is exact.
 */
export function compareRanked(a: Rankable, b: Rankable, goals: RankingGoals): number {
  if (goals.fewerDays && a.measures.days !== b.measures.days) return a.measures.days - b.measures.days;
  if (a.measures.missed !== b.measures.missed) return a.measures.missed - b.measures.missed;
  if (goals.compactDays && a.measures.gapMinutes !== b.measures.gapMinutes) {
    return a.measures.gapMinutes - b.measures.gapMinutes;
  }
  return a.number - b.number;
}
