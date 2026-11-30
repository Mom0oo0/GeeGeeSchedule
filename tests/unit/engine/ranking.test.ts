import { describe, expect, it } from 'vitest';
import { measureSchedule, optionSectionMisses, preferredKinds } from '@/engine/ranking/measures';
import { compareRanked, isRankingActive, type Rankable } from '@/engine/ranking/order';
import { expandWeeks, type SlotMeeting } from '@/engine/ranking/week';
import type { DayOfWeek, RankMeasures, RankingPreferences, WeekPattern } from '@/engine/types';
import { course, NO_PREFERENCES, section, timed } from '../../support/builders';

const slot = (
  day: DayOfWeek,
  start: number,
  end: number,
  weekPattern: WeekPattern = 'every',
): SlotMeeting => ({
  day,
  start,
  end,
  weekPattern,
});
const prefs = (p: Partial<RankingPreferences> = {}): RankingPreferences => ({ ...NO_PREFERENCES, ...p });

describe('expandWeeks', () => {
  it('puts odd meetings in week A only and even meetings in week B only', () => {
    const [a, b] = expandWeeks([slot(0, 600, 660), slot(0, 700, 760, 'odd'), slot(0, 800, 860, 'even')]);
    expect(a[0]!.map((m) => m.start)).toEqual([600, 700]);
    expect(b[0]!.map((m) => m.start)).toEqual([600, 800]);
  });

  it('sorts each day by start, then end', () => {
    const [a] = expandWeeks([slot(1, 700, 760), slot(1, 600, 720), slot(1, 600, 660)]);
    expect(a[1]!.map((m) => [m.start, m.end])).toEqual([
      [600, 660],
      [600, 720],
      [700, 760],
    ]);
  });
});

describe('measureSchedule', () => {
  it('counts class days over both weeks', () => {
    // Monday and Wednesday every week: 2 days in A + 2 days in B.
    expect(measureSchedule([slot(0, 600, 660), slot(2, 600, 660)], prefs(), 0).days).toBe(4);
    // A Friday that only meets on odd weeks adds one day, not two.
    expect(measureSchedule([slot(0, 600, 660), slot(4, 600, 660, 'odd')], prefs(), 0).days).toBe(3);
    expect(measureSchedule([], prefs(), 0).days).toBe(0);
  });

  it('adds idle minutes between classes, and never counts nested or overlapping meetings as a gap', () => {
    // 10:00–11:00 then 13:00–14:00: 120 minutes, in each of the two weeks.
    expect(measureSchedule([slot(0, 600, 660), slot(0, 780, 840)], prefs(), 0).gapMinutes).toBe(240);
    // Back-to-back: no gap.
    expect(measureSchedule([slot(0, 600, 660), slot(0, 660, 720)], prefs(), 0).gapMinutes).toBe(0);
    // A long meeting covers a short one; the gap is measured from the long one's end (12:00 to 12:30).
    const nested = [slot(0, 600, 720), slot(0, 630, 660), slot(0, 750, 800)];
    expect(measureSchedule(nested, prefs(), 0).gapMinutes).toBe(60);
  });

  it('measures alternating weeks separately', () => {
    // Odd weeks have a class at 13:00 (gap 120); even weeks at 12:00 (gap 60).
    const m = measureSchedule(
      [slot(0, 600, 660), slot(0, 780, 840, 'odd'), slot(0, 720, 780, 'even')],
      prefs(),
      0,
    );
    expect(m.gapMinutes).toBe(180);
    expect(m.days).toBe(2);
  });

  it('counts days that start before the preferred start, strictly', () => {
    const slots = [slot(0, 510, 590), slot(1, 600, 660), slot(2, 540, 600, 'odd')];
    const m = measureSchedule(slots, prefs({ preferredStart: 600 }), 0);
    // Monday in both weeks, Wednesday in odd weeks only. Tuesday starts exactly at 10:00.
    expect(m.earlyStartDays).toBe(3);
    expect(m.missed).toBe(3);
    expect(measureSchedule(slots, prefs(), 0).earlyStartDays).toBe(0);
  });

  it('counts days that end after the preferred end, using the latest end of the day', () => {
    const slots = [slot(0, 900, 1080), slot(0, 600, 1100), slot(1, 900, 1080)];
    const m = measureSchedule(slots, prefs({ preferredEnd: 1080 }), 0);
    // Monday ends at 18:20 because of the earlier, longer meeting. Tuesday ends exactly at 18:00.
    expect(m.lateEndDays).toBe(2);
  });

  it('counts preferred days off that have a class, once per day and per week', () => {
    const slots = [slot(4, 600, 660), slot(4, 700, 760), slot(0, 600, 660, 'even')];
    const m = measureSchedule(slots, prefs({ preferredDaysOff: [4, 4, 0, 2] }), 0);
    // Friday in both weeks (two classes still one day), Monday in even weeks, Wednesday free.
    expect(m.daysOffBroken).toBe(3);
  });

  it('doubles section misses in the total', () => {
    const m = measureSchedule([slot(0, 510, 600)], prefs({ preferredStart: 600 }), 2);
    expect(m).toMatchObject({ earlyStartDays: 2, sectionMisses: 2, missed: 6 });
  });
});

