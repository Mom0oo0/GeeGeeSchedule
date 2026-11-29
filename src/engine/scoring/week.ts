import type { DayOfWeek, Minutes, WeekPattern } from '../types';

/** A timed meeting reduced to what the time-based metrics need. */
export interface SlotMeeting {
  readonly day: DayOfWeek;
  readonly start: Minutes;
  readonly end: Minutes;
  readonly weekPattern: WeekPattern;
  /** In-person or hybrid section: the student must be on campus. */
  readonly campus: boolean;
}

/** One concrete week: seven arrays (Mon–Sun), each sorted by start time. */
export type Week = readonly (readonly SlotMeeting[])[];

/**
 * Builds week A (every + odd) and week B (every + even), docs/scoring-model.md §3.
 * Date ranges are intentionally ignored for scoring.
 */
export function expandWeeks(meetings: readonly SlotMeeting[]): readonly [Week, Week] {
  const a: SlotMeeting[][] = [[], [], [], [], [], [], []];
  const b: SlotMeeting[][] = [[], [], [], [], [], [], []];
  for (const m of meetings) {
    if (m.weekPattern !== 'even') a[m.day]!.push(m);
    if (m.weekPattern !== 'odd') b[m.day]!.push(m);
  }
  const byStart = (x: SlotMeeting, y: SlotMeeting) => x.start - y.start || x.end - y.end;
  for (const day of a) day.sort(byStart);
  for (const day of b) day.sort(byStart);
  return [a, b];
}
