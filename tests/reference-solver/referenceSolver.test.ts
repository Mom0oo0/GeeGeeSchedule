/**
 * Hand-computed fixtures for the oracle itself. Every expected value here comes from the docs and the arithmetic
 * in the comments, never from running either solver; a wrong oracle would make the differential tests worthless.
 * Times: 480 = 8:00, 510 = 8:30, 540 = 9:00, 600 = 10:00, 660 = 11:00, 720 = 12:00, 780 = 13:00, 840 = 14:00,
 * 1020 = 17:00, 1080 = 18:00. Days: 0 = Monday ... 6 = Sunday. The term runs 2026-09-02 to 2026-12-02.
 */
import { describe, expect, it } from 'vitest';
import type {
  AvailabilityMode,
  AvailabilityStatus,
  Course,
  RankMeasures,
  ScheduleProblem,
  WeekPattern,
} from '@/engine/types';
import {
  ASYNC,
  TBA,
  course,
  group,
  problem,
  section,
  simpleCourse,
  timed,
  type PreferenceOptions,
  type ProblemOptions,
  type SectionOptions,
} from './fixtures';
import type { Combination, CourseOption } from './enumerate';
import { MAX_REFERENCE_COMBINATIONS, referenceSolve, type ReferenceSchedule } from './referenceSolver';
import { findViolations, isValidCombination, type HardRuleId } from './validity';

const ZERO: RankMeasures = {
  days: 0,
  gapMinutes: 0,
  missed: 0,
  earlyStartDays: 0,
  lateEndDays: 0,
  daysOffBroken: 0,
  sectionMisses: 0,
};

/** Keys of the valid schedules, in canonical order. */
function keys(p: ScheduleProblem): string[] {
  return referenceSolve(p).valid.map((s) => s.key);
}

/** Schedule numbers in ranking order. */
function rankedNumbers(p: ScheduleProblem): number[] {
  return referenceSolve(p).ranked.map((s) => s.number);
}

function only(p: ScheduleProblem): ReferenceSchedule {
  const { valid } = referenceSolve(p);
  expect(valid).toHaveLength(1);
  return valid[0]!;
}

/** The first group with the first section of each component, written out by hand (not via the enumerator). */
function firstOption(c: Course): CourseOption {
  const first = c.sectionGroups[0]!;
  return { groupId: first.id, sections: first.components.map((component) => component.sections[0]!) };
}

/** Violations of the combination that takes the first option of every course. */
function violations(p: ScheduleProblem): HardRuleId[] {
  return findViolations(p, p.courses.map(firstOption));
}

/** Two single-section courses, X and Y. */
function pair(x: SectionOptions, y: SectionOptions, options: ProblemOptions = {}): ScheduleProblem {
  return problem([simpleCourse('XXX', section('X', x)), simpleCourse('YYY', section('Y', y))], options);
}

/** One single-section course. */
function single(options: SectionOptions, problemOptions: ProblemOptions = {}): ScheduleProblem {
  return problem([simpleCourse('XXX', section('X', options))], problemOptions);
}

const FIRST_HALF = { endDate: '2026-10-15' };
const SECOND_HALF = { startDate: '2026-10-16' };

describe('reference solver: meeting conflicts (H2)', () => {
  it('accepts back-to-back classes (half-open intervals)', () => {
    const p = pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(0, 600, 690)] });
    expect(violations(p)).toEqual([]);
    expect(keys(p)).toEqual(['X|Y']);
  });

  it('rejects a partial overlap', () => {
    const p = pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(0, 590, 690)] });
    expect(violations(p)).toEqual(['H2']);
    expect(keys(p)).toEqual([]);
  });

  it('rejects a one-minute overlap', () => {
    expect(violations(pair({ meetings: [timed(0, 510, 601)] }, { meetings: [timed(0, 600, 690)] }))).toEqual([
      'H2',
    ]);
  });

  it('rejects identical times and containment', () => {
    expect(violations(pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(0, 510, 600)] }))).toEqual([
      'H2',
    ]);
    expect(violations(pair({ meetings: [timed(0, 510, 690)] }, { meetings: [timed(0, 540, 570)] }))).toEqual([
      'H2',
    ]);
    expect(violations(pair({ meetings: [timed(0, 540, 570)] }, { meetings: [timed(0, 510, 690)] }))).toEqual([
      'H2',
    ]);
  });

  it('accepts the same times on different days', () => {
    expect(violations(pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(1, 510, 600)] }))).toEqual(
      [],
    );
  });

  // §3 condition 3: p1 == "every" || p2 == "every" || p1 == p2.
  const PATTERN_ROWS: readonly (readonly [WeekPattern, WeekPattern, boolean])[] = [
    ['every', 'every', true],
    ['every', 'odd', true],
    ['every', 'even', true],
    ['odd', 'every', true],
    ['odd', 'odd', true],
    ['odd', 'even', false],
    ['even', 'every', true],
    ['even', 'odd', false],
    ['even', 'even', true],
  ];
  it.each(PATTERN_ROWS)('week patterns %s and %s at the same time: conflict %s', (p1, p2, conflict) => {
    const p = pair(
      { meetings: [timed(2, 600, 690, { weekPattern: p1 })] },
      { meetings: [timed(2, 600, 690, { weekPattern: p2 })] },
    );
    expect(violations(p)).toEqual(conflict ? ['H2'] : []);
    expect(keys(p)).toEqual(conflict ? [] : ['X|Y']);
  });

  it('accepts non-overlapping date ranges and treats range bounds as inclusive', () => {
    const firstHalf = { meetings: [timed(0, 600, 690, { endDate: '2026-10-15' })] };
    expect(
      violations(pair(firstHalf, { meetings: [timed(0, 600, 690, { startDate: '2026-10-16' })] })),
    ).toEqual([]);
    // Both run on 2026-10-15.
    expect(
      violations(pair(firstHalf, { meetings: [timed(0, 600, 690, { startDate: '2026-10-15' })] })),
    ).toEqual(['H2']);
  });

  it('compares two fully dated ranges in either argument order', () => {
    const september = { meetings: [timed(0, 600, 690, { startDate: '2026-09-02', endDate: '2026-09-30' })] };
    const november = { meetings: [timed(0, 600, 690, { startDate: '2026-11-01', endDate: '2026-11-30' })] };
    const autumn = { meetings: [timed(0, 600, 690, { startDate: '2026-09-15', endDate: '2026-11-15' })] };
    expect(violations(pair(september, november))).toEqual([]);
    expect(violations(pair(november, september))).toEqual([]);
    expect(violations(pair(september, autumn))).toEqual(['H2']);
    expect(violations(pair(autumn, november))).toEqual(['H2']);
  });

  it('replaces missing dates with the term bounds', () => {
    const dateless = { meetings: [timed(0, 600, 690)] };
    // Y starts on the term's last day (2026-12-02); X has no end date, so it runs through that day too.
    expect(
      violations(pair(dateless, { meetings: [timed(0, 600, 690, { startDate: '2026-12-02' })] })),
    ).toEqual(['H2']);
    // Y ends on the term's first day (2026-09-02); X has no start date, so it starts that day.
    expect(violations(pair({ meetings: [timed(0, 600, 690, { endDate: '2026-09-02' })] }, dateless))).toEqual(
      ['H2'],
    );
    // Y starts the day after the term ends: s2 <= e1 is "2026-12-03" <= "2026-12-02", false.
    expect(
      violations(pair(dateless, { meetings: [timed(0, 600, 690, { startDate: '2026-12-03' })] })),
    ).toEqual([]);
  });

  it('rejects two overlapping meetings of the same section', () => {
    const p = single({ meetings: [timed(0, 510, 600), timed(0, 570, 660)] });
    expect(violations(p)).toEqual(['H2']);
    expect(keys(p)).toEqual([]);
  });

  it('accepts same-time meetings of one section when weeks or dates keep them apart', () => {
    expect(
      violations(
        single({
          meetings: [timed(0, 510, 600, { weekPattern: 'odd' }), timed(0, 510, 600, { weekPattern: 'even' })],
        }),
      ),
    ).toEqual([]);
    expect(
      violations(single({ meetings: [timed(0, 510, 600, FIRST_HALF), timed(0, 510, 600, SECOND_HALF)] })),
    ).toEqual([]);
  });

  it('rejects an option whose own lecture and lab conflict, keeping the compatible lab', () => {
    const lec = section('C-A00', { meetings: [timed(0, 510, 600)] });
    const badLab = section('C-A01', { kind: 'LAB', meetings: [timed(0, 570, 660)] });
    const goodLab = section('C-A02', { kind: 'LAB', meetings: [timed(0, 600, 690)] });
    const p = problem([course('CCC', [group('A', [[lec], [badLab, goodLab]])])]);
    expect(violations(p)).toEqual(['H2']);
    expect(keys(p)).toEqual(['C-A00|C-A02']);
  });

  it('finds a conflict between the first and the last of three courses', () => {
    const p = problem([
      simpleCourse('XXX', section('X', { meetings: [timed(0, 510, 600)] })),
      simpleCourse('YYY', section('Y', { meetings: [timed(1, 510, 600)] })),
      simpleCourse('ZZZ', section('Z', { meetings: [timed(3, 510, 600), timed(0, 590, 650)] })),
    ]);
    expect(violations(p)).toEqual(['H2']);
  });

  it('never puts tba or async meetings in the conflict relation', () => {
    expect(violations(pair({ meetings: [TBA, ASYNC] }, { meetings: [TBA, ASYNC] }))).toEqual([]);
    expect(violations(pair({ meetings: [TBA] }, { meetings: [timed(0, 0, 1440)] }))).toEqual([]);
    expect(violations(single({ meetings: [TBA, TBA, ASYNC, ASYNC] }))).toEqual([]);
  });

  it('still checks the timed meetings of a section that also has a tba meeting', () => {
    expect(
      violations(pair({ meetings: [TBA, timed(0, 510, 600)] }, { meetings: [timed(0, 540, 630), ASYNC] })),
    ).toEqual(['H2']);
  });
});

