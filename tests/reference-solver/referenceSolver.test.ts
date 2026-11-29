/**
 * Hand-computed fixtures for the oracle itself. Every expected value here comes from the docs and the arithmetic
 * in the comments, never from running either solver; a wrong oracle would make the differential tests worthless.
 * Times: 480 = 8:00, 510 = 8:30, 540 = 9:00, 600 = 10:00, 660 = 11:00, 720 = 12:00, 780 = 13:00, 840 = 14:00.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_WEIGHTS } from '@/engine/scoring/constants';
import type {
  AvailabilityMode,
  AvailabilityStatus,
  DeliveryMode,
  Meeting,
  ScheduleProblem,
} from '@/engine/types';
import {
  ASYNC,
  TBA,
  course,
  group,
  instructor,
  problem,
  section,
  simpleCourse,
  timed,
  weights,
  type SectionOptions,
} from './fixtures';
import { enumerateCourseOptions } from './enumerate';
import { referenceSolve, type ReferenceSchedule } from './referenceSolver';
import { findViolations, type HardRuleId } from './validity';

function keys(p: ScheduleProblem): string[] {
  return referenceSolve(p).validSchedules.map((s) => s.key);
}

function only(p: ScheduleProblem): ReferenceSchedule {
  const { validSchedules } = referenceSolve(p);
  expect(validSchedules).toHaveLength(1);
  return validSchedules[0]!;
}

/** Violations of the single combination of a problem in which every course has exactly one option. */
function violations(p: ScheduleProblem): HardRuleId[] {
  const combination = p.courses.map((c) => {
    const options = enumerateCourseOptions(c);
    expect(options).toHaveLength(1);
    return options[0]!;
  });
  return findViolations(p, combination);
}

/** Two single-section courses, X and Y, with the given meetings. */
function pair(
  x: SectionOptions,
  y: SectionOptions,
  options: Parameters<typeof problem>[1] = {},
): ScheduleProblem {
  return problem([simpleCourse('XXX', section('X', x)), simpleCourse('YYY', section('Y', y))], options);
}

function single(
  options: SectionOptions,
  problemOptions: Parameters<typeof problem>[1] = {},
): ScheduleProblem {
  return problem([simpleCourse('XXX', section('X', options))], problemOptions);
}

describe('reference solver: meeting conflicts (H2)', () => {
  it('accepts back-to-back classes (half-open intervals)', () => {
    expect(keys(pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(0, 600, 690)] }))).toEqual([
      'X|Y',
    ]);
  });

  it('rejects a partial overlap', () => {
    const p = pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(0, 590, 690)] });
    expect(violations(p)).toEqual(['H2-conflict']);
    expect(keys(p)).toEqual([]);
  });

  it('rejects identical times and containment', () => {
    expect(violations(pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(0, 510, 600)] }))).toEqual([
      'H2-conflict',
    ]);
    expect(violations(pair({ meetings: [timed(0, 510, 690)] }, { meetings: [timed(0, 540, 570)] }))).toEqual([
      'H2-conflict',
    ]);
  });

  it('accepts the same times on different days', () => {
    expect(violations(pair({ meetings: [timed(0, 510, 600)] }, { meetings: [timed(1, 510, 600)] }))).toEqual(
      [],
    );
  });

  it('treats odd vs even as disjoint, and odd/even vs every or the same parity as conflicting', () => {
    const at = (weekPattern: 'every' | 'odd' | 'even'): SectionOptions => ({
      meetings: [timed(2, 600, 690, { weekPattern })],
    });
    expect(violations(pair(at('odd'), at('even')))).toEqual([]);
    expect(violations(pair(at('odd'), at('odd')))).toEqual(['H2-conflict']);
    expect(violations(pair(at('even'), at('even')))).toEqual(['H2-conflict']);
    expect(violations(pair(at('odd'), at('every')))).toEqual(['H2-conflict']);
    expect(violations(pair(at('every'), at('even')))).toEqual(['H2-conflict']);
  });

  it('accepts non-overlapping date ranges and treats range bounds as inclusive', () => {
    const firstHalf = { meetings: [timed(0, 600, 690, { endDate: '2026-10-15' })] };
    expect(
      violations(pair(firstHalf, { meetings: [timed(0, 600, 690, { startDate: '2026-10-16' })] })),
    ).toEqual([]);
    expect(
      violations(pair(firstHalf, { meetings: [timed(0, 600, 690, { startDate: '2026-10-15' })] })),
    ).toEqual(['H2-conflict']);
  });

  it('replaces missing dates with the term bounds', () => {
    // Y starts on the term's last day (2026-12-02); X has no dates, so it runs through that day too.
    const p = pair(
      { meetings: [timed(0, 600, 690)] },
      { meetings: [timed(0, 600, 690, { startDate: '2026-12-02' })] },
    );
    expect(violations(p)).toEqual(['H2-conflict']);
  });

  it('rejects two overlapping meetings of the same section', () => {
    expect(violations(single({ meetings: [timed(0, 510, 600), timed(0, 570, 660)] }))).toEqual([
      'H2-conflict',
    ]);
  });

  it('rejects an option whose own lecture and lab conflict, keeping the compatible lab', () => {
    const lec = section('C-A00', { meetings: [timed(0, 510, 600)] });
    const badLab = section('C-A01', { kind: 'LAB', meetings: [timed(0, 570, 660)] });
    const goodLab = section('C-A02', { kind: 'LAB', meetings: [timed(0, 600, 690)] });
    const p = problem([course('CCC', [group('A', [[lec], [badLab, goodLab]])])]);
    expect(keys(p)).toEqual(['C-A00|C-A02']);
  });

  it('never puts tba or async meetings in the conflict relation', () => {
    expect(violations(pair({ meetings: [TBA, ASYNC] }, { meetings: [TBA, ASYNC] }))).toEqual([]);
  });
});

