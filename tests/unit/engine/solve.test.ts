import { describe, expect, it } from 'vitest';
import { solve } from '@/engine';
import { course, problem, section, simpleCourse, timed } from '../../support/builders';

const a00 = section({ id: 'AAA1000-A00', meetings: [timed(0, '10:00', '11:20')] });
const a01 = section({ id: 'AAA1000-B00', meetings: [timed(1, '10:00', '11:20')] });
const courseA = simpleCourse('AAA1000', [a00, a01]);

describe('solve', () => {
  it('returns status empty for no courses', () => {
    const result = solve(problem({ courses: [] }));
    expect(result.status).toBe('empty');
    expect(result.schedules).toEqual([]);
    expect(result.totalSchedules).toBe(0);
  });

  it('finds the only conflict-free combination', () => {
    const b = simpleCourse('BBB1000', [
      section({ id: 'BBB1000-A00', meetings: [timed(0, '11:00', '12:20')] }),
    ]);
    const result = solve(problem({ courses: [courseA, b] }));
    expect(result.status).toBe('complete');
    expect(result.totalSchedules).toBe(1);
    expect(result.schedules.map((s) => [s.number, s.key])).toEqual([[1, 'AAA1000-B00|BBB1000-A00']]);
  });

  it('reports infeasibility with the incompatible pair', () => {
    const a = simpleCourse('AAA1000', [a00]);
    const b = simpleCourse('BBB1000', [
      section({ id: 'BBB1000-A00', meetings: [timed(0, '11:00', '12:20')] }),
    ]);
    const result = solve(problem({ courses: [a, b] }));
    expect(result.status).toBe('infeasible');
    expect(result.totalSchedules).toBe(0);
    expect(result.diagnostics.incompatiblePairs).toEqual([['AAA1000', 'BBB1000']]);
  });

  it('explains a course emptied by a hard constraint', () => {
    const fridayOnly = simpleCourse('FRI1000', [
      section({ id: 'FRI1000-A00', meetings: [timed(4, '10:00', '11:20')] }),
    ]);
    const result = solve(problem({ courses: [fridayOnly], constraints: { requiredDaysOff: [4] } }));
    expect(result.status).toBe('infeasible');
    expect(result.diagnostics.courses[0]).toMatchObject({
      remainingOptions: 0,
      rejectedSections: { dayOff: 1 },
    });
  });

  it('numbers schedules in canonical order: first course most significant, sections in data order', () => {
    const b = simpleCourse('BBB1000', [
      section({ id: 'BBB1000-A00', meetings: [timed(2, '10:00', '11:20')] }),
      section({ id: 'BBB1000-B00', meetings: [timed(3, '10:00', '11:20')] }),
    ]);
    const result = solve(problem({ courses: [courseA, b] }));
    expect(result.schedules.map((s) => [s.number, ...s.choices.flatMap((c) => c.sectionIds)])).toEqual([
      [1, 'AAA1000-A00', 'BBB1000-A00'],
      [2, 'AAA1000-A00', 'BBB1000-B00'],
      [3, 'AAA1000-B00', 'BBB1000-A00'],
      [4, 'AAA1000-B00', 'BBB1000-B00'],
    ]);
    // Swapping the requested order renumbers; the set of schedules is the same.
    const swapped = solve(problem({ courses: [b, courseA] }));
    expect(swapped.schedules.map((s) => s.choices.flatMap((c) => c.sectionIds))[1]).toEqual([
      'BBB1000-A00',
      'AAA1000-B00',
    ]);
    expect(new Set(swapped.schedules.map((s) => s.key))).toEqual(new Set(result.schedules.map((s) => s.key)));
  });

  it('gives no number to invalid combinations', () => {
    const b = simpleCourse('BBB1000', [
      section({ id: 'BBB1000-A00', meetings: [timed(0, '11:00', '12:20')] }),
      section({ id: 'BBB1000-B00', meetings: [timed(3, '10:00', '11:20')] }),
    ]);
    const result = solve(problem({ courses: [courseA, b] }));
    // A00 + BBB-A00 overlap on Monday and is skipped.
    expect(result.schedules.map((s) => [s.number, s.key])).toEqual([
      [1, 'AAA1000-A00|BBB1000-B00'],
      [2, 'AAA1000-B00|BBB1000-A00'],
      [3, 'AAA1000-B00|BBB1000-B00'],
    ]);
  });

  it('returns no ranked schedules when there is nothing to rank by', () => {
    const result = solve(problem({ courses: [courseA] }));
    expect(result.rankingActive).toBe(false);
    expect(result.ranked).toEqual([]);
    expect(result.schedules).toHaveLength(2);
  });

  it('ranks schedules that meet a preference first, then by number', () => {
    const early = section({ id: 'X-A00', meetings: [timed(0, '08:30', '09:50')] });
    const late = section({ id: 'X-B00', meetings: [timed(0, '13:00', '14:20')] });
    const alsoLate = section({ id: 'X-C00', meetings: [timed(1, '13:00', '14:20')] });
    const result = solve(
      problem({
        courses: [simpleCourse('X', [early, late, alsoLate])],
        preferences: { preferredStart: 10 * 60 },
      }),
    );
    expect(result.rankingActive).toBe(true);
    expect(result.ranked.map((s) => [s.number, s.key, s.measures.missed])).toEqual([
      [2, 'X-B00', 0],
      [3, 'X-C00', 0],
      [1, 'X-A00', 2],
    ]);
    // The full list keeps its canonical order regardless of ranking.
    expect(result.schedules.map((s) => s.number)).toEqual([1, 2, 3]);
  });

  it('puts a free day ahead of a preference when fewer days is on', () => {
    // One course: Monday 8:30 only, or Monday + Wednesday at 13:00.
    const oneEarlyDay = section({ id: 'X-A00', meetings: [timed(0, '08:30', '11:20')] });
    const twoLateDays = section({
      id: 'X-B00',
      meetings: [timed(0, '13:00', '14:20'), timed(2, '13:00', '14:20')],
    });
    const c = simpleCourse('X', [twoLateDays, oneEarlyDay]);
    const preferences = { preferredStart: 10 * 60 };
    const withGoal = solve(
      problem({
        courses: [c],
        preferences: { ...preferences, goals: { fewerDays: true, compactDays: false } },
      }),
    );
    expect(withGoal.ranked.map((s) => s.key)).toEqual(['X-A00', 'X-B00']);
    const withoutGoal = solve(problem({ courses: [c], preferences }));
    expect(withoutGoal.ranked.map((s) => s.key)).toEqual(['X-B00', 'X-A00']);
  });

  it('ranks schedules that use a preferred section first', () => {
    const result = solve(
      problem({ courses: [courseA], preferences: { preferredSectionIds: ['AAA1000-B00'] } }),
    );
    expect(result.ranked.map((s) => [s.key, s.measures.sectionMisses])).toEqual([
      ['AAA1000-B00', 0],
      ['AAA1000-A00', 1],
    ]);
  });

  it('never ranks a waitlisted section lower', () => {
    const waitlisted = section({
      id: 'X-A00',
      meetings: [timed(0, '10:00', '11:00')],
      availability: { status: 'waitlist' },
    });
    const open = section({ id: 'X-B00', meetings: [timed(0, '10:00', '11:00')] });
    const result = solve(
      problem({
        courses: [simpleCourse('X', [waitlisted, open])],
        preferences: { goals: { fewerDays: true, compactDays: true } },
      }),
    );
    // Identical on every measure, so the order is the schedule number: the waitlisted one stays first.
    expect(result.ranked.map((s) => s.key)).toEqual(['X-A00', 'X-B00']);
  });

  it('respects topK and maxListed independently, and still counts everything', () => {
    const sections = ['A', 'B', 'C', 'D'].map((g, i) =>
      section({
        id: `X-${g}00`,
        meetings: i === 3 ? [{ type: 'tba' }] : [timed(i as 0 | 1 | 2, '10:00', '11:00')],
      }),
    );
    const c = simpleCourse('X', sections);
    const preferences = { goals: { fewerDays: true, compactDays: false } };
    const result = solve(problem({ courses: [c], preferences, topK: 2, maxListed: 3 }));
    expect(result.totalSchedules).toBe(4);
    expect(result.schedules.map((s) => s.number)).toEqual([1, 2, 3]);
    // The TBA section has no class day at all, so it ranks first even though it is not listed.
    expect(result.ranked.map((s) => s.number)).toEqual([4, 1]);
    expect(result.ranked[0]!.hasTba).toBe(true);
    expect(result.schedules.some((s) => s.hasTba)).toBe(false);
  });

  it('returns a partial result when the node budget is exhausted', () => {
    const many = Array.from({ length: 6 }, (_, c) =>
      course(`C${c}`, [
        {
          id: 'A',
          components: [
            {
              sections: Array.from({ length: 6 }, (_, s) =>
                section({
                  id: `C${c}-A0${s}`,
                  meetings: [timed(((c + s) % 5) as 0, `${8 + c}:00`, `${8 + c}:50`)],
                }),
              ),
            },
          ],
        },
      ]),
    );
    const full = solve(problem({ courses: many, maxListed: 10_000 }));
    expect(full.status).toBe('complete');
    const cut = solve(problem({ courses: many, maxListed: 10_000 }), { limits: { maxNodes: 3000 } });
    expect(cut.status).toBe('partial');
    expect(cut.totalSchedules).toBeGreaterThan(0);
    expect(cut.totalSchedules).toBeLessThan(full.totalSchedules);
    // What a partial search reports is a correctly numbered prefix of the complete list.
    expect(cut.schedules.map((s) => s.key)).toEqual(
      full.schedules.slice(0, cut.schedules.length).map((s) => s.key),
    );
  });

  it('handles a lab that is shared by every lecture group', () => {
    const lab = section({ id: 'X-Z01', kind: 'LAB', meetings: [timed(2, '13:00', '15:50')] });
    const shared = course('X', [
      {
        id: 'A',
        components: [
          { sections: [section({ id: 'X-A00', meetings: [timed(0, '10:00', '11:20')] })] },
          { kind: 'LAB', sections: [lab] },
        ],
      },
      {
        id: 'B',
        components: [
          { sections: [section({ id: 'X-B00', meetings: [timed(1, '10:00', '11:20')] })] },
          { kind: 'LAB', sections: [lab] },
        ],
      },
    ]);
    const result = solve(problem({ courses: [shared] }));
    expect(result.schedules.map((s) => [s.number, s.key])).toEqual([
      [1, 'X-A00|X-Z01'],
      [2, 'X-B00|X-Z01'],
    ]);
    // Removing the shared lab removes it from every group; preferring it satisfies every group.
    expect(solve(problem({ courses: [shared], constraints: { excludedSectionIds: ['X-Z01'] } })).status).toBe(
      'infeasible',
    );
    const preferred = solve(problem({ courses: [shared], preferences: { preferredSectionIds: ['X-Z01'] } }));
    expect(preferred.ranked.map((s) => s.measures.sectionMisses)).toEqual([0, 0]);
  });

  it('rejects duplicate course requests and invalid limits', () => {
    const c = simpleCourse('X', [section({ id: 'X-A00', meetings: [timed(0, '10:00', '11:00')] })]);
    expect(() => solve(problem({ courses: [c, c] }))).toThrow(/more than once/);
    expect(() => solve(problem({ courses: [c], topK: 0 }))).toThrow(RangeError);
    expect(() => solve(problem({ courses: [c], maxListed: 0 }))).toThrow(RangeError);
  });
});