describe('reference solver: structure (H1) and problem shape', () => {
  it('never mixes components from different groups (linked components)', () => {
    const c = course('CCC', [
      group('A', [
        [section('C-A00')],
        [
          section('C-A01', { kind: 'LAB', meetings: [timed(1, 510, 600)] }),
          section('C-A02', { kind: 'LAB', meetings: [timed(2, 510, 600)] }),
        ],
      ]),
      group('B', [
        [section('C-B00', { meetings: [timed(3, 510, 600)] })],
        [section('C-B01', { kind: 'LAB', meetings: [timed(4, 510, 600)] })],
      ]),
    ]);
    const result = referenceSolve(problem([c]));
    // Options: A00+A01, A00+A02, B00+B01. A00+B01 is never formed.
    expect(result.totalCombinations).toBe(3);
    expect(result.valid.map((s) => s.key)).toEqual(['C-A00|C-A01', 'C-A00|C-A02', 'C-B00|C-B01']);
  });

  it('multiplies options across courses and counts the unfiltered product', () => {
    const aaa = simpleCourse(
      'AAA',
      section('A-1', { meetings: [timed(0, 510, 600)] }),
      section('A-2', { meetings: [timed(1, 510, 600)] }),
      section('A-3', { meetings: [timed(2, 510, 600)] }),
    );
    const bbb = simpleCourse(
      'BBB',
      section('B-1', { meetings: [timed(3, 510, 600)] }),
      section('B-2', { meetings: [timed(0, 510, 600)] }),
    );
    // 3 × 2 = 6 combinations; A-1 with B-2 conflicts, and excluding A-3 removes two more.
    const result = referenceSolve(problem([aaa, bbb], { constraints: { excludedSectionIds: ['A-3'] } }));
    expect(result.totalCombinations).toBe(6);
    expect(result.valid.map((s) => s.key)).toEqual(['A-1|B-1', 'A-2|B-1', 'A-2|B-2']);
  });

  it('reports no schedule when every combination is invalid', () => {
    const result = referenceSolve(pair({}, {}));
    expect(result.totalCombinations).toBe(1);
    expect(result.valid).toEqual([]);
    expect(result.ranked).toEqual([]);
  });

  it('returns zero schedules (not one empty schedule) for an empty course list', () => {
    expect(referenceSolve(problem([]))).toEqual({
      valid: [],
      ranked: [],
      rankingActive: false,
      totalCombinations: 0,
    });
  });

  it('keeps an empty course list empty when ranking is active', () => {
    expect(referenceSolve(problem([], { preferences: { goals: { fewerDays: true } } }))).toEqual({
      valid: [],
      ranked: [],
      rankingActive: true,
      totalCombinations: 0,
    });
  });

  it('throws on a duplicated course code', () => {
    const a1 = simpleCourse('AAA', section('A-1', { meetings: [timed(0, 510, 600)] }));
    const b1 = simpleCourse('BBB', section('B-1', { meetings: [timed(1, 510, 600)] }));
    const a2 = simpleCourse('AAA', section('A-2', { meetings: [timed(2, 510, 600)] }));
    expect(() => referenceSolve(problem([a1, a1]))).toThrow(/AAA/);
    expect(() => referenceSolve(problem([a1, b1, a2]))).toThrow(/AAA/);
    expect(() => referenceSolve(problem([a1, b1]))).not.toThrow();
  });

  it('refuses problems above the brute-force limit', () => {
    // 8^6 = 262144 > 200000.
    const courses = Array.from({ length: 6 }, (_, c) =>
      simpleCourse(`C${c}`, ...Array.from({ length: 8 }, (_, s) => section(`C${c}-${s}`))),
    );
    expect(() => referenceSolve(problem(courses))).toThrow(/exceeds the limit/);
  });

  it('accepts a problem of exactly the brute-force limit', () => {
    // 8 × 8 × 5^5 = 64 × 3125 = 200000. Every section meets Monday 8:30, so nothing is valid.
    expect(MAX_REFERENCE_COMBINATIONS).toBe(200_000);
    const sizes = [8, 8, 5, 5, 5, 5, 5];
    const courses = sizes.map((size, c) =>
      simpleCourse(`C${c}`, ...Array.from({ length: size }, (_, s) => section(`C${c}-${s}`))),
    );
    const result = referenceSolve(problem(courses));
    expect(result.totalCombinations).toBe(200_000);
    expect(result.valid).toEqual([]);
  });

  it('ignores topK and maxListed', () => {
    const c = simpleCourse('CCC', section('C-1'), section('C-2'), section('C-3'));
    const result = referenceSolve(
      problem([c], { topK: 1, maxListed: 1, preferences: { goals: { fewerDays: true } } }),
    );
    expect(result.valid.map((s) => s.number)).toEqual([1, 2, 3]);
    expect(result.ranked.map((s) => s.number)).toEqual([1, 2, 3]);
  });

  describe('findViolations on hand-built combinations', () => {
    const lecA = section('C-A00', { meetings: [timed(0, 510, 600)] });
    const labA = section('C-A01', { kind: 'LAB', meetings: [timed(1, 510, 600)] });
    const lecB = section('C-B00', { meetings: [timed(2, 510, 600)] });
    const labB = section('C-B01', { kind: 'LAB', meetings: [timed(3, 510, 600)] });
    const d1 = section('D-1', { meetings: [timed(4, 510, 600)] });
    const ccc = course('CCC', [group('A', [[lecA], [labA]]), group('B', [[lecB], [labB]])]);
    const ddd = simpleCourse('DDD', d1);
    const p = problem([ccc, ddd]);
    const cOption: CourseOption = { groupId: 'A', sections: [lecA, labA] };
    const dOption: CourseOption = { groupId: 'A', sections: [d1] };

    it('accepts one well-formed option per course', () => {
      expect(findViolations(p, [cOption, dOption])).toEqual([]);
      expect(findViolations(p, [{ groupId: 'B', sections: [lecB, labB] }, dOption])).toEqual([]);
      expect(findViolations(p, [{ ...cOption, course: ccc }, dOption])).toEqual([]);
      expect(isValidCombination(p, [cOption, dOption])).toBe(true);
    });

    const MALFORMED: readonly (readonly [string, Combination])[] = [
      ['a course without an option', [cOption]],
      ['options in the wrong course order', [dOption, cOption]],
      ['a lecture and a lab from different groups', [{ groupId: 'A', sections: [lecA, labB] }, dOption]],
      ['a missing component', [{ groupId: 'A', sections: [lecA] }, dOption]],
      ['sections out of component order', [{ groupId: 'A', sections: [labA, lecA] }, dOption]],
      ['a group label that does not match the sections', [{ groupId: 'B', sections: [lecA, labA] }, dOption]],
      ['an unknown group', [{ groupId: 'Q', sections: [lecA, labA] }, dOption]],
      ['an option tagged with another course', [{ ...cOption, course: ddd }, dOption]],
    ];
    it.each(MALFORMED)('reports H1 for %s', (_label, combination) => {
      expect(findViolations(p, combination)).toEqual(['H1']);
      expect(isValidCombination(p, combination)).toBe(false);
    });
  });
});

describe('reference solver: cancelled and excluded sections (H3, H4)', () => {
  it('H3 rejects a cancelled section in both modes', () => {
    for (const availabilityMode of ['open-only', 'include-full'] as const) {
      const p = single({ availability: { status: 'cancelled' } }, { constraints: { availabilityMode } });
      // The §5.1 table also makes a cancelled section inadmissible, so H9 is reported with H3.
      expect(violations(p)).toEqual(['H3', 'H9']);
      expect(keys(p)).toEqual([]);
    }
  });

  it('H3 removes only the options that contain the cancelled section', () => {
    const lec = section('C-A00', { meetings: [timed(0, 510, 600)] });
    const cancelledLab = section('C-A01', {
      kind: 'LAB',
      meetings: [timed(1, 510, 600)],
      availability: { status: 'cancelled' },
    });
    const lab = section('C-A02', { kind: 'LAB', meetings: [timed(2, 510, 600)] });
    expect(keys(problem([course('CCC', [group('A', [[lec], [cancelledLab, lab]])])]))).toEqual([
      'C-A00|C-A02',
    ]);
  });

  it('H4 removes excluded alternatives', () => {
    const c = simpleCourse('CCC', section('C-1'), section('C-2'), section('C-3'));
    expect(keys(problem([c]))).toEqual(['C-1', 'C-2', 'C-3']);
    expect(keys(problem([c], { constraints: { excludedSectionIds: ['C-1', 'C-3'] } }))).toEqual(['C-2']);
    expect(keys(problem([c], { constraints: { excludedSectionIds: ['C-3', 'C-2', 'C-1'] } }))).toEqual([]);
    expect(violations(problem([c], { constraints: { excludedSectionIds: ['C-1'] } }))).toEqual(['H4']);
    expect(violations(problem([c], { constraints: { excludedSectionIds: ['C-2'] } }))).toEqual([]);
  });

  it('H4 ignores IDs that belong to no requested course', () => {
    const c = simpleCourse('CCC', section('C-1'), section('C-2'));
    expect(keys(problem([c], { constraints: { excludedSectionIds: ['OTHER-1', 'C'] } }))).toEqual([
      'C-1',
      'C-2',
    ]);
  });

  it('H4 on one component removes every option that contains the section, and nothing else', () => {
    const c = course('CCC', [
      group('A', [
        [section('C-A00', { meetings: [timed(0, 510, 600)] })],
        [
          section('C-A01', { kind: 'LAB', meetings: [timed(1, 510, 600)] }),
          section('C-A02', { kind: 'LAB', meetings: [timed(2, 510, 600)] }),
        ],
      ]),
      group('B', [
        [section('C-B00', { meetings: [timed(3, 510, 600)] })],
        [section('C-B01', { kind: 'LAB', meetings: [timed(4, 510, 600)] })],
      ]),
    ]);
    expect(keys(problem([c], { constraints: { excludedSectionIds: ['C-A01'] } }))).toEqual([
      'C-A00|C-A02',
      'C-B00|C-B01',
    ]);
    // The only lecture of group A: the whole group goes.
    expect(keys(problem([c], { constraints: { excludedSectionIds: ['C-A00'] } }))).toEqual(['C-B00|C-B01']);
  });
});