describe('reference solver: structure', () => {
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
    expect(result.validSchedules.map((s) => s.key).sort()).toEqual([
      'C-A00|C-A01',
      'C-A00|C-A02',
      'C-B00|C-B01',
    ]);
  });

  it('multiplies options across courses and builds the key across courses', () => {
    const zzz = simpleCourse(
      'ZZZ',
      section('ZZZ-A', { meetings: [timed(0, 510, 600)] }),
      section('ZZZ-B', { meetings: [timed(1, 510, 600)] }),
    );
    const aaa = simpleCourse('AAA', section('AAA-A', { meetings: [timed(2, 510, 600)] }));
    const result = referenceSolve(problem([zzz, aaa]));
    expect(result.totalCombinations).toBe(2);
    expect(result.validSchedules[0]!.key).toBe('AAA-A|ZZZ-A');
    expect(result.validSchedules[0]!.sectionIds).toEqual(['AAA-A', 'ZZZ-A']);
  });

  it('returns zero schedules (not one empty schedule) for an empty course list', () => {
    expect(referenceSolve(problem([]))).toEqual({ validSchedules: [], totalCombinations: 0 });
  });

  it('refuses problems above the brute-force limit', () => {
    // 8^6 = 262144 > 200000.
    const courses = Array.from({ length: 6 }, (_, c) =>
      simpleCourse(`C${c}`, ...Array.from({ length: 8 }, (_, s) => section(`C${c}-${s}`))),
    );
    expect(() => referenceSolve(problem(courses))).toThrow(/exceeds the limit/);
  });
});