describe('preferred sections', () => {
  const lecA = section({ id: 'C-A00', meetings: [timed(0, '10:00', '11:00')] });
  const labA1 = section({ id: 'C-A01', kind: 'LAB', meetings: [timed(1, '10:00', '11:00')] });
  const labA2 = section({ id: 'C-A02', kind: 'LAB', meetings: [timed(2, '10:00', '11:00')] });
  const lecB = section({ id: 'C-B00', meetings: [timed(3, '10:00', '11:00')] });
  const labB1 = section({ id: 'C-B01', kind: 'LAB', meetings: [timed(4, '10:00', '11:00')] });
  const c = course('C', [
    { id: 'A', components: [{ sections: [lecA] }, { kind: 'LAB', sections: [labA1, labA2] }] },
    { id: 'B', components: [{ sections: [lecB] }, { kind: 'LAB', sections: [labB1] }] },
  ]);
  const misses = (chosen: readonly (typeof lecA)[], preferredIds: readonly string[]) => {
    const preferred = new Set(preferredIds);
    return optionSectionMisses(chosen, preferredKinds(c, preferred), preferred);
  };

  it('has no misses when nothing in the course is preferred', () => {
    expect(misses([lecA, labA1], [])).toBe(0);
    expect(misses([lecA, labA1], ['OTHER-A00'])).toBe(0);
  });

  it('is satisfied by either of two preferred alternatives', () => {
    expect(misses([lecA, labA1], ['C-A01', 'C-A02'])).toBe(0);
    expect(misses([lecA, labA2], ['C-A01', 'C-A02'])).toBe(0);
    expect(misses([lecB, labB1], ['C-A01', 'C-A02'])).toBe(1);
  });

  it('counts each preferred kind separately', () => {
    expect(misses([lecA, labA2], ['C-A00', 'C-A01'])).toBe(1);
    expect(misses([lecB, labB1], ['C-A00', 'C-A01'])).toBe(2);
    expect(misses([lecA, labA1], ['C-A00', 'C-A01'])).toBe(0);
  });

  it('counts a preferred lecture in another group as one miss', () => {
    expect(misses([lecB, labB1], ['C-A00'])).toBe(1);
  });
});

describe('ranking order', () => {
  const entry = (number: number, m: Partial<RankMeasures>): Rankable => ({
    number,
    measures: {
      days: 0,
      gapMinutes: 0,
      missed: 0,
      earlyStartDays: 0,
      lateEndDays: 0,
      daysOffBroken: 0,
      sectionMisses: 0,
      ...m,
    },
  });
  const order = (items: Rankable[], goals: { fewerDays: boolean; compactDays: boolean }) =>
    [...items].sort((a, b) => compareRanked(a, b, goals)).map((x) => x.number);

  const fewDaysEarly = entry(1, { days: 6, missed: 2, gapMinutes: 300 });
  const moreDaysClean = entry(2, { days: 8, missed: 0, gapMinutes: 100 });
  const moreDaysCompact = entry(3, { days: 8, missed: 1, gapMinutes: 0 });

  it('puts fewer days before preferences, and preferences before gaps', () => {
    expect(
      order([moreDaysCompact, moreDaysClean, fewDaysEarly], { fewerDays: true, compactDays: true }),
    ).toEqual([1, 2, 3]);
  });

  it('ignores days when that goal is off', () => {
    expect(
      order([fewDaysEarly, moreDaysClean, moreDaysCompact], { fewerDays: false, compactDays: true }),
    ).toEqual([2, 3, 1]);
  });

  it('ignores gaps when that goal is off, falling back to the schedule number', () => {
    const a = entry(5, { days: 6, gapMinutes: 500 });
    const b = entry(9, { days: 6, gapMinutes: 0 });
    expect(order([b, a], { fewerDays: true, compactDays: false })).toEqual([5, 9]);
    expect(order([b, a], { fewerDays: true, compactDays: true })).toEqual([9, 5]);
  });

  it('is active only when there is something to rank by', () => {
    expect(isRankingActive(prefs())).toBe(false);
    expect(isRankingActive(prefs({ goals: { fewerDays: true, compactDays: false } }))).toBe(true);
    expect(isRankingActive(prefs({ goals: { fewerDays: false, compactDays: true } }))).toBe(true);
    expect(isRankingActive(prefs({ preferredStart: 600 }))).toBe(true);
    expect(isRankingActive(prefs({ preferredEnd: 1080 }))).toBe(true);
    expect(isRankingActive(prefs({ preferredDaysOff: [4] }))).toBe(true);
    expect(isRankingActive(prefs({ preferredSectionIds: ['X-A00'] }))).toBe(true);
  });
});