describe('reference solver: time constraints (H5–H8)', () => {
  // Monday 10:00–11:00 is blocked.
  const blocked: ProblemOptions = { constraints: { blockedTimes: [{ day: 0, start: 600, end: 660 }] } };

  it('H5 accepts meetings that touch the block or fall on another day', () => {
    expect(violations(single({ meetings: [timed(0, 540, 600)] }, blocked))).toEqual([]);
    expect(violations(single({ meetings: [timed(0, 660, 720)] }, blocked))).toEqual([]);
    expect(violations(single({ meetings: [timed(1, 600, 660)] }, blocked))).toEqual([]);
  });

  it('H5 rejects any overlap with the block', () => {
    expect(violations(single({ meetings: [timed(0, 590, 620)] }, blocked))).toEqual(['H5']);
    expect(violations(single({ meetings: [timed(0, 540, 601)] }, blocked))).toEqual(['H5']);
    expect(violations(single({ meetings: [timed(0, 659, 720)] }, blocked))).toEqual(['H5']);
    expect(violations(single({ meetings: [timed(0, 600, 660)] }, blocked))).toEqual(['H5']);
    expect(violations(single({ meetings: [timed(0, 540, 720)] }, blocked))).toEqual(['H5']);
    expect(violations(single({ meetings: [timed(0, 610, 650)] }, blocked))).toEqual(['H5']);
  });

  it('H5 ignores week pattern and dates, because blocked times are weekly', () => {
    expect(
      violations(
        single({ meetings: [timed(0, 650, 700, { weekPattern: 'odd', endDate: '2026-09-20' })] }, blocked),
      ),
    ).toEqual(['H5']);
    expect(violations(single({ meetings: [timed(0, 650, 700, { weekPattern: 'even' })] }, blocked))).toEqual([
      'H5',
    ]);
  });

  it('H5 checks every meeting against every block, and never tba or async meetings', () => {
    const twoBlocks: ProblemOptions = {
      constraints: {
        blockedTimes: [
          { day: 0, start: 600, end: 660 },
          { day: 3, start: 900, end: 960 },
        ],
      },
    };
    expect(violations(single({ meetings: [timed(1, 600, 660), timed(3, 950, 1000)] }, twoBlocks))).toEqual([
      'H5',
    ]);
    expect(violations(single({ meetings: [timed(3, 600, 660), timed(0, 900, 960)] }, twoBlocks))).toEqual([]);
    expect(violations(single({ meetings: [TBA, ASYNC] }, twoBlocks))).toEqual([]);
  });

  it('H5 keeps the alternatives that avoid the block', () => {
    const c = simpleCourse(
      'CCC',
      section('C-1', { meetings: [timed(0, 630, 690)] }),
      section('C-2', { meetings: [timed(0, 660, 720)] }),
      section('C-3', { meetings: [timed(2, 630, 690)] }),
    );
    expect(keys(problem([c], blocked))).toEqual(['C-2', 'C-3']);
  });

  it('H6 rejects any timed meeting on a required day off, whatever the delivery, weeks or dates', () => {
    const fridayOff: ProblemOptions = { constraints: { requiredDaysOff: [4] } };
    expect(violations(single({ meetings: [timed(4, 600, 690)] }, fridayOff))).toEqual(['H6']);
    expect(violations(single({ delivery: 'online', meetings: [timed(4, 600, 690)] }, fridayOff))).toEqual([
      'H6',
    ]);
    expect(
      violations(single({ meetings: [timed(4, 600, 690, { weekPattern: 'even' })] }, fridayOff)),
    ).toEqual(['H6']);
    expect(violations(single({ meetings: [timed(4, 600, 690, FIRST_HALF)] }, fridayOff))).toEqual(['H6']);
    expect(violations(single({ meetings: [timed(0, 600, 690), timed(4, 600, 690)] }, fridayOff))).toEqual([
      'H6',
    ]);
  });

  it('H6 leaves other days, async and tba meetings alone', () => {
    const fridayOff: ProblemOptions = { constraints: { requiredDaysOff: [4] } };
    expect(violations(single({ meetings: [timed(3, 600, 690)] }, fridayOff))).toEqual([]);
    expect(violations(single({ delivery: 'online', meetings: [ASYNC, TBA] }, fridayOff))).toEqual([]);
  });

  it('H6 handles several and repeated days', () => {
    const daysOff: ProblemOptions = { constraints: { requiredDaysOff: [0, 4, 4] } };
    const c = simpleCourse(
      'CCC',
      section('C-1', { meetings: [timed(0, 600, 690)] }),
      section('C-2', { meetings: [timed(2, 600, 690)] }),
      section('C-3', { meetings: [timed(4, 600, 690)] }),
      section('C-4', { meetings: [timed(6, 600, 690)] }),
    );
    expect(keys(problem([c], daysOff))).toEqual(['C-2', 'C-4']);
  });

  it('H7 earliest start is an inclusive bound on every timed meeting', () => {
    const from9: ProblemOptions = { constraints: { earliestStart: 540 } };
    expect(violations(single({ meetings: [timed(0, 540, 600)] }, from9))).toEqual([]);
    expect(violations(single({ meetings: [timed(0, 539, 600)] }, from9))).toEqual(['H7']);
    expect(violations(single({ meetings: [timed(0, 600, 660), timed(3, 480, 540)] }, from9))).toEqual(['H7']);
    expect(violations(single({ meetings: [timed(0, 480, 540, { weekPattern: 'odd' })] }, from9))).toEqual([
      'H7',
    ]);
    expect(violations(single({ meetings: [TBA, ASYNC] }, from9))).toEqual([]);
  });

  it('H8 latest end is an inclusive bound on every timed meeting', () => {
    const until18: ProblemOptions = { constraints: { latestEnd: 1080 } };
    expect(violations(single({ meetings: [timed(0, 1000, 1080)] }, until18))).toEqual([]);
    expect(violations(single({ meetings: [timed(0, 1000, 1081)] }, until18))).toEqual(['H8']);
    expect(violations(single({ meetings: [timed(0, 600, 660), timed(3, 1050, 1140)] }, until18))).toEqual([
      'H8',
    ]);
    expect(violations(single({ meetings: [TBA, ASYNC] }, until18))).toEqual([]);
  });

  it('H7 and H8 are off when null', () => {
    const p = single({ meetings: [timed(0, 0, 60), timed(1, 1380, 1440)] });
    expect(violations(p)).toEqual([]);
    expect(keys(p)).toEqual(['X']);
  });

  it('H7 and H8 together keep only the sections inside the window', () => {
    const c = simpleCourse(
      'CCC',
      section('C-1', { meetings: [timed(0, 530, 600)] }),
      section('C-2', { meetings: [timed(0, 540, 1080)] }),
      section('C-3', { meetings: [timed(0, 1000, 1090)] }),
      section('C-4', { meetings: [timed(0, 600, 660)] }),
    );
    expect(keys(problem([c], { constraints: { earliestStart: 540, latestEnd: 1080 } }))).toEqual([
      'C-2',
      'C-4',
    ]);
  });

  it('reports every violated rule, in rule order', () => {
    // X: Monday 8:00–20:00, closed and excluded. Y: Monday 9:00–10:00, cancelled.
    const p = pair(
      { meetings: [timed(0, 480, 1200)], availability: { status: 'closed' } },
      { meetings: [timed(0, 540, 600)], availability: { status: 'cancelled' } },
      {
        constraints: {
          excludedSectionIds: ['X'],
          blockedTimes: [{ day: 0, start: 600, end: 660 }],
          requiredDaysOff: [0],
          earliestStart: 510,
          latestEnd: 1080,
          availabilityMode: 'open-only',
        },
      },
    );
    expect(violations(p)).toEqual(['H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9']);
    expect(keys(p)).toEqual([]);
  });
});