describe('reference solver: section and time constraints', () => {
  it('H7 blocked time: back-to-back is fine, overlap is not, regardless of week pattern and dates', () => {
    const blockedTimes = [{ day: 0 as const, start: 600, end: 660 }];
    expect(violations(single({ meetings: [timed(0, 540, 600)] }, { constraints: { blockedTimes } }))).toEqual(
      [],
    );
    expect(violations(single({ meetings: [timed(0, 660, 720)] }, { constraints: { blockedTimes } }))).toEqual(
      [],
    );
    expect(violations(single({ meetings: [timed(1, 600, 660)] }, { constraints: { blockedTimes } }))).toEqual(
      [],
    );
    expect(violations(single({ meetings: [timed(0, 590, 620)] }, { constraints: { blockedTimes } }))).toEqual(
      ['H7-blockedTime'],
    );
    expect(
      violations(
        single(
          { meetings: [timed(0, 650, 700, { weekPattern: 'odd', endDate: '2026-09-20' })] },
          { constraints: { blockedTimes } },
        ),
      ),
    ).toEqual(['H7-blockedTime']);
  });

  it('H8 required day off applies to every delivery mode but not to async or tba meetings', () => {
    const constraints = { requiredDaysOff: [4 as const] };
    expect(violations(single({ meetings: [timed(4, 600, 690)] }, { constraints }))).toEqual([
      'H8-requiredDayOff',
    ]);
    expect(
      violations(single({ delivery: 'online', meetings: [timed(4, 600, 690)] }, { constraints })),
    ).toEqual(['H8-requiredDayOff']);
    expect(violations(single({ delivery: 'online', meetings: [ASYNC, TBA] }, { constraints }))).toEqual([]);
    expect(violations(single({ meetings: [timed(3, 600, 690)] }, { constraints }))).toEqual([]);
  });

  it('H9/H10 earliest start and latest end are inclusive bounds', () => {
    const constraints = { earliestStart: 540, latestEnd: 1080 };
    expect(violations(single({ meetings: [timed(0, 540, 1080)] }, { constraints }))).toEqual([]);
    expect(violations(single({ meetings: [timed(0, 530, 600)] }, { constraints }))).toEqual([
      'H9-earliestStart',
    ]);
    expect(violations(single({ meetings: [timed(0, 1000, 1090)] }, { constraints }))).toEqual([
      'H10-latestEnd',
    ]);
    expect(violations(single({ meetings: [TBA] }, { constraints }))).toEqual([]);
  });

  it('H11 language: bilingual satisfies any list, null means any', () => {
    const fr = { constraints: { languages: ['fr' as const] } };
    expect(violations(single({ language: 'en' }, fr))).toEqual(['H11-language']);
    expect(violations(single({ language: 'fr' }, fr))).toEqual([]);
    expect(violations(single({ language: 'bilingual' }, fr))).toEqual([]);
    expect(violations(single({ language: 'bilingual' }, { constraints: { languages: ['en'] } }))).toEqual([]);
    expect(violations(single({ language: 'en' }, { constraints: { languages: ['en', 'fr'] } }))).toEqual([]);
    expect(violations(single({ language: 'fr' }, { constraints: { languages: null } }))).toEqual([]);
  });

  it('H12 delivery: hybrid is its own mode', () => {
    const online = { constraints: { deliveryModes: ['online' as const] } };
    expect(violations(single({ delivery: 'online' }, online))).toEqual([]);
    expect(violations(single({ delivery: 'hybrid' }, online))).toEqual(['H12-delivery']);
    expect(violations(single({ delivery: 'in-person' }, online))).toEqual(['H12-delivery']);
  });

  it('H4/H5 locks and exclusions', () => {
    const c = simpleCourse('CCC', section('C-1'), section('C-2'), section('C-3'));
    expect(keys(problem([c], { constraints: { lockedSectionIds: ['C-2'] } }))).toEqual(['C-2']);
    // A lock on a section of a course that was not requested is ignored.
    expect(keys(problem([c], { constraints: { lockedSectionIds: ['OTHER-1'] } }))).toEqual([
      'C-1',
      'C-2',
      'C-3',
    ]);
    expect(keys(problem([c], { constraints: { excludedSectionIds: ['C-1', 'C-3'] } }))).toEqual(['C-2']);
    expect(
      keys(problem([c], { constraints: { lockedSectionIds: ['C-1'], excludedSectionIds: ['C-1'] } })),
    ).toEqual([]);
    // Two locks in one component cannot both be chosen.
    expect(keys(problem([c], { constraints: { lockedSectionIds: ['C-1', 'C-2'] } }))).toEqual([]);
  });

  it('H6 excluded instructor rejects a section listing them among others, not one with no instructor', () => {
    const constraints = { excludedInstructorIds: ['p2'] };
    expect(violations(single({ instructorIds: ['p1', 'p2'] }, { constraints }))).toEqual([
      'H6-excludedInstructor',
    ]);
    expect(violations(single({ instructorIds: ['p1'] }, { constraints }))).toEqual([]);
    expect(violations(single({ instructorIds: [] }, { constraints }))).toEqual([]);
  });

  it('H16 allowTba false rejects tba meetings but not async ones', () => {
    expect(
      violations(single({ meetings: [timed(0, 600, 690), TBA] }, { constraints: { allowTba: false } })),
    ).toEqual(['H16-tba']);
    expect(
      violations(single({ meetings: [timed(0, 600, 690), TBA] }, { constraints: { allowTba: true } })),
    ).toEqual([]);
    expect(violations(single({ meetings: [ASYNC] }, { constraints: { allowTba: false } }))).toEqual([]);
  });
});

