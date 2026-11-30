import { describe, expect, it } from 'vitest';
import { solve } from '@/engine';
import { createI18n } from '@/i18n';
import { availabilityLabel } from '@/features/availability/availabilityLabel';
import { buildProblem } from '@/features/schedule-results/buildProblem';
import { resolveSchedule, scheduleStats } from '@/features/schedule-results/resolveSchedule';
import { assignLanes, gridRange } from '@/features/timetable/layout';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings';
import { indexTerm } from '@/stores/catalogStore';
import { availability, course, instructor, section, TERM, timed } from '../../support/builders';

const lec = section({
  id: 'AAA1000-A00',
  instructorIds: ['p1'],
  meetings: [timed(0, '10:00', '11:20'), timed(2, '10:00', '11:20')],
});
const lab = section({
  id: 'AAA1000-A01',
  kind: 'LAB',
  instructorIds: ['ghost'],
  meetings: [timed(1, '14:30', '17:20', { weekPattern: 'odd' })],
  availability: { status: 'waitlist' },
});
const online = section({ id: 'BBB1000-A00', delivery: 'online', meetings: [{ type: 'async' }] });
const courses = [
  course('AAA1000', [{ id: 'A', components: [{ sections: [lec] }, { kind: 'LAB', sections: [lab] }] }]),
  course('BBB1000', [{ id: 'A', components: [{ sections: [online] }] }], 1.5),
];
const term = indexTerm({
  term: TERM,
  generatedAt: '2026-11-29T12:00:00Z',
  synthetic: true,
  courses,
  instructors: [instructor('p1', 4, 50)],
});

describe('buildProblem', () => {
  it('includes only known courses and the instructors they reference', () => {
    const { problem, missingCodes } = buildProblem(
      term,
      ['AAA1000', 'GONE9999', 'BBB1000'],
      DEFAULT_SETTINGS,
    );
    expect(problem.courses.map((c) => c.code)).toEqual(['AAA1000', 'BBB1000']);
    expect(missingCodes).toEqual(['GONE9999']);
    expect(Object.keys(problem.instructors)).toEqual(['p1']);
  });
});

describe('scheduleStats', () => {
  it('summarizes a resolved schedule with alternating weeks and rating coverage', () => {
    const { problem } = buildProblem(term, ['AAA1000', 'BBB1000'], DEFAULT_SETTINGS);
    const schedule = solve(problem).schedules[0]!;
    const resolved = resolveSchedule(schedule, term.coursesByCode, [{ code: 'AAA1000', colorIndex: 3 }]);
    expect(resolved.courses.map((c) => [c.course.code, c.colorIndex])).toEqual([
      ['AAA1000', 3],
      ['BBB1000', 0],
    ]);

    const stats = scheduleStats(resolved, term.instructorsById);
    // Two 80-minute lectures plus a 170-minute lab every other week (counted as half).
    expect(stats.classMinutes).toBe(80 + 80 + 85);
    expect(stats.credits).toBe(4.5);
    expect(stats.earliestStart).toBe(600);
    expect(stats.latestEnd).toBe(17 * 60 + 20);
    expect(stats.weekdaysOff).toBe(2);
    expect(stats.ratedSections).toBe(1);
    expect(stats.totalSections).toBe(3);
    expect(stats.waitlistedSections).toBe(1);
    expect(stats.openSections).toBe(2);
    expect(stats.hasAlternatingWeeks).toBe(true);
  });
});

describe('timetable layout', () => {
  it('expands the default 8–18 grid to fit classes and adds weekend days only when used', () => {
    expect(gridRange([], [])).toEqual({ startHour: 8, endHour: 18, days: [0, 1, 2, 3, 4] });
    const r = gridRange([timed(5, '07:30', '09:00'), timed(1, '19:00', '21:50')], []);
    expect(r).toEqual({ startHour: 7, endHour: 22, days: [0, 1, 2, 3, 4, 5] });
  });

  it('places overlapping items side by side and the rest at full width', () => {
    const items = [
      { id: 'odd', start: 600, end: 700 },
      { id: 'even', start: 600, end: 700 },
      { id: 'later', start: 700, end: 800 },
    ];
    const lanes = assignLanes(items, (i) => i);
    expect(lanes.map((l) => [l.item.id, l.lane, l.lanes])).toEqual([
      ['odd', 0, 2],
      ['even', 1, 2],
      ['later', 0, 1],
    ]);
  });
});

describe('availabilityLabel', () => {
  const i18n = createI18n('en');
  it('describes each status in words, independent of colour', () => {
    expect(availabilityLabel(availability({ capacity: 100, enrolled: 99 }), i18n)).toMatchObject({
      text: '1 seat left',
      tone: 'ok',
    });
    expect(
      availabilityLabel(availability({ status: 'waitlist', waitlistSize: 4, waitlistCapacity: 20 }), i18n)
        .text,
    ).toBe('Waitlist 4 of 20');
    expect(availabilityLabel(availability({ status: 'closed' }), i18n).tone).toBe('bad');
    expect(availabilityLabel(availability({ status: 'unknown' }), i18n).text).toBe('Seats unknown');
  });

  it('warns about reserved seats on open sections', () => {
    expect(availabilityLabel(availability({ reservedSeats: 12 }), i18n).reservedNote).toMatch(
      /12 seats reserved/,
    );
  });
});

describe('i18n', () => {
  const i18n = createI18n('en');
  it('formats times, durations, days and plurals', () => {
    expect(i18n.formatTime(510)).toMatch(/8:30/);
    expect(i18n.formatDuration(150)).toBe('2 h 30 min');
    expect(i18n.formatDuration(45)).toBe('45 min');
    expect(i18n.dayName(0)).toBe('Monday');
    expect(i18n.tn('courses.credits', 1)).toBe('1 credit');
    expect(i18n.tn('courses.credits', 3)).toBe('3 credits');
  });
});