describe('reference solver: availability (H9)', () => {
  // scheduling-semantics.md §5.1, transcribed by hand, one line per row of the document's table:
  //   open yes/yes, waitlist no/yes, closed no/yes, unknown yes/yes, cancelled no (H3)/no (H3).
  const TABLE: Record<AvailabilityStatus, Record<AvailabilityMode, boolean>> = {
    open: { 'open-only': true, 'include-full': true },
    waitlist: { 'open-only': false, 'include-full': true },
    closed: { 'open-only': false, 'include-full': true },
    unknown: { 'open-only': true, 'include-full': true },
    cancelled: { 'open-only': false, 'include-full': false },
  };
  const rows = (Object.keys(TABLE) as AvailabilityStatus[]).flatMap((status) =>
    (['open-only', 'include-full'] as const).map((mode) => ({
      status,
      mode,
      admissible: TABLE[status][mode],
    })),
  );

  it('covers every cell of the table', () => {
    expect(rows).toHaveLength(10);
  });

  it.each(rows)('$status in $mode → admissible $admissible', ({ status, mode, admissible }) => {
    const p = single({ availability: { status } }, { constraints: { availabilityMode: mode } });
    expect(keys(p)).toEqual(admissible ? ['X'] : []);
    const expected: HardRuleId[] = admissible ? [] : status === 'cancelled' ? ['H3', 'H9'] : ['H9'];
    expect(violations(p)).toEqual(expected);
  });

  it('never derives the status from the counts', () => {
    const openOnly: ProblemOptions = { constraints: { availabilityMode: 'open-only' } };
    // "open" with no seat left is still open; "closed" with free seats is still closed.
    expect(
      violations(single({ availability: { status: 'open', capacity: 50, enrolled: 50 } }, openOnly)),
    ).toEqual([]);
    expect(
      violations(single({ availability: { status: 'closed', capacity: 50, enrolled: 0 } }, openOnly)),
    ).toEqual(['H9']);
    expect(
      violations(
        single({ availability: { status: 'waitlist', waitlistCapacity: 10, waitlistSize: 0 } }, openOnly),
      ),
    ).toEqual(['H9']);
    expect(
      violations(single({ availability: { status: 'waitlist', waitlistCapacity: 10, waitlistSize: 10 } })),
    ).toEqual([]);
    // In the default include-full mode a closed section is admissible, with or without free seats.
    expect(violations(single({ availability: { status: 'closed', capacity: 50, enrolled: 50 } }))).toEqual(
      [],
    );
    expect(violations(single({ availability: { status: 'closed', capacity: 50, enrolled: 0 } }))).toEqual([]);
    expect(
      violations(single({ availability: { status: 'unknown', capacity: null, enrolled: null } }, openOnly)),
    ).toEqual([]);
  });

  it('filters the alternatives of a course by mode', () => {
    const c = simpleCourse(
      'CCC',
      section('C-wl', { availability: { status: 'waitlist' } }),
      section('C-open'),
      section('C-closed', { availability: { status: 'closed' } }),
      section('C-unknown', { availability: { status: 'unknown' } }),
      section('C-gone', { availability: { status: 'cancelled' } }),
    );
    expect(keys(problem([c], { constraints: { availabilityMode: 'open-only' } }))).toEqual([
      'C-open',
      'C-unknown',
    ]);
    // include-full keeps the waitlisted and the closed section; only the cancelled one goes (H3).
    expect(keys(problem([c], { constraints: { availabilityMode: 'include-full' } }))).toEqual([
      'C-wl',
      'C-open',
      'C-closed',
      'C-unknown',
    ]);
  });

  it('rejects an option when any one of its sections is inadmissible', () => {
    const lec = section('C-A00', { meetings: [timed(0, 510, 600)] });
    const waitlistLab = section('C-A01', {
      kind: 'LAB',
      meetings: [timed(1, 510, 600)],
      availability: { status: 'waitlist' },
    });
    const openLab = section('C-A02', { kind: 'LAB', meetings: [timed(2, 510, 600)] });
    const c = course('CCC', [group('A', [[lec], [waitlistLab, openLab]])]);
    expect(keys(problem([c], { constraints: { availabilityMode: 'open-only' } }))).toEqual(['C-A00|C-A02']);
    expect(keys(problem([c]))).toEqual(['C-A00|C-A01', 'C-A00|C-A02']);
  });
});

describe('reference solver: tba and async meetings', () => {
  it('keeps a schedule with a tba meeting valid and flags it', () => {
    const s = only(single({ meetings: [TBA] }));
    expect(s.hasTba).toBe(true);
    expect(s.measures).toEqual(ZERO);
  });

  it('does not flag async or timed-only sections', () => {
    expect(only(single({ meetings: [ASYNC] })).hasTba).toBe(false);
    expect(only(single({ meetings: [timed(0, 510, 600)] })).hasTba).toBe(false);
    expect(only(single({ meetings: [ASYNC, timed(0, 510, 600)] })).hasTba).toBe(false);
  });

  it('flags a schedule when any one chosen section has a tba meeting among others', () => {
    const p = pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(1, 510, 600), ASYNC, TBA] });
    expect(only(p).hasTba).toBe(true);
  });

  it('flags per schedule, not per problem', () => {
    const c = simpleCourse('CCC', section('C-1', { meetings: [TBA] }), section('C-2', { meetings: [ASYNC] }));
    expect(referenceSolve(problem([c])).valid.map((s) => [s.key, s.hasTba])).toEqual([
      ['C-1', true],
      ['C-2', false],
    ]);
  });

  it('lets tba and async sections sit beside a full timetable and under every time constraint', () => {
    const p = pair(
      { meetings: [TBA, ASYNC] },
      { meetings: [timed(1, 600, 660)] },
      {
        constraints: {
          blockedTimes: [{ day: 0, start: 0, end: 1440 }],
          requiredDaysOff: [0, 2, 3, 4, 5, 6],
          earliestStart: 600,
          latestEnd: 660,
        },
      },
    );
    expect(keys(p)).toEqual(['X|Y']);
  });
});