describe('reference solver: availability (H3, H13–H15)', () => {
  // scheduling-semantics.md §5.1, per status: [open-only, allow-waitlist, planning], without / with allowUnknown.
  const TABLE: Record<
    AvailabilityStatus,
    { strict: [boolean, boolean, boolean]; allowUnknown: [boolean, boolean, boolean] }
  > = {
    open: { strict: [true, true, true], allowUnknown: [true, true, true] },
    waitlist: { strict: [false, true, true], allowUnknown: [false, true, true] },
    closed: { strict: [false, false, true], allowUnknown: [false, false, true] },
    unknown: { strict: [false, false, true], allowUnknown: [true, true, true] },
    cancelled: { strict: [false, false, false], allowUnknown: [false, false, false] },
  };
  const MODES: readonly AvailabilityMode[] = ['open-only', 'allow-waitlist', 'planning'];
  const rows = (Object.keys(TABLE) as AvailabilityStatus[]).flatMap((status) =>
    MODES.flatMap((mode, m) => [
      { status, mode, allowUnknown: false, admissible: TABLE[status].strict[m]! },
      { status, mode, allowUnknown: true, admissible: TABLE[status].allowUnknown[m]! },
    ]),
  );

  it.each(rows)(
    '$status in $mode (allowUnknown $allowUnknown) → admissible $admissible',
    ({ status, mode, allowUnknown, admissible }) => {
      const p = single(
        { availability: { status, waitlistSize: 3, waitlistCapacity: 10 } },
        { constraints: { availabilityMode: mode, allowUnknownAvailability: allowUnknown } },
      );
      expect(keys(p)).toEqual(admissible ? ['X'] : []);
      if (status === 'cancelled') expect(violations(p)).toContain('H3-cancelled');
    },
  );

  it('H14 max waitlist size: inclusive, unknown size rejected, applies in planning too', () => {
    const wl = (
      waitlistSize: number | null,
      maxWaitlistSize: number | null,
      availabilityMode: AvailabilityMode = 'allow-waitlist',
    ) =>
      violations(
        single(
          { availability: { status: 'waitlist', waitlistSize, waitlistCapacity: 20 } },
          { constraints: { availabilityMode, maxWaitlistSize } },
        ),
      );
    expect(wl(5, 5)).toEqual([]);
    expect(wl(6, 5)).toEqual(['H14-waitlistSize']);
    expect(wl(null, 5)).toEqual(['H14-waitlistSize']);
    expect(wl(null, null)).toEqual([]);
    expect(wl(6, 5, 'planning')).toEqual(['H14-waitlistSize']);
    // Non-waitlist sections are unaffected even with an unknown size.
    expect(
      violations(
        single(
          { availability: { status: 'open', waitlistSize: null } },
          { constraints: { maxWaitlistSize: 0 } },
        ),
      ),
    ).toEqual([]);
  });

  it('H15 max waitlisted courses counts courses, not sections', () => {
    const wl = { availability: { status: 'waitlist' as const, waitlistSize: 1, waitlistCapacity: 10 } };
    const c1 = simpleCourse(
      'AAA',
      section('A-open', { meetings: [timed(0, 510, 600)] }),
      section('A-wl', { ...wl, meetings: [timed(1, 510, 600)] }),
    );
    const c2 = simpleCourse(
      'BBB',
      section('B-open', { meetings: [timed(2, 510, 600)] }),
      section('B-wl', { ...wl, meetings: [timed(3, 510, 600)] }),
    );
    expect(keys(problem([c1, c2], { constraints: { maxWaitlistedCourses: 1 } })).sort()).toEqual([
      'A-open|B-open',
      'A-open|B-wl',
      'A-wl|B-open',
    ]);
    expect(keys(problem([c1, c2], { constraints: { maxWaitlistedCourses: 0 } }))).toEqual(['A-open|B-open']);

    // One course with a waitlisted lecture and a waitlisted lab is one waitlisted course.
    const both = course('CCC', [
      group('A', [
        [section('C-L', wl)],
        [section('C-B', { ...wl, kind: 'LAB', meetings: [timed(4, 510, 600)] })],
      ]),
    ]);
    expect(keys(problem([both], { constraints: { maxWaitlistedCourses: 1 } }))).toEqual(['C-B|C-L']);
  });
});

