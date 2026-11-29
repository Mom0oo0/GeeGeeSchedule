/**
 * Time-based metrics on a single expanded week (docs/scoring-model.md §4).
 * Each function returns a raw value in its natural unit. Day arrays are sorted by start time.
 */
import type { DayOfWeek, LunchPreference, Minutes } from '../types';
import type { SlotMeeting, Week } from './week';

/** Idle periods between consecutive meetings of one day. prevEnd is a running max so nesting is safe. */
function forEachGap(day: readonly SlotMeeting[], visit: (gap: Minutes) => void): void {
  const first = day[0];
  if (!first) return;
  let prevEnd = first.end;
  for (let i = 1; i < day.length; i++) {
    const m = day[i]!;
    if (m.start > prevEnd) visit(m.start - prevEnd);
    if (m.end > prevEnd) prevEnd = m.end;
  }
}

export function totalGapMinutes(week: Week): Minutes {
  let total = 0;
  for (const day of week) forEachGap(day, (gap) => (total += gap));
  return total;
}

export function maxGapMinutes(week: Week): Minutes {
  let max = 0;
  for (const day of week) forEachGap(day, (gap) => (max = Math.max(max, gap)));
  return max;
}

export function campusDayCount(week: Week): number {
  let count = 0;
  for (const day of week) if (day.some((m) => m.campus)) count++;
  return count;
}

export function campusMinutes(week: Week): Minutes {
  let total = 0;
  for (const day of week) {
    let first = Infinity;
    let last = -Infinity;
    for (const m of day) {
      if (!m.campus) continue;
      if (m.start < first) first = m.start;
      if (m.end > last) last = m.end;
    }
    if (last > first) total += last - first;
  }
  return total;
}

export function earlyStartMinutes(week: Week, preferredStart: Minutes): Minutes {
  let total = 0;
  for (const day of week) {
    const first = day[0];
    if (first) total += Math.max(0, preferredStart - first.start);
  }
  return total;
}

export function lateEndMinutes(week: Week, preferredEnd: Minutes): Minutes {
  let total = 0;
  for (const day of week) {
    if (day.length === 0) continue;
    let last = 0;
    for (const m of day) if (m.end > last) last = m.end;
    total += Math.max(0, last - preferredEnd);
  }
  return total;
}

export function preferredDaysOffViolations(week: Week, preferredDaysOff: readonly DayOfWeek[]): number {
  let count = 0;
  for (const day of preferredDaysOff) if (week[day]!.length > 0) count++;
  return count;
}

/** True if the day has a free interval of at least `lunch.minutes` entirely inside the lunch window. */
export function dayHasLunchBreak(day: readonly SlotMeeting[], lunch: LunchPreference): boolean {
  let cursor = lunch.windowStart;
  for (const m of day) {
    if (m.end <= cursor) continue;
    if (m.start >= lunch.windowEnd) break;
    if (m.start - cursor >= lunch.minutes) return true;
    cursor = Math.max(cursor, m.end);
    if (cursor >= lunch.windowEnd) return false;
  }
  return lunch.windowEnd - cursor >= lunch.minutes;
}

export function lunchViolations(week: Week, lunch: LunchPreference): number {
  let count = 0;
  for (const day of week) if (day.length > 0 && !dayHasLunchBreak(day, lunch)) count++;
  return count;
}

const BALANCE_DAYS = 5;

/** Population standard deviation of class minutes per weekday, Monday–Friday. */
export function dailyLoadStdDev(week: Week): number {
  const loads: number[] = [];
  for (let d = 0; d < BALANCE_DAYS; d++) {
    let sum = 0;
    for (const m of week[d]!) sum += m.end - m.start;
    loads.push(sum);
  }
  const mean = loads.reduce((s, x) => s + x, 0) / BALANCE_DAYS;
  const variance = loads.reduce((s, x) => s + (x - mean) ** 2, 0) / BALANCE_DAYS;
  return Math.sqrt(variance);
}
