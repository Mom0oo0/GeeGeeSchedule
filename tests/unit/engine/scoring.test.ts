import { describe, expect, it } from 'vitest';
import { saturate } from '@/engine/scoring/normalize';
import {
  adjustedRating,
  availabilityCost,
  courseRatingPenalty,
  deliveryMismatch,
  sectionRating,
} from '@/engine/scoring/sectionMetrics';
import {
  computeTimeMetrics,
  isMetricActive,
  scoreBreakdown,
  weightedPenalty,
  type RawMetrics,
} from '@/engine/scoring/score';
import {
  campusDayCount,
  campusMinutes,
  dailyLoadStdDev,
  dayHasLunchBreak,
  earlyStartMinutes,
  lateEndMinutes,
  lunchViolations,
  maxGapMinutes,
  preferredDaysOffViolations,
  totalGapMinutes,
} from '@/engine/scoring/timeMetrics';
import { expandWeeks, type SlotMeeting } from '@/engine/scoring/week';
import { METRIC_IDS, type DayOfWeek, type MetricWeights } from '@/engine/types';
import { instructor, NEUTRAL_PREFERENCES, section, timed } from '../../support/builders';

const slot = (day: DayOfWeek, start: number, end: number, extra: Partial<SlotMeeting> = {}): SlotMeeting => ({
  day,
  start: start * 60,
  end: end * 60,
  weekPattern: 'every',
  campus: true,
  ...extra,
});
const weekOf = (slots: SlotMeeting[]) => expandWeeks(slots)[0];

describe('time metrics', () => {
  // Monday 9–10 and 13–14 (3 h gap), Tuesday 10–11 online, Wednesday 11–12, 12–13 (back to back).
  const week = weekOf([
    slot(0, 9, 10),
    slot(0, 13, 14),
    slot(1, 10, 11, { campus: false }),
    slot(2, 11, 12),
    slot(2, 12, 13),
  ]);

  it('sums and maxes idle time between classes', () => {
    expect(totalGapMinutes(week)).toBe(180);
    expect(maxGapMinutes(week)).toBe(180);
  });

  it('counts only campus meetings for campus days and campus time', () => {
    expect(campusDayCount(week)).toBe(2);
    expect(campusMinutes(week)).toBe(300 + 120);
  });

  it('penalizes minutes before the preferred start and after the preferred end per day', () => {
    expect(earlyStartMinutes(week, 10 * 60)).toBe(60);
    expect(lateEndMinutes(week, 13 * 60)).toBe(60);
  });

  it('counts preferred days off that have classes', () => {
    expect(preferredDaysOffViolations(week, [1, 4])).toBe(1);
  });

  it('computes the population standard deviation of weekday load', () => {
    // Loads Mon–Fri: 120, 60, 120, 0, 0 → mean 60, variance (3600+0+3600+3600+3600)/5 = 2880.
    expect(dailyLoadStdDev(week)).toBeCloseTo(Math.sqrt(2880), 10);
  });

  it('handles a week with no classes', () => {
    const empty = weekOf([]);
    expect(totalGapMinutes(empty)).toBe(0);
    expect(campusDayCount(empty)).toBe(0);
    expect(dailyLoadStdDev(empty)).toBe(0);
  });
});

describe('lunch', () => {
  const lunch = { windowStart: 11 * 60, windowEnd: 14 * 60, minutes: 45 };
  const day = (...slots: SlotMeeting[]) => weekOf(slots)[slots[0]?.day ?? 0]!;

  it('finds a free slot at the start, middle or end of the window', () => {
    expect(dayHasLunchBreak(day(slot(0, 11.75, 14)), lunch)).toBe(true);
    expect(dayHasLunchBreak(day(slot(0, 11, 12), slot(0, 12.75, 14)), lunch)).toBe(true);
    expect(dayHasLunchBreak(day(slot(0, 10, 13.25)), lunch)).toBe(true);
  });

  it('fails when free time inside the window is fragmented', () => {
    expect(dayHasLunchBreak(day(slot(0, 11.5, 12.5), slot(0, 13, 14)), lunch)).toBe(false);
    expect(dayHasLunchBreak(day(slot(0, 10, 15)), lunch)).toBe(false);
  });

  it('only counts days that have classes', () => {
    expect(lunchViolations(weekOf([slot(0, 10, 15), slot(1, 8, 9)]), lunch)).toBe(1);
  });
});

describe('week expansion', () => {
  it('averages alternating weeks and takes the max gap across them', () => {
    const prefs = NEUTRAL_PREFERENCES;
    const metrics = computeTimeMetrics(
      [slot(0, 9, 10), slot(0, 12, 13, { weekPattern: 'odd' }), slot(0, 15, 16, { weekPattern: 'even' })],
      prefs,
    );
    // Week A: 9–10, 12–13 → gap 120. Week B: 9–10, 15–16 → gap 300.
    expect(metrics.gaps).toBe((120 + 300) / 2);
    expect(metrics.maxGap).toBe(300);
  });
});

