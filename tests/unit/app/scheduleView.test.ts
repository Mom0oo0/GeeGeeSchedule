import { describe, expect, it } from 'vitest';
import { solve, type ScheduleProblem } from '@/engine';
import { createI18n } from '@/i18n';
import { availabilityLabel } from '@/features/availability/availabilityLabel';
import { buildProblem, TOP_K } from '@/features/schedule-results/buildProblem';
import { resolveSchedule, waitlistedSections } from '@/features/schedule-results/resolveSchedule';
import { assignLanes, gridRange } from '@/features/timetable/layout';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings';
import { indexTerm } from '@/stores/catalogStore';
import type { SelectedCourse } from '@/stores/persistence';
import { currentScheduleOf } from '@/stores/selectors';
import {
  availability,
  course,
  instructor,
  problem,
  section,
  simpleCourse,
  TERM,
  timed,
} from '../../support/builders';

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
const pick = (code: string, sections: SelectedCourse['sections'] = {}): SelectedCourse => ({
  code,
  colorIndex: 0,
  sections,
});

describe('buildProblem', () => {
  it('includes only known courses, in the order the student added them', () => {
    const { problem: built, missingCodes } = buildProblem(
      term,
      [pick('AAA1000'), pick('GONE9999'), pick('BBB1000')],
      DEFAULT_SETTINGS,
    );
    expect(built.courses.map((c) => c.code)).toEqual(['AAA1000', 'BBB1000']);
    expect(missingCodes).toEqual(['GONE9999']);
    expect(built.topK).toBe(TOP_K);
  });

  it('carries the section choices of present courses only', () => {
    const { problem: built } = buildProblem(
      term,
      [pick('AAA1000', { 'AAA1000-A01': 'preferred' }), pick('GONE9999', { 'GONE9999-A00': 'removed' })],
      DEFAULT_SETTINGS,
    );
    expect(built.preferences.preferredSectionIds).toEqual(['AAA1000-A01']);
    expect(built.constraints.excludedSectionIds).toEqual([]);
  });
});

describe('resolveSchedule', () => {
  it('joins a schedule with course data, colours and its waitlisted sections', () => {
    const { problem: built } = buildProblem(term, [pick('AAA1000'), pick('BBB1000')], DEFAULT_SETTINGS);
    const result = solve(built);
    expect(result.totalSchedules).toBe(1);
    const resolved = resolveSchedule(result.schedules[0]!, term.coursesByCode, [
      { ...pick('AAA1000'), colorIndex: 3 },
    ]);
    expect(resolved.courses.map((c) => [c.course.code, c.colorIndex])).toEqual([
      ['AAA1000', 3],
      ['BBB1000', 0],
    ]);
    expect(waitlistedSections(resolved).map((w) => w.section.id)).toEqual(['AAA1000-A01']);
  });
});

describe('currentScheduleOf', () => {
  const early = section({ id: 'CCC1000-A00', meetings: [timed(0, '08:30', '09:50')] });
  const late = section({ id: 'CCC1000-B00', meetings: [timed(0, '13:00', '14:20')] });
  const base: ScheduleProblem = problem({
    courses: [simpleCourse('CCC1000', [early, late])],
    preferences: { preferredStart: 600 },
  });
  const result = solve(base);

  it('opens the first top pick by default, or schedule 1 when nothing is ranked', () => {
    const current = currentScheduleOf(result, null);
    expect(current.list).toBe('ranked');
    expect(current.schedule?.key).toBe('CCC1000-B00');
    expect(current.ranked?.rank).toBe(1);

    const unranked = solve(problem({ courses: base.courses }));
    const fallback = currentScheduleOf(unranked, null);
    expect(fallback.list).toBe('all');
    expect(fallback.schedule?.number).toBe(1);
    expect(fallback.ranked).toBeNull();
  });

  it('keeps the list the student was browsing and reports the rank either way', () => {
    const current = currentScheduleOf(result, { key: 'CCC1000-A00', list: 'all' });
    expect(current).toMatchObject({ list: 'all', index: 0, listLength: 2 });
    expect(current.ranked?.rank).toBe(2);
  });

  it('falls back when the selected schedule no longer exists', () => {
    expect(currentScheduleOf(result, { key: 'GONE', list: 'all' }).schedule?.key).toBe('CCC1000-B00');
    expect(currentScheduleOf(null, { key: 'GONE', list: 'all' }).schedule).toBeNull();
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
  it('formats times, days and plurals in English', () => {
    const en = createI18n('en');
    expect(en.formatTime(510)).toMatch(/8:30/);
    expect(en.dayName(0)).toBe('Monday');
    expect(en.tn('courses.credits', 1)).toBe('1 credit');
    expect(en.tn('courses.credits', 3)).toBe('3 credits');
  });

  it('has a French catalog with French plurals, times and day names', () => {
    const fr = createI18n('fr');
    expect(fr.t('nav.schedule')).toBe('Horaire');
    expect(fr.tn('courses.credits', 1)).toBe('1 unité');
    expect(fr.tn('courses.credits', 3)).toBe('3 unités');
    expect(fr.dayName(0)).toBe('lundi');
    expect(fr.formatTime(510)).toMatch(/8\s?h\s?30/);
  });
});