describe('reference solver: canonical order and schedule numbers', () => {
  /*
   * Fixture N. Data order is deliberately not alphabetical.
   *   ZZZ  group "B" (index 0): one component [Z-B2, Z-B1]
   *        group "A" (index 1): components [Z-A0] and [Z-A9, Z-A3]
   *   AAA  group "A": one component [A-2, A-1]
   * Position vectors of ZZZ's options: (0,0) Z-B2; (0,1) Z-B1; (1,0,0) Z-A0+Z-A9; (1,0,1) Z-A0+Z-A3.
   * Position vectors of AAA's options: (0,0) A-2; (0,1) A-1.
   */
  function fixtureN(a2Day: 3 | 1 = 3): { zzz: Course; aaa: Course } {
    const zzz = course('ZZZ', [
      group('B', [
        [
          section('Z-B2', { meetings: [timed(0, 510, 600)] }),
          section('Z-B1', { meetings: [timed(0, 600, 690)] }),
        ],
      ]),
      group('A', [
        [section('Z-A0', { meetings: [timed(1, 510, 600)] })],
        [
          section('Z-A9', { kind: 'LAB', meetings: [timed(1, 600, 690)] }),
          section('Z-A3', { kind: 'LAB', meetings: [timed(2, 510, 600)] }),
        ],
      ]),
    ]);
    const aaa = simpleCourse(
      'AAA',
      // On day 1 (Tuesday) this collides with Z-A9.
      section('A-2', { meetings: [timed(a2Day, 600, 690)] }),
      section('A-1', { meetings: [timed(4, 510, 600)] }),
    );
    return { zzz, aaa };
  }

  // The eight schedules of [ZZZ, AAA] in position order, written as canonical keys.
  const N_ORDER = [
    'A-2|Z-B2', // (0,0, 0,0)
    'A-1|Z-B2', // (0,0, 0,1)
    'A-2|Z-B1', // (0,1, 0,0)
    'A-1|Z-B1', // (0,1, 0,1)
    'A-2|Z-A0|Z-A9', // (1,0,0, 0,0)
    'A-1|Z-A0|Z-A9', // (1,0,0, 0,1)
    'A-2|Z-A0|Z-A3', // (1,0,1, 0,0)
    'A-1|Z-A0|Z-A3', // (1,0,1, 0,1)
  ];

  it('orders by position in the data, not by section ID or key', () => {
    const { zzz, aaa } = fixtureN();
    const result = referenceSolve(problem([zzz, aaa]));
    expect(result.totalCombinations).toBe(8);
    expect(result.valid.map((s) => s.key)).toEqual(N_ORDER);
    expect(result.valid.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('takes courses in problem order: the last course varies fastest', () => {
    const { zzz, aaa } = fixtureN();
    expect(keys(problem([aaa, zzz]))).toEqual([
      'A-2|Z-B2', // (0,0, 0,0)
      'A-2|Z-B1', // (0,0, 0,1)
      'A-2|Z-A0|Z-A9', // (0,0, 1,0,0)
      'A-2|Z-A0|Z-A3', // (0,0, 1,0,1)
      'A-1|Z-B2', // (0,1, 0,0)
      'A-1|Z-B1', // (0,1, 0,1)
      'A-1|Z-A0|Z-A9', // (0,1, 1,0,0)
      'A-1|Z-A0|Z-A3', // (0,1, 1,0,1)
    ]);
  });

  it('gives invalid schedules no number and closes the gap (excluded section)', () => {
    const { zzz, aaa } = fixtureN();
    const result = referenceSolve(problem([zzz, aaa], { constraints: { excludedSectionIds: ['Z-B1'] } }));
    // Schedules 3 and 4 of the unconstrained problem disappear; the rest keep their relative order.
    expect(result.valid.map((s) => [s.number, s.key])).toEqual([
      [1, N_ORDER[0]],
      [2, N_ORDER[1]],
      [3, N_ORDER[4]],
      [4, N_ORDER[5]],
      [5, N_ORDER[6]],
      [6, N_ORDER[7]],
    ]);
  });

  it('gives invalid schedules no number and closes the gap (conflict)', () => {
    const { zzz, aaa } = fixtureN(1);
    // A-2 now collides with Z-A9, so only "A-2|Z-A0|Z-A9" (schedule 5 before) is invalid.
    expect(referenceSolve(problem([zzz, aaa])).valid.map((s) => [s.number, s.key])).toEqual([
      [1, N_ORDER[0]],
      [2, N_ORDER[1]],
      [3, N_ORDER[2]],
      [4, N_ORDER[3]],
      [5, N_ORDER[5]],
      [6, N_ORDER[6]],
      [7, N_ORDER[7]],
    ]);
  });

  it('uses indices in the full data: removing the first section of a component reorders nothing', () => {
    const { zzz, aaa } = fixtureN();
    // Without Z-B2 and A-2 the survivors are the old schedules 4, 6 and 8.
    expect(keys(problem([zzz, aaa], { constraints: { excludedSectionIds: ['Z-B2', 'A-2'] } }))).toEqual([
      N_ORDER[3],
      N_ORDER[5],
      N_ORDER[7],
    ]);
  });

  it('varies the first component slowest within a group', () => {
    const c = course('CCC', [
      group('A', [
        [
          section('C-L2', { meetings: [timed(0, 510, 600)] }),
          section('C-L1', { meetings: [timed(1, 510, 600)] }),
        ],
        [
          section('C-B2', { kind: 'LAB', meetings: [timed(2, 510, 600)] }),
          section('C-B1', { kind: 'LAB', meetings: [timed(3, 510, 600)] }),
        ],
        [
          section('C-T2', { kind: 'TUT', meetings: [timed(4, 510, 600)] }),
          section('C-T1', { kind: 'TUT', meetings: [timed(5, 510, 600)] }),
        ],
      ]),
    ]);
    expect(keys(problem([c]))).toEqual([
      'C-B2|C-L2|C-T2', // (0, 0,0,0)
      'C-B2|C-L2|C-T1', // (0, 0,0,1)
      'C-B1|C-L2|C-T2', // (0, 0,1,0)
      'C-B1|C-L2|C-T1', // (0, 0,1,1)
      'C-B2|C-L1|C-T2', // (0, 1,0,0)
      'C-B2|C-L1|C-T1', // (0, 1,0,1)
      'C-B1|C-L1|C-T2', // (0, 1,1,0)
      'C-B1|C-L1|C-T1', // (0, 1,1,1)
    ]);
  });

  it('does not let ranking change the numbers or the canonical list', () => {
    const { zzz, aaa } = fixtureN();
    const result = referenceSolve(
      problem([zzz, aaa], { preferences: { goals: { fewerDays: true, compactDays: true } } }),
    );
    expect(result.valid.map((s) => s.key)).toEqual(N_ORDER);
    expect(result.valid.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('builds the key and sectionIds in UTF-16 code unit order, not locale or numeric order', () => {
    const p = problem([
      simpleCourse('C1', section('b-1', { meetings: [timed(0, 510, 600)] })),
      simpleCourse('C2', section('É-1', { meetings: [timed(1, 510, 600)] })),
      simpleCourse('C3', section('9', { meetings: [timed(2, 510, 600)] })),
      simpleCourse('C4', section('B-1', { meetings: [timed(3, 510, 600)] })),
      simpleCourse('C5', section('10', { meetings: [timed(4, 510, 600)] })),
      simpleCourse('C6', section('z-1', { meetings: [timed(5, 510, 600)] })),
    ]);
    // "1" (0x31) < "9" (0x39) < "B" (0x42) < "b" (0x62) < "z" (0x7A) < "É" (0xC9).
    const s = only(p);
    expect(s.sectionIds).toEqual(['10', '9', 'B-1', 'b-1', 'z-1', 'É-1']);
    expect(s.key).toBe('10|9|B-1|b-1|z-1|É-1');
    expect(s.number).toBe(1);
  });
});

describe('reference solver: measures', () => {
  describe('days', () => {
    it('counts a weekly class twice, once per week of the cycle', () => {
      // Week A: Mon, Wed. Week B: Mon, Wed. 2 + 2.
      expect(only(single({ meetings: [timed(0, 540, 600), timed(2, 540, 600)] })).measures).toEqual({
        ...ZERO,
        days: 4,
      });
    });

    it('counts a day once however many meetings it has', () => {
      // Monday only, back to back: 1 + 1, no gap.
      expect(only(single({ meetings: [timed(0, 540, 600), timed(0, 600, 660)] })).measures).toEqual({
        ...ZERO,
        days: 2,
      });
    });

    it('counts an alternating class in its own week only', () => {
      expect(only(single({ meetings: [timed(0, 540, 600, { weekPattern: 'odd' })] })).measures.days).toBe(1);
      expect(only(single({ meetings: [timed(0, 540, 600, { weekPattern: 'even' })] })).measures.days).toBe(1);
    });

    it('adds week A and week B', () => {
      // X: Mon every. Y: Tue odd, Thu even. Week A: Mon, Tue. Week B: Mon, Thu. 2 + 2.
      const p = pair(
        { meetings: [timed(0, 540, 600)] },
        {
          meetings: [timed(1, 540, 600, { weekPattern: 'odd' }), timed(3, 540, 600, { weekPattern: 'even' })],
        },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 4 });
      // X: Mon every. Y: Tue odd only. Week A: Mon, Tue. Week B: Mon. 2 + 1.
      const q = pair(
        { meetings: [timed(0, 540, 600)] },
        { meetings: [timed(1, 540, 600, { weekPattern: 'odd' })] },
      );
      expect(only(q).measures).toEqual({ ...ZERO, days: 3 });
    });

    it('ignores date ranges: a half-term class counts in both weeks', () => {
      expect(only(single({ meetings: [timed(0, 540, 600, FIRST_HALF)] })).measures.days).toBe(2);
    });

    it('counts online classes and weekend days, and ignores tba and async meetings', () => {
      // Sat and Sun, online: 2 + 2.
      const p = single({
        delivery: 'online',
        meetings: [timed(5, 540, 600), timed(6, 540, 600), TBA, ASYNC],
      });
      expect(only(p).measures).toEqual({ ...ZERO, days: 4 });
    });
  });

  describe('gapMinutes', () => {
    it('is zero for a single meeting and for back-to-back meetings', () => {
      expect(only(single({ meetings: [timed(0, 540, 600)] })).measures.gapMinutes).toBe(0);
      expect(
        only(pair({ meetings: [timed(0, 540, 600)] }, { meetings: [timed(0, 600, 660)] })).measures
          .gapMinutes,
      ).toBe(0);
    });

    it('adds the idle time between consecutive meetings, in both weeks', () => {
      // Monday 9–10 and 11–12: 60 idle minutes, × 2 weeks.
      const p = pair({ meetings: [timed(0, 540, 600)] }, { meetings: [timed(0, 660, 720)] });
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, gapMinutes: 120 });
    });

    it('sorts by start time whatever the data order, across sections', () => {
      // Monday: 9:00–10:00 (X), 10:30–11:30 (Y), 13:00–14:00 (X, listed first). Gaps 30 + 90 = 120, × 2.
      const p = pair(
        { meetings: [timed(0, 780, 840), timed(0, 540, 600)] },
        { meetings: [timed(0, 630, 690)] },
      );
      expect(only(p).measures.gapMinutes).toBe(240);
    });

    it('sums over days and never measures a gap across days', () => {
      // Mon 9–10, 11–12 (60). Tue 9–10, 10:30–11:30 (30). Wed 9–10 alone. (60 + 30) × 2.
      const p = single({
        meetings: [
          timed(0, 540, 600),
          timed(0, 660, 720),
          timed(1, 540, 600),
          timed(1, 630, 690),
          timed(2, 540, 600),
        ],
      });
      expect(only(p).measures).toEqual({ ...ZERO, days: 6, gapMinutes: 180 });
    });

    it('measures each week of the cycle separately (alternating class at the end of the day)', () => {
      // Mon 9–10 every, Mon 12–13 odd. Week A: 120. Week B: only one meeting, 0.
      const p = pair(
        { meetings: [timed(0, 540, 600)] },
        { meetings: [timed(0, 720, 780, { weekPattern: 'odd' })] },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, gapMinutes: 120 });
    });

    it('measures each week of the cycle separately (alternating class in the middle of the day)', () => {
      // Mon 9–10 every, 11–12 odd, 13–14 every. Week A: 60 + 60. Week B: 13:00 − 10:00 = 180. Total 300.
      const p = single({
        meetings: [timed(0, 540, 600), timed(0, 660, 720, { weekPattern: 'odd' }), timed(0, 780, 840)],
      });
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, gapMinutes: 300 });
    });

    it('sees no gap between an odd-week and an even-week class', () => {
      // Week A: Mon 9–10 only. Week B: Mon 12–13 only.
      const p = pair(
        { meetings: [timed(0, 540, 600, { weekPattern: 'odd' })] },
        { meetings: [timed(0, 720, 780, { weekPattern: 'even' })] },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, gapMinutes: 0 });
    });

    it('uses the running maximum end when a meeting is nested in an earlier one', () => {
      // Dates are ignored for ranking, so Monday holds 9:00–12:00, 9:30–10:00 (nested) and 13:00–14:00.
      // prevEnd stays 12:00 after the nested meeting: gap 13:00 − 12:00 = 60, × 2. (Not 13:00 − 10:00.)
      const p = single({
        meetings: [timed(0, 540, 720, FIRST_HALF), timed(0, 570, 600, SECOND_HALF), timed(0, 780, 840)],
      });
      expect(violations(p)).toEqual([]);
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, gapMinutes: 120 });
    });

    it('adds nothing, and nothing negative, for overlapping meetings', () => {
      // Monday 9:00–10:30 and 10:00–11:30 overlap (different halves of term), then 12:30–13:30.
      // Terms: max(0, 600 − 630) = 0, then 750 − 690 = 60. × 2.
      const p = single({
        meetings: [timed(0, 540, 630, FIRST_HALF), timed(0, 600, 690, SECOND_HALF), timed(0, 750, 810)],
      });
      expect(only(p).measures.gapMinutes).toBe(120);
    });

    it('handles two meetings with the same start', () => {
      // Monday 9:00–11:00 and 9:00–10:00 (different halves), then 11:40–12:40. prevEnd 11:00: gap 40, × 2.
      const p = single({
        meetings: [timed(0, 540, 660, FIRST_HALF), timed(0, 540, 600, SECOND_HALF), timed(0, 700, 760)],
      });
      expect(only(p).measures.gapMinutes).toBe(80);
    });

    it('ignores tba and async meetings', () => {
      const p = pair({ meetings: [timed(0, 540, 600), TBA] }, { meetings: [ASYNC, timed(0, 630, 690)] });
      expect(only(p).measures.gapMinutes).toBe(60);
    });
  });

  describe('earlyStartDays', () => {
    const from9: ProblemOptions = { preferences: { preferredStart: 540 } };

    it('is strict: starting exactly at the preferred time is not early', () => {
      expect(only(single({ meetings: [timed(0, 540, 600)] }, from9)).measures).toEqual({ ...ZERO, days: 2 });
      // 8:59 on Monday, both weeks.
      expect(only(single({ meetings: [timed(0, 539, 600)] }, from9)).measures).toEqual({
        ...ZERO,
        days: 2,
        missed: 2,
        earlyStartDays: 2,
      });
    });

    it('counts days, not meetings or minutes', () => {
      // Monday has two early meetings (7:00 and 8:00): one day. Tuesday starts 8:55: one day. Wednesday 9:00: none.
      // 2 early days per week × 2.
      const p = single(
        {
          meetings: [timed(0, 420, 480), timed(0, 480, 530), timed(1, 535, 600), timed(2, 540, 600)],
        },
        from9,
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 6, missed: 4, earlyStartDays: 4 });
    });

    it('looks at the earliest meeting of each day in each week', () => {
      // Mon 11–12 every, Mon 8–9 odd. Week A earliest 8:00 (early). Week B earliest 11:00. Gap in week A: 120.
      const p = pair(
        { meetings: [timed(0, 660, 720)] },
        { meetings: [timed(0, 480, 540, { weekPattern: 'odd' })] },
        from9,
      );
      expect(only(p).measures).toEqual({
        ...ZERO,
        days: 2,
        gapMinutes: 120,
        missed: 1,
        earlyStartDays: 1,
      });
    });

    it('is zero when preferredStart is null, however early the classes', () => {
      expect(only(single({ meetings: [timed(0, 0, 60)] })).measures).toEqual({ ...ZERO, days: 2 });
    });

    it('never makes a schedule invalid', () => {
      const p = single({ meetings: [timed(0, 0, 60)] }, from9);
      expect(violations(p)).toEqual([]);
      expect(keys(p)).toEqual(['X']);
    });
  });

  describe('lateEndDays', () => {
    const until17: ProblemOptions = { preferences: { preferredEnd: 1020 } };

    it('is strict: ending exactly at the preferred time is not late', () => {
      expect(only(single({ meetings: [timed(0, 960, 1020)] }, until17)).measures).toEqual({
        ...ZERO,
        days: 2,
      });
      expect(only(single({ meetings: [timed(0, 960, 1021)] }, until17)).measures).toEqual({
        ...ZERO,
        days: 2,
        missed: 2,
        lateEndDays: 2,
      });
    });

    it('counts days, not meetings or minutes', () => {
      // Monday has two late meetings: one day. Thursday ends 17:05: one day. Friday ends 17:00: none.
      const p = single(
        {
          meetings: [timed(0, 1020, 1080), timed(0, 1080, 1200), timed(3, 965, 1025), timed(4, 960, 1020)],
        },
        until17,
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 6, missed: 4, lateEndDays: 4 });
    });

    it('looks at the latest meeting of each day in each week', () => {
      // Mon 9–10 every, Mon 16:40–18:00 even. Week A latest end 10:00. Week B latest end 18:00 (late).
      // Gap in week B: 1000 − 600 = 400.
      const p = pair(
        { meetings: [timed(0, 540, 600)] },
        { meetings: [timed(0, 1000, 1080, { weekPattern: 'even' })] },
        until17,
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, gapMinutes: 400, missed: 1, lateEndDays: 1 });
    });

    it('is zero when preferredEnd is null', () => {
      expect(only(single({ meetings: [timed(0, 1380, 1440)] })).measures).toEqual({ ...ZERO, days: 2 });
    });

    it('counts a day that is both early and late once in each part', () => {
      // Monday 8–9 and 17–18:20 with preferred 9:00–17:00. Gap 1020 − 540 = 480, × 2.
      const p = single(
        { meetings: [timed(0, 480, 540), timed(0, 1020, 1100)] },
        { preferences: { preferredStart: 540, preferredEnd: 1020 } },
      );
      expect(only(p).measures).toEqual({
        ...ZERO,
        days: 2,
        gapMinutes: 960,
        missed: 4,
        earlyStartDays: 2,
        lateEndDays: 2,
      });
    });
  });

  describe('daysOffBroken', () => {
    it('counts a preferred day off that has a class, in both weeks', () => {
      const p = single(
        { meetings: [timed(4, 540, 600), timed(0, 540, 600)] },
        { preferences: { preferredDaysOff: [4] } },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 4, missed: 2, daysOffBroken: 2 });
    });

    it('counts duplicate entries once', () => {
      const p = single({ meetings: [timed(4, 540, 600)] }, { preferences: { preferredDaysOff: [4, 4, 4] } });
      expect(only(p).measures).toEqual({ ...ZERO, days: 2, missed: 2, daysOffBroken: 2 });
    });

    it('counts each distinct broken day, and not the kept ones', () => {
      // Classes Mon and Fri; preferred off Mon, Wed, Fri, Fri. Broken: Mon, Fri. 2 × 2.
      const p = single(
        { meetings: [timed(0, 540, 600), timed(4, 540, 600)] },
        { preferences: { preferredDaysOff: [0, 2, 4, 4] } },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 4, missed: 4, daysOffBroken: 4 });
    });

    it('counts a day once however many classes it has', () => {
      const p = single(
        { meetings: [timed(4, 540, 600), timed(4, 600, 660)] },
        { preferences: { preferredDaysOff: [4] } },
      );
      expect(only(p).measures.daysOffBroken).toBe(2);
    });

    it('counts an alternating class in its own week only', () => {
      // Fri odd only: broken in week A. Mon every is not a preferred day off.
      const p = single(
        { meetings: [timed(4, 540, 600, { weekPattern: 'odd' }), timed(0, 540, 600)] },
        { preferences: { preferredDaysOff: [4] } },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 3, missed: 1, daysOffBroken: 1 });
    });

    it('is zero when the day is kept free, and tba or async meetings do not break it', () => {
      const p = single(
        { meetings: [timed(0, 540, 600), TBA, ASYNC] },
        { preferences: { preferredDaysOff: [4] } },
      );
      expect(only(p).measures).toEqual({ ...ZERO, days: 2 });
    });

    it('never makes a schedule invalid', () => {
      const p = single({ meetings: [timed(4, 540, 600)] }, { preferences: { preferredDaysOff: [4] } });
      expect(violations(p)).toEqual([]);
      expect(keys(p)).toEqual(['X']);
    });
  });

  describe('sectionMisses', () => {
    /*
     * Fixture P, one course. Every section meets on its own day, so nothing conflicts.
     *   group A: LEC [C-A00, C-A10], LAB [C-A01, C-A02]
     *   group B: LEC [C-B00],        LAB [C-B01]
     * Schedules in canonical order:
     *   1 C-A00 + C-A01    2 C-A00 + C-A02    3 C-A10 + C-A01    4 C-A10 + C-A02    5 C-B00 + C-B01
     */
    function fixtureP(a00: SectionOptions = {}): Course {
      return course('CCC', [
        group('A', [
          [
            section('C-A00', { meetings: [timed(0, 510, 600)], ...a00 }),
            section('C-A10', { meetings: [timed(1, 510, 600)] }),
          ],
          [
            section('C-A01', { kind: 'LAB', meetings: [timed(2, 510, 600)] }),
            section('C-A02', { kind: 'LAB', meetings: [timed(3, 510, 600)] }),
          ],
        ]),
        group('B', [
          [section('C-B00', { meetings: [timed(4, 510, 600)] })],
          [section('C-B01', { kind: 'LAB', meetings: [timed(5, 510, 600)] })],
        ]),
      ]);
    }
    const P_KEYS = ['C-A00|C-A01', 'C-A00|C-A02', 'C-A01|C-A10', 'C-A02|C-A10', 'C-B00|C-B01'];

    function misses(p: ScheduleProblem): number[] {
      return referenceSolve(p).valid.map((s) => s.measures.sectionMisses);
    }
    function prefer(...preferredSectionIds: string[]): ProblemOptions {
      return { preferences: { preferredSectionIds } };
    }

    it('lists fixture P in the expected order', () => {
      expect(keys(problem([fixtureP()]))).toEqual(P_KEYS);
    });

    it('is satisfied by either of two preferred alternative lectures', () => {
      expect(misses(problem([fixtureP()], prefer('C-A00', 'C-A10')))).toEqual([0, 0, 0, 0, 1]);
    });

    it('counts one miss for another lecture of the group, and one for choosing group B', () => {
      // Group B has its own lecture, but it is not the preferred one: still exactly one miss (LEC).
      expect(misses(problem([fixtureP()], prefer('C-A00')))).toEqual([0, 0, 1, 1, 1]);
    });

    it('counts each kind separately', () => {
      // Preferred: lecture C-A00 and lab C-A02.
      //   1 A00+A01: LAB missed.   2 A00+A02: none.   3 A10+A01: both.   4 A10+A02: LEC.   5 B00+B01: both.
      expect(misses(problem([fixtureP()], prefer('C-A00', 'C-A02')))).toEqual([1, 0, 2, 1, 2]);
    });

    it('doubles sectionMisses in missed', () => {
      const result = referenceSolve(problem([fixtureP()], prefer('C-A00', 'C-A02')));
      // Schedule 3 (C-A10 Tue, C-A01 Wed): 2 days per week, two kinds missed.
      expect(result.valid[2]!.measures).toEqual({ ...ZERO, days: 4, missed: 4, sectionMisses: 2 });
      expect(result.valid.map((s) => s.measures.missed)).toEqual([2, 0, 4, 2, 4]);
    });

    it('looks at preferred sections in any group', () => {
      // Preferred: lab C-B01, only reachable through group B.
      expect(misses(problem([fixtureP()], prefer('C-B01')))).toEqual([1, 1, 1, 1, 0]);
      // A preferred lecture in each group: every schedule has one of them.
      expect(misses(problem([fixtureP()], prefer('C-A10', 'C-B00')))).toEqual([1, 1, 0, 0, 0]);
    });

    it('counts a repeated preferred ID once', () => {
      expect(misses(problem([fixtureP()], prefer('C-A00', 'C-A00')))).toEqual([0, 0, 1, 1, 1]);
    });

    it('still counts a preferred section that is excluded: every schedule misses it equally', () => {
      const p = problem([fixtureP()], {
        constraints: { excludedSectionIds: ['C-A00'] },
        preferences: { preferredSectionIds: ['C-A00'] },
      });
      const result = referenceSolve(p);
      expect(result.valid.map((s) => s.key)).toEqual(['C-A01|C-A10', 'C-A02|C-A10', 'C-B00|C-B01']);
      expect(result.valid.map((s) => s.measures.sectionMisses)).toEqual([1, 1, 1]);
      expect(result.valid.map((s) => s.measures.missed)).toEqual([2, 2, 2]);
      // All tied, so the ranking is the canonical order.
      expect(result.ranked.map((s) => s.number)).toEqual([1, 2, 3]);
    });

    it('still counts a preferred section that is inadmissible (closed, open-only)', () => {
      // A closed section is inadmissible only in open-only mode (§5.1).
      const p = problem([fixtureP({ availability: { status: 'closed' } })], {
        ...prefer('C-A00'),
        constraints: { availabilityMode: 'open-only' },
      });
      // Valid: A10+A01, A10+A02, B00+B01; none contains the preferred lecture.
      expect(misses(p)).toEqual([1, 1, 1]);
    });

    it('a preferred closed section can be chosen in include-full mode', () => {
      const p = problem([fixtureP({ availability: { status: 'closed' } })], prefer('C-A00'));
      // All five schedules of fixture P are valid; the first two contain C-A00.
      expect(misses(p)).toEqual([0, 0, 1, 1, 1]);
    });

    it('still counts a preferred section that is cancelled', () => {
      const p = problem([fixtureP({ availability: { status: 'cancelled' } })], prefer('C-A00', 'C-A02'));
      // Valid: A10+A01 (LEC and LAB missed), A10+A02 (LEC missed), B00+B01 (both missed).
      expect(misses(p)).toEqual([2, 1, 2]);
    });

    it('ignores preferred IDs that belong to no requested course', () => {
      const result = referenceSolve(problem([fixtureP()], prefer('OTHER-A00', 'C-A0')));
      expect(result.valid.map((s) => s.measures.sectionMisses)).toEqual([0, 0, 0, 0, 0]);
      expect(result.valid.map((s) => s.measures.missed)).toEqual([0, 0, 0, 0, 0]);
    });

    it('sums over the requested courses, and a course without preferred sections adds nothing', () => {
      const ddd = simpleCourse(
        'DDD',
        section('D-1', { meetings: [timed(6, 510, 600)] }),
        section('D-2', { meetings: [timed(6, 600, 690)] }),
      );
      const eee = simpleCourse('EEE', section('E-1', { meetings: [timed(6, 690, 780)] }));
      const p = problem([fixtureP(), ddd, eee], prefer('C-A00', 'D-2'));
      // Canonical order: each schedule of P with D-1 then D-2 (E-1 always).
      //   P misses [0, 0, 1, 1, 1]; D-1 adds 1, D-2 adds 0; EEE adds 0.
      expect(misses(p)).toEqual([1, 0, 1, 0, 2, 1, 2, 1, 2, 1]);
    });

    it('counts a miss when the chosen group has no component of the preferred kind', () => {
      const c = course('CCC', [
        group('A', [
          [section('C-A00', { meetings: [timed(0, 510, 600)] })],
          [section('C-A01', { kind: 'LAB', meetings: [timed(1, 510, 600)] })],
        ]),
        group('B', [[section('C-B00', { meetings: [timed(2, 510, 600)] })]]),
      ]);
      // K = {LAB}. Group B contains no preferred LAB section, so choosing it misses LAB.
      expect(misses(problem([c], prefer('C-A01')))).toEqual([0, 1]);
    });

    it('never makes a schedule invalid', () => {
      expect(keys(problem([fixtureP()], prefer('C-A00', 'C-A02')))).toEqual(P_KEYS);
    });
  });

  /*
   * Fixture M, everything at once.
   *   AAA / A-1: Mon 9:00–10:00 every, Mon 13:00–14:30 every, Wed 10:00–11:00 odd
   *   AAA / A-2: Tue 10:00–11:00; preferred, but excluded
   *   BBB / B-1: Mon 11:00–12:00 every, Fri 8:00–9:00 even, plus a tba meeting
   * Preferences: start 8:30 (510), end 14:00 (840), days off Wed, Fri, Fri, Sun, sections A-2 and an unknown ID.
   *
   * Week A (every|odd): Mon 540–600, 660–720, 780–870; Wed 600–660.
   * Week B (every|even): Mon the same three; Fri 480–540.
   *   days            A: Mon, Wed = 2.  B: Mon, Fri = 2.                       → 4
   *   gapMinutes      Mon (660 − 600) + (780 − 720) = 120 in each week         → 240
   *   earlyStartDays  A: Mon 540, Wed 600: none.  B: Fri 480 < 510: 1          → 1
   *   lateEndDays     A: Mon 870 > 840: 1.  B: Mon again: 1                    → 2
   *   daysOffBroken   A: Wed.  B: Fri.  (Sunday is free.)                      → 2
   *   sectionMisses   AAA: K = {LEC}, A-1 is not preferred: 1.  BBB: K empty   → 1
   *   missed          1 + 2 + 2 + 2 · 1                                        → 7
   */
  it('computes every measure of fixture M by hand', () => {
    const aaa = simpleCourse(
      'AAA',
      section('A-1', {
        meetings: [timed(0, 540, 600), timed(0, 780, 870), timed(2, 600, 660, { weekPattern: 'odd' })],
      }),
      section('A-2', { meetings: [timed(1, 600, 660)] }),
    );
    const bbb = simpleCourse(
      'BBB',
      section('B-1', {
        delivery: 'online',
        availability: { status: 'waitlist' },
        meetings: [timed(0, 660, 720), timed(4, 480, 540, { weekPattern: 'even' }), TBA],
      }),
    );
    const p = problem([aaa, bbb], {
      constraints: { excludedSectionIds: ['A-2'] },
      preferences: {
        preferredStart: 510,
        preferredEnd: 840,
        preferredDaysOff: [2, 4, 4, 6],
        preferredSectionIds: ['A-2', 'NOPE'],
      },
    });
    const result = referenceSolve(p);
    const expected: ReferenceSchedule = {
      number: 1,
      key: 'A-1|B-1',
      sectionIds: ['A-1', 'B-1'],
      hasTba: true,
      measures: {
        days: 4,
        gapMinutes: 240,
        missed: 7,
        earlyStartDays: 1,
        lateEndDays: 2,
        daysOffBroken: 2,
        sectionMisses: 1,
      },
    };
    expect(result).toEqual({
      valid: [expected],
      ranked: [expected],
      rankingActive: true,
      totalCombinations: 2,
    });
  });

  it('computes days and gapMinutes even when ranking is not active', () => {
    const p = pair({ meetings: [timed(0, 540, 600)] }, { meetings: [timed(0, 660, 720)] });
    const result = referenceSolve(p);
    expect(result.rankingActive).toBe(false);
    expect(result.valid[0]!.measures).toEqual({ ...ZERO, days: 2, gapMinutes: 120 });
  });
});