describe('ratings', () => {
  it('shrinks a single perfect review toward the prior', () => {
    expect(adjustedRating(5, 1)).toBeCloseTo((8 * 3.5 + 5) / 9, 12);
    expect(adjustedRating(4.6, 200)).toBeGreaterThan(adjustedRating(5, 1));
  });

  it('treats missing ratings and unassigned instructors as the neutral prior', () => {
    const instructors = { rated: instructor('rated', 4, 100), unrated: instructor('unrated', null) };
    expect(
      sectionRating(section({ id: 'a', meetings: [], instructorIds: ['unrated'] }), instructors),
    ).toEqual({
      rating: 3.5,
      rated: false,
    });
    expect(sectionRating(section({ id: 'b', meetings: [], instructorIds: [] }), instructors).rating).toBe(
      3.5,
    );
    expect(
      sectionRating(section({ id: 'c', meetings: [], instructorIds: ['unrated', 'rated'] }), instructors),
    ).toEqual({
      rating: adjustedRating(4, 100),
      rated: true,
    });
  });

  it('averages the course rating penalty over its sections', () => {
    const instructors = { p: instructor('p', 5, 1_000_000) };
    const penalty = courseRatingPenalty(
      [section({ id: 'a', meetings: [], instructorIds: ['p'] }), section({ id: 'b', meetings: [] })],
      instructors,
    );
    expect(penalty).toBeCloseTo((0 + (5 - 3.5) / 4) / 2, 4);
  });
});

describe('section costs', () => {
  it('costs availability per the documented table', () => {
    const s = (a: Parameters<typeof section>[0]['availability']) =>
      section({ id: 'x', meetings: [], availability: a });
    expect(availabilityCost(s({ status: 'open' }))).toBe(0);
    expect(availabilityCost(s({ status: 'unknown' }))).toBe(0.25);
    expect(availabilityCost(s({ status: 'closed' }))).toBe(1);
    expect(availabilityCost(s({ status: 'waitlist', waitlistSize: 5, waitlistCapacity: 20 }))).toBe(0.625);
    expect(availabilityCost(s({ status: 'waitlist', waitlistSize: 40, waitlistCapacity: 20 }))).toBe(1);
    expect(availabilityCost(s({ status: 'waitlist', waitlistSize: null, waitlistCapacity: 20 }))).toBe(0.75);
    expect(availabilityCost(s({ status: 'waitlist', waitlistSize: 3, waitlistCapacity: 0 }))).toBe(0.75);
  });

  it('gives hybrid a partial delivery mismatch', () => {
    expect(deliveryMismatch('online', 'online')).toBe(0);
    expect(deliveryMismatch('hybrid', 'in-person')).toBe(0.5);
    expect(deliveryMismatch('online', 'in-person')).toBe(1);
  });
});

describe('weighted penalty', () => {
  const zeroRaw = Object.fromEntries(METRIC_IDS.map((id) => [id, 0])) as RawMetrics;
  const onlyWeights = (w: Partial<MetricWeights>): MetricWeights =>
    ({ ...Object.fromEntries(METRIC_IDS.map((id) => [id, 0])), ...w }) as MetricWeights;

  it('is zero when nothing is active', () => {
    expect(
      weightedPenalty({ ...zeroRaw, gaps: 500 }, { ...NEUTRAL_PREFERENCES, weights: onlyWeights({}) }),
    ).toBe(0);
  });

  it('computes the weighted average of saturated penalties', () => {
    const prefs = { ...NEUTRAL_PREFERENCES, weights: onlyWeights({ gaps: 3, campusDays: 1 }) };
    const raw = { ...zeroRaw, gaps: 180, campusDays: 3 };
    expect(weightedPenalty(raw, prefs)).toBeCloseTo((3 * 0.5 + 1 * 0.5) / 4, 12);
    expect(scoreBreakdown(raw, prefs).score).toBeCloseTo(50, 10);
  });

  it('excludes metrics without a configured target from the denominator', () => {
    const prefs = { ...NEUTRAL_PREFERENCES, weights: onlyWeights({ gaps: 1, earlyStart: 10 }) };
    expect(isMetricActive('earlyStart', prefs)).toBe(false);
    expect(weightedPenalty({ ...zeroRaw, gaps: 180 }, prefs)).toBeCloseTo(0.5, 12);
  });

  it('saturate is 0 at 0, 0.5 at k and strictly increasing', () => {
    expect(saturate(0, 10)).toBe(0);
    expect(saturate(10, 10)).toBe(0.5);
    expect(saturate(11, 10)).toBeGreaterThan(saturate(10, 10));
  });

  it('timed() builder produces minute values the metrics understand', () => {
    const m = timed(0, '08:30', '10:00');
    expect([m.start, m.end]).toEqual([510, 600]);
  });
});
