/**
 * Timetable geometry: which days and hours to show, and side-by-side lanes for blocks that share
 * time (only possible for odd/even-week or date-limited meetings, which do not conflict).
 */
import type { DayOfWeek, Minutes, TimedMeeting, TimeBlock } from '@/engine';
import { WEEKDAYS } from '@/engine';

const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 18;
const MIN_HOUR = 0;
const MAX_HOUR = 24;

export interface GridRange {
  readonly startHour: number;
  readonly endHour: number;
  readonly days: readonly DayOfWeek[];
}

export function gridRange(meetings: readonly TimedMeeting[], blocks: readonly TimeBlock[]): GridRange {
  let start = DEFAULT_START_HOUR * 60;
  let end = DEFAULT_END_HOUR * 60;
  const days = new Set<DayOfWeek>(WEEKDAYS);
  for (const m of meetings) {
    start = Math.min(start, m.start);
    end = Math.max(end, m.end);
    days.add(m.day);
  }
  // Blocked times widen the grid only within the default weekday range, so an all-day block does
  // not stretch the timetable to midnight.
  for (const b of blocks) {
    if (!days.has(b.day)) continue;
    start = Math.min(start, Math.max(b.start, 7 * 60));
    end = Math.max(end, Math.min(b.end, 22 * 60));
  }
  return {
    startHour: Math.max(MIN_HOUR, Math.floor(start / 60)),
    endHour: Math.min(MAX_HOUR, Math.ceil(end / 60)),
    days: [...days].sort((a, b) => a - b),
  };
}

export interface Positioned<T> {
  readonly item: T;
  readonly lane: number;
  readonly lanes: number;
}

/**
 * Greedy interval-partitioning: sort by start, place each item in the first lane that is free,
 * then give every item in a cluster of overlapping items the cluster's lane count.
 */
export function assignLanes<T>(
  items: readonly T[],
  span: (item: T) => { start: Minutes; end: Minutes },
): Positioned<T>[] {
  const sorted = [...items].sort((a, b) => span(a).start - span(b).start || span(a).end - span(b).end);
  const result: { item: T; lane: number; cluster: number }[] = [];
  const clusterLanes: number[] = [];
  let laneEnds: Minutes[] = [];
  let clusterEnd = -Infinity;
  let cluster = -1;

  for (const item of sorted) {
    const { start, end } = span(item);
    if (start >= clusterEnd) {
      cluster++;
      clusterLanes.push(0);
      laneEnds = [];
    }
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    clusterEnd = Math.max(start >= clusterEnd ? end : clusterEnd, end);
    clusterLanes[cluster] = Math.max(clusterLanes[cluster]!, lane + 1);
    result.push({ item, lane, cluster });
  }
  return result.map(({ item, lane, cluster: c }) => ({ item, lane, lanes: clusterLanes[c]! }));
}