describe('reference solver: order', () => {
  /*
   * Fixture O: one course, five alternatives, so schedule n is section S-n. With preferredStart 9:00 (540):
   *                                        days  missed  gapMinutes
   *   S-1  Mon 8–9,  Mon 10–11              2      2       120      (Monday starts early in both weeks)
   *   S-2  Mon 9–10, Tue 9–10               4      0         0
   *   S-3  Mon 9–10, Mon 12–13              2      0       240
   *   S-4  Mon 9–10, Mon 10–11              2      0         0
   *   S-5  Mon 8–9,  Tue 8–9                4      4         0      (two early days in both weeks)
   * Without preferredStart every `missed` is 0.
   */
  const fixtureO = simpleCourse(
    'OOO',
    section('S-1', { meetings: [timed(0, 480, 540), timed(0, 600, 660)] }),
    section('S-2', { meetings: [timed(0, 540, 600), timed(1, 540, 600)] }),
    section('S-3', { meetings: [timed(0, 540, 600), timed(0, 720, 780)] }),
    section('S-4', { meetings: [timed(0, 540, 600), timed(0, 600, 660)] }),
    section('S-5', { meetings: [timed(0, 480, 540), timed(1, 480, 540)] }),
  );

  it('has the measures the order tests rely on', () => {
    const result = referenceSolve(problem([fixtureO], { preferences: { preferredStart: 540 } }));
    expect(
      result.valid.map((s) => [s.key, s.measures.days, s.measures.missed, s.measures.gapMinutes]),
    ).toEqual([
      ['S-1', 2, 2, 120],
      ['S-2', 4, 0, 0],
      ['S-3', 2, 0, 240],
      ['S-4', 2, 0, 0],
      ['S-5', 4, 4, 0],
    ]);
  });

  it('no goals: missed, then number (days and gaps play no part)', () => {
    // missed 0: 2, 3, 4 in number order, although 2 has more days and 3 more waiting. Then 1 (2), then 5 (4).
    expect(rankedNumbers(problem([fixtureO], { preferences: { preferredStart: 540 } }))).toEqual([
      2, 3, 4, 1, 5,
    ]);
  });

  it('fewerDays: days, then missed, then number', () => {
    // 2 days: 3 and 4 (missed 0), then 1 (missed 2). 4 days: 2 (missed 0), then 5 (missed 4).
    // Schedule 1 breaks a preference and still beats schedule 2: days come before missed.
    expect(
      rankedNumbers(
        problem([fixtureO], { preferences: { preferredStart: 540, goals: { fewerDays: true } } }),
      ),
    ).toEqual([3, 4, 1, 2, 5]);
  });

  it('compactDays: missed, then gapMinutes, then number', () => {
    // missed 0: 2 and 4 (gap 0, by number), then 3 (gap 240). Then 1 (missed 2, gap 120), then 5 (missed 4).
    // Schedule 3 waits twice as long as schedule 1 and still beats it: missed comes before gaps.
    expect(
      rankedNumbers(
        problem([fixtureO], { preferences: { preferredStart: 540, goals: { compactDays: true } } }),
      ),
    ).toEqual([2, 4, 3, 1, 5]);
  });

  it('both goals: days, then missed, then gapMinutes, then number', () => {
    // 2 days: missed 0 → 4 (gap 0), 3 (gap 240); missed 2 → 1. 4 days: 2, then 5.
    expect(
      rankedNumbers(
        problem([fixtureO], {
          preferences: { preferredStart: 540, goals: { fewerDays: true, compactDays: true } },
        }),
      ),
    ).toEqual([4, 3, 1, 2, 5]);
  });

  it('fewerDays alone: days, then number', () => {
    // days: 2, 4, 2, 2, 4.
    expect(rankedNumbers(problem([fixtureO], { preferences: { goals: { fewerDays: true } } }))).toEqual([
      1, 3, 4, 2, 5,
    ]);
  });

  it('compactDays alone: gapMinutes, then number', () => {
    // gaps: 120, 0, 240, 0, 0.
    expect(rankedNumbers(problem([fixtureO], { preferences: { goals: { compactDays: true } } }))).toEqual([
      2, 4, 5, 1, 3,
    ]);
  });

  it('both goals without preferences: days before gapMinutes', () => {
    // 2 days: 4 (0), 1 (120), 3 (240). 4 days: 2 (0), 5 (0). Schedule 3 beats schedule 2 despite its gaps.
    expect(
      rankedNumbers(problem([fixtureO], { preferences: { goals: { fewerDays: true, compactDays: true } } })),
    ).toEqual([4, 1, 3, 2, 5]);
  });

  it('falls back to the schedule number when everything ties', () => {
    const c = simpleCourse('CCC', section('C-z'), section('C-a'), section('C-m'));
    const result = referenceSolve(
      problem([c], {
        preferences: { preferredStart: 480, goals: { fewerDays: true, compactDays: true } },
      }),
    );
    // Data order, not key order.
    expect(result.ranked.map((s) => s.key)).toEqual(['C-z', 'C-a', 'C-m']);
    expect(result.ranked.map((s) => s.number)).toEqual([1, 2, 3]);
  });

  it('ranks all valid schedules, with the numbers they have among valid schedules', () => {
    const p = problem([fixtureO], {
      constraints: { excludedSectionIds: ['S-2'] },
      preferences: { preferredStart: 540, goals: { fewerDays: true, compactDays: true } },
    });
    const result = referenceSolve(p);
    // Numbers: S-1 = 1, S-3 = 2, S-4 = 3, S-5 = 4. Order as in the both-goals case without S-2.
    expect(result.valid.map((s) => [s.number, s.key])).toEqual([
      [1, 'S-1'],
      [2, 'S-3'],
      [3, 'S-4'],
      [4, 'S-5'],
    ]);
    expect(result.ranked.map((s) => [s.number, s.key])).toEqual([
      [3, 'S-4'],
      [2, 'S-3'],
      [1, 'S-1'],
      [4, 'S-5'],
    ]);
    // Ranked entries are the same schedules, measures included.
    expect(result.ranked).toEqual([result.valid[2], result.valid[1], result.valid[0], result.valid[3]]);
  });

  it('moves schedules with a preferred section up', () => {
    // Fixture P of the sectionMisses tests, preferring lab C-A02: schedules 2 and 4 contain it.
    const c = course('CCC', [
      group('A', [
        [
          section('C-A00', { meetings: [timed(0, 510, 600)] }),
          section('C-A10', { meetings: [timed(1, 510, 600)] }),
        ],
        [
          section('C-A01', { kind: 'LAB', meetings: [timed(2, 510, 600)] }),
          section('C-A02', { kind: 'LAB', meetings: [timed(3, 510, 600)] }),
        ],
      ]),
      group('B', [
        [section('C-B00', { meetings: [timed(4, 510, 600)] })],
        [section('C-B01', { kind: 'LAB', meetings: [timed(5, 510, 600)] })],
      ]),
    ]);
    expect(rankedNumbers(problem([c], { preferences: { preferredSectionIds: ['C-A02'] } }))).toEqual([
      2, 4, 1, 3, 5,
    ]);
  });

  it('weighs a section miss as two broken day-preferences', () => {
    // Q-1: Mon every; not the preferred section → missed 2.
    // Q-2 (preferred): Tue every + Fri, a preferred day off.
    const q = (fridayPattern: WeekPattern): ScheduleProblem =>
      problem(
        [
          simpleCourse(
            'QQQ',
            section('Q-1', { meetings: [timed(0, 540, 600)] }),
            section('Q-2', {
              meetings: [timed(1, 540, 600), timed(4, 540, 600, { weekPattern: fridayPattern })],
            }),
          ),
        ],
        { preferences: { preferredSectionIds: ['Q-2'], preferredDaysOff: [4] } },
      );
    // Friday in odd weeks only: Q-2 has missed 1 < 2 and goes first.
    expect(rankedNumbers(q('odd'))).toEqual([2, 1]);
    // Friday every week: Q-2 has missed 2, a tie, so the number decides.
    expect(rankedNumbers(q('every'))).toEqual([1, 2]);
  });

  it('adds the four parts of missed before comparing', () => {
    // Preferred 9:00–17:00, Friday off.
    // T-1: Mon 8–9 every (early in both weeks) → missed 2.
    // T-2: Fri 17–18 odd (late once, day off broken once) → missed 2.
    // T-3: Tue 9–10 even → missed 0.
    // T-4: Wed 8–9 even (early once) → missed 1.
    const c = simpleCourse(
      'TTT',
      section('T-1', { meetings: [timed(0, 480, 540)] }),
      section('T-2', { meetings: [timed(4, 1020, 1080, { weekPattern: 'odd' })] }),
      section('T-3', { meetings: [timed(1, 540, 600, { weekPattern: 'even' })] }),
      section('T-4', { meetings: [timed(2, 480, 540, { weekPattern: 'even' })] }),
    );
    const p = problem([c], {
      preferences: { preferredStart: 540, preferredEnd: 1020, preferredDaysOff: [4] },
    });
    const result = referenceSolve(p);
    expect(result.valid.map((s) => s.measures.missed)).toEqual([2, 2, 0, 1]);
    expect(result.ranked.map((s) => s.number)).toEqual([3, 4, 1, 2]);
  });

  it('never ranks a full, waitlisted or unknown-seat section lower', () => {
    const c = simpleCourse(
      'CCC',
      section('C-full', { availability: { status: 'closed', capacity: 50, enrolled: 50 } }),
      section('C-wl', { availability: { status: 'waitlist', waitlistCapacity: 10, waitlistSize: 10 } }),
      section('C-unknown', { availability: { status: 'unknown' } }),
      section('C-open'),
    );
    expect(
      referenceSolve(
        problem([c], { preferences: { goals: { fewerDays: true, compactDays: true } } }),
      ).ranked.map((s) => s.key),
    ).toEqual(['C-full', 'C-wl', 'C-unknown', 'C-open']);
  });

  it('ignores instructor, language and delivery', () => {
    const c = simpleCourse(
      'CCC',
      section('C-1', { instructorIds: ['p1'], language: 'fr', delivery: 'online' }),
      section('C-2', { instructorIds: [], language: 'en', delivery: 'in-person' }),
      section('C-3', { instructorIds: ['p2', 'p3'], language: 'bilingual', delivery: 'hybrid' }),
    );
    const result = referenceSolve(problem([c], { preferences: { goals: { fewerDays: true } } }));
    expect(result.ranked.map((s) => s.key)).toEqual(['C-1', 'C-2', 'C-3']);
    expect(result.ranked.map((s) => s.measures)).toEqual([
      { ...ZERO, days: 2 },
      { ...ZERO, days: 2 },
      { ...ZERO, days: 2 },
    ]);
  });
});