describe('reference solver: scoring', () => {
  /*
   * Fixture S.
   *   AAA / A1 in-person, instructors p1 (5.0 × 1 review) and p2 (unrated), waitlist 10 of 40:
   *     Mon 540–600 every, Mon 780–870 every, Wed 600–660 odd
   *   AAA / A2 lists preferred p3 but is excluded (only matters for missedPreferred).
   *   BBB / B1 online, no instructor, status unknown:
   *     Mon 660–720 every, Fri 480–540 even
   *
   * Week A (every|odd): Mon 540–600, 660–720 (online), 780–870; Wed 600–660.
   * Week B (every|even): Mon same three; Fri 480–540 (online).
   *
   * gaps:       A: Mon (660−600)+(780−720) = 120, Wed 0 → 120. B: 120. raw 120, p = 120/300 = 0.4
   * maxGap:     A 60, B 60 → max 60, p = 60/150 = 0.4
   * campusDays: A: Mon, Wed = 2. B: Mon = 1 (Fri is online). raw 1.5, p = 1.5/4.5 = 1/3
   * campusTime: A: Mon 870−540 = 330, Wed 60 → 390. B: 330. raw 360, p = 360/1260 = 2/7
   * earlyStart (pref 540): A: 0. B: Fri 540−480 = 60. raw 30, p = 30/150 = 0.2
   * lateEnd (pref 840):    A: Mon 870−840 = 30. B: 30. raw 30, p = 0.2
   * daysOff (Wed, Fri):    A: Wed → 1. B: Fri → 1. raw 1, p = 0.5
   * lunch 61 min in [660, 840): Mon free run 720–780 = 60 < 61 → violates; Wed free 660–840; Fri free.
   *                        A 1, B 1, raw 1, p = 0.5
   * balance:    both weeks [210, 0, 60, 0, 0] (Mon 60+60+90). mean 54,
   *             Σ(dev²) = 156² + 3·54² + 6² = 24336 + 8748 + 36 = 33120, /5 = 6624 → raw √6624
   * rating:     A1 = mean of rated = (8·3.5+5)/9 = 33/9 → (5 − 33/9)/4 = 1/3; B1 neutral 3.5 → 1.5/4 = 0.375
   *             raw = (1/3 + 3/8)/2 = 17/48, p = 17/48
   * instructors: missed AAA (A2 lists p3, chosen A1 does not) = 1; avoided p1 in A1 = 1. raw 2, p = 2/3
   * availability: A1 0.5 + 0.5·(10/40) = 0.625; B1 unknown 0.25. raw 0.875, p = 0.875/1.875 = 7/15
   * delivery (pref in-person): A1 0, B1 online 1. raw 1, p = 1/3
   */
  function fixtureS(
    lunchMinutes = 61,
    weightOverrides: Partial<typeof DEFAULT_WEIGHTS> = {},
  ): ScheduleProblem {
    const a1 = section('A1', {
      instructorIds: ['p1', 'p2'],
      availability: { status: 'waitlist', waitlistSize: 10, waitlistCapacity: 40 },
      meetings: [timed(0, 540, 600), timed(0, 780, 870), timed(2, 600, 660, { weekPattern: 'odd' })],
    });
    const a2 = section('A2', { instructorIds: ['p3'], meetings: [timed(1, 600, 660)] });
    const b1 = section('B1', {
      delivery: 'online',
      availability: { status: 'unknown' },
      meetings: [timed(0, 660, 720), timed(4, 480, 540, { weekPattern: 'even' })],
    });
    return problem([simpleCourse('AAA', a1, a2), simpleCourse('BBB', b1)], {
      constraints: { excludedSectionIds: ['A2'] },
      instructors: [
        instructor('p1', { overall: 5, reviewCount: 1 }),
        instructor('p2', null),
        instructor('p3', { overall: 4, reviewCount: 10 }),
      ],
      preferences: {
        weights: { ...DEFAULT_WEIGHTS, ...weightOverrides },
        preferredStart: 540,
        preferredEnd: 840,
        preferredDaysOff: [2, 4],
        lunch: { windowStart: 660, windowEnd: 840, minutes: lunchMinutes },
        preferredInstructorIds: ['p3'],
        avoidedInstructorIds: ['p1'],
        preferredDelivery: 'in-person',
      },
    });
  }

  it('computes every metric of fixture S by hand', () => {
    const s = only(fixtureS());
    const expected = {
      gaps: [120, 0.4],
      maxGap: [60, 0.4],
      campusDays: [1.5, 1 / 3],
      campusTime: [360, 2 / 7],
      earlyStart: [30, 0.2],
      lateEnd: [30, 0.2],
      daysOff: [1, 0.5],
      lunch: [1, 0.5],
      balance: [Math.sqrt(6624), Math.sqrt(6624) / (Math.sqrt(6624) + 60)],
      rating: [17 / 48, 17 / 48],
      instructors: [2, 2 / 3],
      availability: [0.875, 7 / 15],
      delivery: [1, 1 / 3],
    } as const;
    for (const [id, [raw, penalty]] of Object.entries(expected)) {
      const metric = s.metrics[id as keyof typeof expected];
      expect(metric.raw, id).toBeCloseTo(raw, 12);
      expect(metric.penalty, id).toBeCloseTo(penalty, 12);
    }
    expect(s.key).toBe('A1|B1');
  });

  it('combines fixture S with the default weights (balance weight 0 is inactive)', () => {
    const s = only(fixtureS());
    expect(s.metrics.balance.active).toBe(false);
    // Σw = 6+2+5+2+4+3+6+3+4+6+5+4 = 50. In units of 1/1680:
    // 6·0.4=4032, 2·0.4=1344, 5/3=2800, 4/7=960, 4·0.2=1344, 3·0.2=1008, 6·0.5=5040, 3·0.5=2520,
    // 4·17/48=2380, 6·2/3=6720, 5·7/15=3920, 4/3=2240 → Σ = 34308 → P = 34308 / (1680·50) = 2859/7000.
    expect(s.penalty).toBeCloseTo(2859 / 7000, 12);
  });

  it('lunch needs a free run of at least the configured length', () => {
    // Fixture S's Monday has exactly 60 free minutes (720–780) inside the window.
    expect(only(fixtureS(60)).metrics.lunch.raw).toBe(0);
    expect(only(fixtureS(61)).metrics.lunch.raw).toBe(1);
  });

  it('lunch only counts free time entirely inside the window, and counts online meetings as busy', () => {
    const lunch = { windowStart: 660, windowEnd: 840, minutes: 45 };
    const raw = (meetings: readonly Meeting[], delivery: DeliveryMode = 'in-person') =>
      only(single({ meetings, delivery }, { preferences: { lunch, weights: weights({ lunch: 1 }) } })).metrics
        .lunch.raw;
    // Free 700–800 (100 min) inside the window.
    expect(raw([timed(0, 600, 700), timed(0, 800, 900)])).toBe(0);
    // In-window free runs are 660–690 (30) and 800–840 (40); 640–690 is 50 but starts outside the window.
    expect(raw([timed(0, 690, 800)])).toBe(1);
    expect(raw([timed(0, 690, 800)], 'online')).toBe(1);
    // A window shorter than the required minutes fails every day with a meeting, and only those days.
    const narrow = { windowStart: 660, windowEnd: 700, minutes: 45 };
    const p = single(
      { meetings: [timed(0, 480, 540), timed(2, 480, 540)] },
      { preferences: { lunch: narrow, weights: weights({ lunch: 1 }) } },
    );
    expect(only(p).metrics.lunch.raw).toBe(2);
  });

  it('maxGap takes the max over weeks A and B while gaps averages them', () => {
    // Week A: 540–600, 720–780 → gap 120. Week B: 540–600, 630–660 → gap 30.
    const s = only(
      single(
        {
          meetings: [
            timed(0, 540, 600),
            timed(0, 720, 780, { weekPattern: 'odd' }),
            timed(0, 630, 660, { weekPattern: 'even' }),
          ],
        },
        { preferences: { weights: weights({ gaps: 1, maxGap: 1 }) } },
      ),
    );
    expect(s.metrics.gaps.raw).toBe(75); // (120 + 30) / 2
    expect(s.metrics.maxGap.raw).toBe(120);
  });

  it('ignores date ranges for scoring, uses the running maximum end for gaps, and sums durations for balance', () => {
    // X 540–720 (until Oct 1) and Y 600–630 (from Oct 2) never meet together, so the schedule is valid,
    // but scoring places both in every week. Z 750–800.
    // gaps: prevEnd = max(720, 630) = 720 → 750 − 720 = 30 (a naive "previous meeting end" would give 120).
    // balance: Mon = 180 + 30 + 50 = 260, mean 52, Σdev² = 208² + 4·52² = 43264 + 10816 = 54080, /5 = 10816 → 104.
    // campusTime: 800 − 540 = 260.
    const p = problem([
      simpleCourse('XXX', section('X', { meetings: [timed(0, 540, 720, { endDate: '2026-10-01' })] })),
      simpleCourse('YYY', section('Y', { meetings: [timed(0, 600, 630, { startDate: '2026-10-02' })] })),
      simpleCourse('ZZZ', section('Z', { meetings: [timed(0, 750, 800)] })),
    ]);
    const s = only(p);
    expect(s.metrics.gaps.raw).toBe(30);
    expect(s.metrics.maxGap.raw).toBe(30);
    expect(s.metrics.balance.raw).toBeCloseTo(104, 12);
    expect(s.metrics.campusTime.raw).toBe(260);
  });

  it('counts hybrid as campus, ignores weekends for balance, and ignores tba/async for time metrics', () => {
    const hybridSat = only(single({ delivery: 'hybrid', meetings: [timed(5, 600, 700)] }));
    expect(hybridSat.metrics.campusDays.raw).toBe(1);
    expect(hybridSat.metrics.campusTime.raw).toBe(100);
    expect(hybridSat.metrics.balance.raw).toBe(0);

    const online = only(single({ delivery: 'online', meetings: [timed(0, 600, 700)] }));
    expect(online.metrics.campusDays.raw).toBe(0);
    expect(online.metrics.campusTime.raw).toBe(0);

    const untimed = only(
      single(
        { meetings: [TBA, ASYNC] },
        {
          preferences: {
            preferredStart: 540,
            preferredEnd: 600,
            lunch: { windowStart: 660, windowEnd: 840, minutes: 45 },
          },
        },
      ),
    );
    for (const id of [
      'gaps',
      'maxGap',
      'campusDays',
      'campusTime',
      'earlyStart',
      'lateEnd',
      'lunch',
      'balance',
    ] as const) {
      expect(untimed.metrics[id].raw, id).toBe(0);
    }
  });

  describe('rating', () => {
    const ratingRaw = (instructorIds: readonly string[]) =>
      only(
        single(
          { instructorIds },
          {
            instructors: [
              instructor('one5', { overall: 5, reviewCount: 1 }),
              instructor('many46', { overall: 4.6, reviewCount: 200 }),
              instructor('none', { overall: 2, reviewCount: 0 }),
              instructor('unrated', null),
            ],
          },
        ),
      ).metrics.rating.raw;

    it('shrinks toward the prior with the Bayesian formula', () => {
      // One 5.0 review: (8·3.5 + 5)/9 = 33/9 ≈ 3.667 → (5 − 33/9)/4 = 1/3.
      expect(ratingRaw(['one5'])).toBeCloseTo(1 / 3, 12);
      // 200 reviews of 4.6: (28 + 920)/208 = 948/208 ≈ 4.558 → (5 − 948/208)/4 = 92/832.
      expect(ratingRaw(['many46'])).toBeCloseTo(92 / 832, 12);
      // Zero reviews collapse to the prior mean 3.5 → 1.5/4.
      expect(ratingRaw(['none'])).toBeCloseTo(0.375, 12);
    });

    it('treats missing ratings as neutral 3.5, not as worst', () => {
      expect(ratingRaw(['unrated'])).toBeCloseTo(0.375, 12);
      expect(ratingRaw(['not-in-map'])).toBeCloseTo(0.375, 12);
      expect(ratingRaw([])).toBeCloseTo(0.375, 12);
    });

    it('averages only the rated instructors of a section', () => {
      // mean(33/9, 948/208); unrated and unknown IDs are skipped, not counted as 3.5.
      const mean = (33 / 9 + 948 / 208) / 2;
      expect(ratingRaw(['one5', 'unrated', 'not-in-map', 'many46'])).toBeCloseTo((5 - mean) / 4, 12);
    });

    it('averages per course first, so every course has equal weight', () => {
      // LEC by "low" (1.0 × 8 reviews): (28 + 8)/16 = 2.25 → 2.75/4 = 0.6875. LAB unassigned → 0.375.
      // Course 1 = (0.6875 + 0.375)/2 = 0.53125; course 2 = 0.375 → raw = 0.453125.
      // (A flat mean over the three sections would give 0.4791…)
      const c1 = course('AAA', [
        group('A', [
          [section('A-L', { instructorIds: ['low'] })],
          [section('A-B', { kind: 'LAB', meetings: [timed(1, 510, 600)] })],
        ]),
      ]);
      const c2 = simpleCourse('BBB', section('B-L', { meetings: [timed(2, 510, 600)] }));
      const s = only(problem([c1, c2], { instructors: [instructor('low', { overall: 1, reviewCount: 8 })] }));
      expect(s.metrics.rating.raw).toBeCloseTo(0.453125, 12);
    });
  });

  describe('instructor preferences', () => {
    const prefs = (preferredInstructorIds: string[], avoidedInstructorIds: string[] = []) => ({
      preferences: { preferredInstructorIds, avoidedInstructorIds, weights: weights({ instructors: 1 }) },
    });

    it('missedPreferred only counts courses where the preferred instructor teaches somewhere', () => {
      expect(only(single({ instructorIds: ['p1'] }, prefs(['p9']))).metrics.instructors.raw).toBe(0);
    });

    it('a preferred instructor in any chosen component satisfies the course', () => {
      const c = course('CCC', [
        group('A', [
          [section('C-L', { instructorIds: ['p1'] })],
          [section('C-B', { kind: 'LAB', instructorIds: ['p9'], meetings: [timed(1, 510, 600)] })],
        ]),
      ]);
      expect(only(problem([c], prefs(['p9']))).metrics.instructors.raw).toBe(0);
    });

    it('looks at the course before filtering: an excluded or other-group section still makes it missable', () => {
      const excluded = simpleCourse(
        'CCC',
        section('C-1'),
        section('C-2', { instructorIds: ['p9'], meetings: [timed(1, 510, 600)] }),
      );
      const s1 = only(
        problem([excluded], { ...prefs(['p9']), constraints: { excludedSectionIds: ['C-2'] } }),
      );
      expect(s1.metrics.instructors.raw).toBe(1);

      const twoGroups = course('DDD', [
        group('A', [[section('D-A')]]),
        group('B', [[section('D-B', { instructorIds: ['p9'], meetings: [timed(1, 510, 600)] })]]),
      ]);
      const byKey = new Map(
        referenceSolve(problem([twoGroups], prefs(['p9']))).validSchedules.map((s) => [s.key, s]),
      );
      expect(byKey.get('D-A')!.metrics.instructors.raw).toBe(1);
      expect(byKey.get('D-B')!.metrics.instructors.raw).toBe(0);
    });

    it('avoidedSections counts sections, once each however many avoided instructors they list', () => {
      const c = course('CCC', [
        group('A', [
          [section('C-L', { instructorIds: ['a1', 'a2'] })],
          [section('C-B', { kind: 'LAB', instructorIds: ['a2'], meetings: [timed(1, 510, 600)] })],
        ]),
      ]);
      expect(only(problem([c], prefs([], ['a1', 'a2']))).metrics.instructors.raw).toBe(2);
    });

    it('is inactive when both lists are empty, whatever the weight', () => {
      expect(only(single({}, prefs([], []))).metrics.instructors.active).toBe(false);
      expect(only(single({}, prefs([], ['a1']))).metrics.instructors.active).toBe(true);
    });
  });

  describe('availability cost', () => {
    const rows: {
      status: AvailabilityStatus;
      waitlistSize: number | null;
      waitlistCapacity: number | null;
      cost: number;
    }[] = [
      { status: 'open', waitlistSize: null, waitlistCapacity: null, cost: 0 },
      { status: 'unknown', waitlistSize: null, waitlistCapacity: null, cost: 0.25 },
      { status: 'closed', waitlistSize: null, waitlistCapacity: null, cost: 1 },
      { status: 'waitlist', waitlistSize: 10, waitlistCapacity: 40, cost: 0.625 }, // 0.5 + 0.5·0.25
      { status: 'waitlist', waitlistSize: 0, waitlistCapacity: 40, cost: 0.5 },
      { status: 'waitlist', waitlistSize: 50, waitlistCapacity: 40, cost: 1 }, // min(1, 1.25) caps at 1
      { status: 'waitlist', waitlistSize: null, waitlistCapacity: 40, cost: 0.75 },
      { status: 'waitlist', waitlistSize: 10, waitlistCapacity: null, cost: 0.75 },
      { status: 'waitlist', waitlistSize: 10, waitlistCapacity: 0, cost: 0.75 },
    ];
    it.each(rows)(
      '$status size=$waitlistSize cap=$waitlistCapacity → $cost',
      ({ status, waitlistSize, waitlistCapacity, cost }) => {
        const s = only(single({ availability: { status, waitlistSize, waitlistCapacity } }));
        expect(s.metrics.availability.raw).toBeCloseTo(cost, 12);
        expect(s.metrics.availability.penalty).toBeCloseTo(cost / (cost + 1), 12);
      },
    );
  });

  describe('delivery', () => {
    const rows: { preferred: DeliveryMode; actual: DeliveryMode; cost: number }[] = [
      { preferred: 'in-person', actual: 'in-person', cost: 0 },
      { preferred: 'in-person', actual: 'hybrid', cost: 0.5 },
      { preferred: 'in-person', actual: 'online', cost: 1 },
      { preferred: 'hybrid', actual: 'online', cost: 0.5 },
      { preferred: 'hybrid', actual: 'in-person', cost: 0.5 },
      { preferred: 'online', actual: 'in-person', cost: 1 },
    ];
    it.each(rows)('preferred $preferred, section $actual → $cost', ({ preferred, actual, cost }) => {
      expect(
        only(single({ delivery: actual }, { preferences: { preferredDelivery: preferred } })).metrics.delivery
          .raw,
      ).toBe(cost);
    });
  });

  describe('combination and ranking', () => {
    // Mon 540–600 and 720–780: gaps 120 → p = 0.4. Earliest start 540.
    const gappy = { meetings: [timed(0, 540, 600), timed(0, 720, 780)] };

    it('excludes metrics without a target from the denominator', () => {
      const s = only(
        single(gappy, {
          preferences: { weights: weights({ gaps: 1, earlyStart: 10 }), preferredStart: null },
        }),
      );
      expect(s.metrics.earlyStart.active).toBe(false);
      expect(s.penalty).toBeCloseTo(0.4, 12);
      // With a target (met: start 540 ≥ 510), earlyStart joins with p = 0: (1·0.4 + 10·0)/11.
      const withTarget = only(
        single(gappy, {
          preferences: { weights: weights({ gaps: 1, earlyStart: 10 }), preferredStart: 510 },
        }),
      );
      expect(withTarget.metrics.earlyStart.active).toBe(true);
      expect(withTarget.penalty).toBeCloseTo(0.4 / 11, 12);
    });

    it('treats weight 0 as inactive', () => {
      const s = only(single(gappy, { preferences: { weights: weights({ maxGap: 3 }) } }));
      expect(s.metrics.gaps.active).toBe(false);
      expect(s.metrics.gaps.raw).toBe(120);
      expect(s.penalty).toBeCloseTo(120 / 210, 12); // maxGap 120 → 120/(120+90)
    });

    it('gives P = 0 when every weight is zero', () => {
      const s = only(single(gappy, { preferences: { weights: weights({}), preferredStart: 600 } }));
      expect(s.penalty).toBe(0);
      expect(Object.values(s.metrics).every((m) => !m.active)).toBe(true);
    });

    it('breaks exact ties by canonical key in UTF-16 order, not locale order', () => {
      const same = { meetings: [timed(0, 600, 690)] };
      const p = problem([
        simpleCourse('XXX', section('X-a', same), section('X-Z', same), section('X-B', same)),
      ]);
      // 'B' (66) < 'Z' (90) < 'a' (97); localeCompare would put X-a first.
      expect(keys(p)).toEqual(['X-B', 'X-Z', 'X-a']);
    });

    it('ranks by penalty before key', () => {
      const p = problem(
        [
          simpleCourse(
            'XXX',
            section('X-A', gappy),
            section('X-B', { meetings: [timed(0, 540, 600), timed(0, 600, 660)] }),
          ),
        ],
        { preferences: { weights: weights({ gaps: 1 }) } },
      );
      expect(keys(p)).toEqual(['X-B', 'X-A']);
      expect(referenceSolve(p).validSchedules.map((s) => s.penalty)).toEqual([0, 0.4]);
    });
  });
});
