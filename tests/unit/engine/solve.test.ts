import { describe, expect, it } from 'vitest';
import { solve } from '@/engine';
import { DEFAULT_WEIGHTS } from '@/engine/scoring/constants';
import type { MetricWeights } from '@/engine/types';
import { course, instructor, problem, section, simpleCourse, timed } from '../../support/builders';

const zeroWeights = Object.fromEntries(
  Object.keys(DEFAULT_WEIGHTS).map((k) => [k, 0]),
) as unknown as MetricWeights;

describe('solve', () => {
  it('returns status empty for no courses', () => {
    const result = solve(problem({ courses: [] }));
    expect(result.status).toBe('empty');
    expect(result.schedules).toEqual([]);
  });

  it('finds the only conflict-free combination', () => {
    const a = simpleCourse('AAA1000', [
      section({ id: 'AAA1000-A00', meetings: [timed(0, '10:00', '11:20')] }),
      section({ id: 'AAA1000-B00', meetings: [timed(1, '10:00', '11:20')] }),
    ]);
    const b = simpleCourse('BBB1000', [
      section({ id: 'BBB1000-A00', meetings: [timed(0, '11:00', '12:20')] }),
    ]);
    const result = solve(problem({ courses: [a, b] }));
    expect(result.status).toBe('optimal');
    expect(result.schedules.map((s) => s.key)).toEqual(['AAA1000-B00|BBB1000-A00']);
  });

  it('reports infeasibility with the incompatible pair', () => {
    const a = simpleCourse('AAA1000', [
      section({ id: 'AAA1000-A00', meetings: [timed(0, '10:00', '11:20')] }),
    ]);
    const b = simpleCourse('BBB1000', [
      section({ id: 'BBB1000-A00', meetings: [timed(0, '11:00', '12:20')] }),
    ]);
    const result = solve(problem({ courses: [a, b] }));
    expect(result.status).toBe('infeasible');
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

  it('enforces the maximum number of waitlisted courses', () => {
    const wl = (code: string, day: 0 | 1) =>
      simpleCourse(code, [
        section({
          id: `${code}-A00`,
          meetings: [timed(day, '10:00', '11:20')],
          availability: { status: 'waitlist' },
        }),
      ]);
    const constraints = { availabilityMode: 'allow-waitlist' as const, maxWaitlistedCourses: 1 };
    const result = solve(problem({ courses: [wl('AAA1000', 0), wl('BBB1000', 1)], constraints }));
    expect(result.status).toBe('infeasible');
    expect(result.diagnostics.waitlistedOnlyCourses).toEqual(['AAA1000', 'BBB1000']);
  });

  it('ranks by preference and breaks ties by canonical key', () => {
    const early = section({ id: 'X-A00', meetings: [timed(0, '08:30', '09:50')] });
    const late = section({ id: 'X-B00', meetings: [timed(0, '13:00', '14:20')] });
    const sameAsLate = section({ id: 'X-C00', meetings: [timed(1, '13:00', '14:20')] });
    const result = solve(
      problem({
        courses: [simpleCourse('X', [early, sameAsLate, late])],
        preferences: { weights: { ...zeroWeights, earlyStart: 5 }, preferredStart: 10 * 60 },
      }),
    );
    expect(result.schedules.map((s) => s.key)).toEqual(['X-B00', 'X-C00', 'X-A00']);
    expect(result.schedules[0]!.score.score).toBe(100);
  });

  it('prefers highly rated instructors after Bayesian adjustment', () => {
    const oneReview = section({
      id: 'X-A00',
      meetings: [timed(0, '10:00', '11:00')],
      instructorIds: ['lucky'],
    });
    const established = section({
      id: 'X-B00',
      meetings: [timed(0, '10:00', '11:00')],
      instructorIds: ['solid'],
    });
    const result = solve(
      problem({
        courses: [simpleCourse('X', [oneReview, established])],
        instructors: { lucky: instructor('lucky', 5, 1), solid: instructor('solid', 4.5, 250) },
        preferences: { weights: { ...zeroWeights, rating: 10 } },
      }),
    );
    expect(result.schedules[0]!.key).toBe('X-B00');
  });

  it('respects topK and marks TBA schedules', () => {
    const sections = ['A', 'B', 'C', 'D'].map((g, i) =>
      section({
        id: `X-${g}00`,
        meetings: i === 3 ? [{ type: 'tba' }] : [timed(i as 0 | 1 | 2, '10:00', '11:00')],
      }),
    );
    const result = solve(problem({ courses: [simpleCourse('X', sections)], topK: 2 }));
    expect(result.schedules).toHaveLength(2);
    const all = solve(problem({ courses: [simpleCourse('X', sections)], topK: 10 }));
    expect(all.schedules.filter((s) => s.hasTba).map((s) => s.key)).toEqual(['X-D00']);
  });

  it('returns best-found or stopped when the node budget is exhausted', () => {
    const many = Array.from({ length: 6 }, (_, c) =>
      course(`C${c}`, [
        {
          id: 'A',
          components: [
            {
              sections: Array.from({ length: 6 }, (_, s) =>
                section({
                  id: `C${c}-A0${s}`,
                  meetings: [timed(((c + s) % 5) as 0, `${8 + s}:00`, `${8 + s}:50`)],
                }),
              ),
            },
          ],
        },
      ]),
    );
    const result = solve(problem({ courses: many, topK: 5 }), { limits: { maxNodes: 1 } });
    expect(['best-found', 'stopped']).toContain(result.status);
  });

  it('rejects duplicate course requests and invalid topK', () => {
    const c = simpleCourse('X', [section({ id: 'X-A00', meetings: [timed(0, '10:00', '11:00')] })]);
    expect(() => solve(problem({ courses: [c, c] }))).toThrow(/more than once/);
    expect(() => solve(problem({ courses: [c], topK: 0 }))).toThrow(RangeError);
  });
});