describe('reference solver: when ranking is active', () => {
  // Two alternatives at the same time: both valid, tied on every measure.
  const twoAlternatives = simpleCourse('CCC', section('C-1'), section('C-2'));

  it('is not active without goals or preferences: ranked is empty, the list is complete', () => {
    const result = referenceSolve(problem([twoAlternatives]));
    expect(result.rankingActive).toBe(false);
    expect(result.ranked).toEqual([]);
    expect(result.valid.map((s) => s.key)).toEqual(['C-1', 'C-2']);
    expect(result.valid.map((s) => s.measures)).toEqual([
      { ...ZERO, days: 2 },
      { ...ZERO, days: 2 },
    ]);
  });

  const ACTIVATORS: readonly (readonly [string, PreferenceOptions])[] = [
    ['goals.fewerDays', { goals: { fewerDays: true } }],
    ['goals.compactDays', { goals: { compactDays: true } }],
    ['preferredStart (even midnight, which nothing can miss)', { preferredStart: 0 }],
    ['preferredEnd (even 24:00, which nothing can miss)', { preferredEnd: 1440 }],
    ['a preferred day off (even one that is already free)', { preferredDaysOff: [6] }],
    ['a preferred section (even an unknown ID)', { preferredSectionIds: ['NOPE'] }],
  ];
  it.each(ACTIVATORS)('is active with only %s', (_label, preferences) => {
    const result = referenceSolve(problem([twoAlternatives], { preferences }));
    expect(result.rankingActive).toBe(true);
    expect(result.ranked.map((s) => s.number)).toEqual([1, 2]);
    expect(result.ranked).toEqual(result.valid);
  });

  it('is active but has nothing to rank when no schedule is valid', () => {
    const result = referenceSolve(pair({}, {}, { preferences: { goals: { compactDays: true } } }));
    expect(result.rankingActive).toBe(true);
    expect(result.valid).toEqual([]);
    expect(result.ranked).toEqual([]);
  });
});
