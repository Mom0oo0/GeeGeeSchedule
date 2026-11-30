import { intervalsOverlap } from '../time';
import type { IsoDate, Meeting, Term, TimedMeeting, WeekPattern } from '../types';

/** Odd and even weeks never meet; "every" meets both (docs/scheduling-semantics.md §3). */
export function weekPatternsIntersect(a: WeekPattern, b: WeekPattern): boolean {
  return a === 'every' || b === 'every' || a === b;
}

/** Inclusive date ranges; missing bounds default to the term's bounds. ISO dates compare lexicographically. */
export function dateRangesIntersect(a: TimedMeeting, b: TimedMeeting, term: Term): boolean {
  const aStart: IsoDate = a.startDate ?? term.startDate;
  const aEnd: IsoDate = a.endDate ?? term.endDate;
  const bStart: IsoDate = b.startDate ?? term.startDate;
  const bEnd: IsoDate = b.endDate ?? term.endDate;
  return aStart <= bEnd && bStart <= aEnd;
}

export function timedMeetingsConflict(a: TimedMeeting, b: TimedMeeting, term: Term): boolean {
  return (
    a.day === b.day &&
    intervalsOverlap(a.start, a.end, b.start, b.end) &&
    weekPatternsIntersect(a.weekPattern, b.weekPattern) &&
    dateRangesIntersect(a, b, term)
  );
}

/**
 * TBA and async meetings are outside the conflict relation. A schedule containing a TBA meeting is
 * flagged (`hasTba`) so unknown times are never silently presented as conflict-free.
 */
export function meetingsConflict(a: Meeting, b: Meeting, term: Term): boolean {
  return a.type === 'timed' && b.type === 'timed' && timedMeetingsConflict(a, b, term);
}

export function isTimed(meeting: Meeting): meeting is TimedMeeting {
  return meeting.type === 'timed';
}

/** True if any two meetings across the lists conflict. */
export function meetingListsConflict(
  a: readonly TimedMeeting[],
  b: readonly TimedMeeting[],
  term: Term,
): boolean {
  for (const ma of a) {
    for (const mb of b) {
      if (timedMeetingsConflict(ma, mb, term)) return true;
    }
  }
  return false;
}

/** True if any two meetings within one list conflict (e.g. a section double-booked with itself). */
export function meetingListHasInternalConflict(meetings: readonly TimedMeeting[], term: Term): boolean {
  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      // Both indices are in range by the loop bounds.
      if (timedMeetingsConflict(meetings[i]!, meetings[j]!, term)) return true;
    }
  }
  return false;
}
