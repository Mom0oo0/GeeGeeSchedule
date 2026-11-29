import { describe, expect, it } from 'vitest';
import {
  dateRangesIntersect,
  meetingListHasInternalConflict,
  meetingsConflict,
  weekPatternsIntersect,
} from '@/engine/constraints/conflicts';
import { TERM, timed } from '../../support/builders';

describe('meetingsConflict', () => {
  it('treats back-to-back classes as compatible', () => {
    expect(meetingsConflict(timed(0, '08:30', '10:00'), timed(0, '10:00', '11:30'), TERM)).toBe(false);
  });

  it('detects a partial overlap', () => {
    expect(meetingsConflict(timed(0, '08:30', '10:00'), timed(0, '09:59', '11:30'), TERM)).toBe(true);
  });

  it('detects identical meeting times', () => {
    expect(meetingsConflict(timed(2, '13:00', '14:20'), timed(2, '13:00', '14:20'), TERM)).toBe(true);
  });

  it('detects containment', () => {
    expect(meetingsConflict(timed(2, '13:00', '16:00'), timed(2, '14:00', '14:30'), TERM)).toBe(true);
  });

  it('ignores the same time on different days', () => {
    expect(meetingsConflict(timed(1, '13:00', '14:20'), timed(3, '13:00', '14:20'), TERM)).toBe(false);
  });

  it('lets odd- and even-week meetings share a slot', () => {
    const odd = timed(1, '14:30', '17:20', { weekPattern: 'odd' });
    const even = timed(1, '14:30', '17:20', { weekPattern: 'even' });
    expect(meetingsConflict(odd, even, TERM)).toBe(false);
  });

  it('conflicts an alternating meeting with a weekly one', () => {
    const odd = timed(1, '14:30', '17:20', { weekPattern: 'odd' });
    expect(meetingsConflict(odd, timed(1, '16:00', '17:20'), TERM)).toBe(true);
  });

  it('lets meetings with non-overlapping date ranges share a slot', () => {
    const firstHalf = timed(4, '10:00', '11:20', { endDate: '2026-10-20' });
    const secondHalf = timed(4, '10:00', '11:20', { startDate: '2026-10-21' });
    expect(meetingsConflict(firstHalf, secondHalf, TERM)).toBe(false);
  });

  it('treats a date range that touches on one day as overlapping (inclusive bounds)', () => {
    const a = timed(4, '10:00', '11:20', { endDate: '2026-10-21' });
    const b = timed(4, '10:00', '11:20', { startDate: '2026-10-21' });
    expect(meetingsConflict(a, b, TERM)).toBe(true);
  });

  it('never conflicts TBA or async meetings through the conflict relation', () => {
    expect(meetingsConflict({ type: 'tba' }, timed(0, '08:30', '10:00'), TERM)).toBe(false);
    expect(meetingsConflict({ type: 'async' }, { type: 'async' }, TERM)).toBe(false);
  });
});

describe('helpers', () => {
  it('weekPatternsIntersect follows the documented truth table', () => {
    expect(weekPatternsIntersect('every', 'odd')).toBe(true);
    expect(weekPatternsIntersect('even', 'every')).toBe(true);
    expect(weekPatternsIntersect('odd', 'odd')).toBe(true);
    expect(weekPatternsIntersect('odd', 'even')).toBe(false);
  });

  it('dateRangesIntersect defaults missing bounds to the term', () => {
    expect(
      dateRangesIntersect(
        timed(0, '08:00', '09:00'),
        timed(0, '08:00', '09:00', { startDate: '2026-12-09' }),
        TERM,
      ),
    ).toBe(true);
  });

  it('finds conflicts within one meeting list', () => {
    expect(
      meetingListHasInternalConflict([timed(0, '08:30', '10:00'), timed(0, '09:00', '10:30')], TERM),
    ).toBe(true);
    expect(
      meetingListHasInternalConflict([timed(0, '08:30', '10:00'), timed(2, '08:30', '10:00')], TERM),
    ).toBe(false);
  });
});
