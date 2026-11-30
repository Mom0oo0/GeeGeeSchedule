import type { DayOfWeek, Minutes, WeekPattern } from '../types';

/** A timed meeting reduced to what the ranking measures need. */
export interface SlotMeeting {
  readonly day: DayOfWeek;
  readonly start: Minutes;
  readonly end: Minutes;
  readonly weekPattern: WeekPattern;
}

/** One concrete week: seven arrays (Mon–Sun), each sorted by start time, then end time. */
export type Week = readonly (readonly SlotMeeting[])[];

/**
 * Builds week A (every + odd) and week B (every + even), docs/ranking-model.md §2.
 * Date ranges are intentionally ignored for ranking.
 */
export function expandWeeks(meetings: readonly SlotMeeting[]): readonly [Week, Week] {
  const a: SlotMeeting[][] = [[], [], [], [], [], [], []];
  const b: SlotMeeting[][] = [[], [], [], [], [], [], []];
  for (const m of meetings) {
    if (m.weekPattern !== 'even') a[m.day]!.push(m);
    if (m.weekPattern !== 'odd') b[m.day]!.push(m);
  }
  const byStart = (x: SlotMeeting, y: SlotMeeting) => x.start - y.start || x.end - y.end;
  for (const day of a) if (day.length > 1) day.sort(byStart);
  for (const day of b) if (day.length > 1) day.sort(byStart);
  return [a, b];
}
