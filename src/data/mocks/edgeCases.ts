import type { Course, Section } from '@/engine/types';
import { BLOCK_MINUTES, LONG_BLOCK_MINUTES } from './constants';
import {
  assembleCourse,
  lecturerIds,
  makeSection,
  sectionCode,
  supportStaffIds,
  timed,
  type BuildContext,
  type EdgeShape,
} from './sections';

/**
 * Hand-built courses for the scheduling edge cases the app must handle. Their structure is
 * fixed (only rooms, instructors and counts come from the seeded stream), so tests can assert
 * on them. The catalog entry for each lists which shape it uses; see the index in demo.ts.
 */

const H = (h: number, m = 0) => h * 60 + m;

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function lectureOnly(
  ctx: BuildContext,
  letter: string,
  g: number,
  section: Omit<Parameters<typeof makeSection>[1], 'code' | 'kind' | 'instructorIds'>,
) {
  return {
    id: letter,
    components: [
      {
        kind: 'LEC' as const,
        sections: [
          makeSection(ctx, {
            code: sectionCode(letter, 0),
            kind: 'LEC',
            instructorIds: lecturerIds(ctx, g),
            ...section,
          }),
        ],
      },
    ],
  };
}

/** ADM 1300: one in-person, one synchronous online, and one hybrid (in-person + async) group. */
function deliveryModes(ctx: BuildContext): Course {
  return assembleCourse(ctx.spec, [
    lectureOnly(ctx, 'A', 0, { meetings: [timed(0, H(10), BLOCK_MINUTES), timed(2, H(10), BLOCK_MINUTES)] }),
    lectureOnly(ctx, 'B', 1, {
      delivery: 'online',
      meetings: [timed(1, H(13), BLOCK_MINUTES), timed(3, H(13), BLOCK_MINUTES)],
    }),
    lectureOnly(ctx, 'C', 2, {
      delivery: 'hybrid',
      meetings: [timed(2, H(17, 30), BLOCK_MINUTES), { type: 'async' }],
    }),
  ]);
}

/** HSS 1100: fully asynchronous online course; no meeting ever has a time. */
function asyncOnly(ctx: BuildContext): Course {
  return assembleCourse(ctx.spec, [
    lectureOnly(ctx, 'A', 0, {
      delivery: 'online',
      meetings: [{ type: 'async' }],
      availability: { status: 'open' },
    }),
  ]);
}

/** CSI 4900: meeting time not yet published. */
function tba(ctx: BuildContext): Course {
  return assembleCourse(ctx.spec, [lectureOnly(ctx, 'A', 0, { meetings: [{ type: 'tba' }] })]);
}

/** PHY 1121 / PHY 1122: labs alternate weeks (odd/even) in the same room slot. */
function alternatingLabs(ctx: BuildContext): Course {
  const groupA = (() => {
    const lecturers = lecturerIds(ctx, 0);
    const lab = (n: number, day: 1 | 3, start: number, weekPattern: 'odd' | 'even'): Section =>
      makeSection(ctx, {
        code: sectionCode('A', n),
        kind: 'LAB',
        meetings: [timed(day, start, LONG_BLOCK_MINUTES, { weekPattern })],
        instructorIds: supportStaffIds(ctx, lecturers),
        availability: { status: 'open' },
      });
    return {
      id: 'A',
      components: [
        {
          kind: 'LEC' as const,
          sections: [
            makeSection(ctx, {
              code: 'A00',
              kind: 'LEC',
              meetings: [timed(0, H(11, 30), BLOCK_MINUTES), timed(2, H(11, 30), BLOCK_MINUTES)],
              instructorIds: lecturers,
            }),
          ],
        },
        {
          kind: 'LAB' as const,
          sections: [
            lab(1, 1, H(14, 30), 'odd'),
            lab(2, 1, H(14, 30), 'even'),
            lab(3, 3, H(8, 30), 'odd'),
            lab(4, 3, H(8, 30), 'even'),
          ],
        },
        {
          kind: 'TUT' as const,
          sections: [5, 6].map((n, i) =>
            makeSection(ctx, {
              code: sectionCode('A', n),
              kind: 'TUT',
              meetings: [timed(4, i === 0 ? H(10) : H(13), BLOCK_MINUTES)],
              instructorIds: [],
            }),
          ),
        },
      ],
    };
  })();

  const lecturersB = lecturerIds(ctx, 1);
  const groupB = {
    id: 'B',
    components: [
      {
        kind: 'LEC' as const,
        sections: [
          makeSection(ctx, {
            code: 'B00',
            kind: 'LEC',
            meetings: [timed(1, H(10), BLOCK_MINUTES), timed(3, H(10), BLOCK_MINUTES)],
            instructorIds: lecturersB,
          }),
        ],
      },
      {
        kind: 'LAB' as const,
        sections: (['odd', 'even'] as const).map((weekPattern, i) =>
          makeSection(ctx, {
            code: sectionCode('B', i + 1),
            kind: 'LAB',
            meetings: [timed(0, H(14, 30), LONG_BLOCK_MINUTES, { weekPattern })],
            instructorIds: supportStaffIds(ctx, lecturersB),
            availability: { status: 'open' },
          }),
        ),
      },
    ],
  };
  return assembleCourse(ctx.spec, [groupA, groupB]);
}

/** PHI 1101: group B is a first-six-weeks intensive with an explicit date range. */
function halfTerm(ctx: BuildContext): Course {
  const { startDate } = ctx.term;
  // Six weeks inclusive of the first day.
  const endDate = addDays(startDate, 6 * 7 - 1);
  return assembleCourse(ctx.spec, [
    lectureOnly(ctx, 'A', 0, { meetings: [timed(1, H(13), BLOCK_MINUTES), timed(3, H(13), BLOCK_MINUTES)] }),
    lectureOnly(ctx, 'B', 1, {
      meetings: [
        timed(0, H(14, 30), LONG_BLOCK_MINUTES, { startDate, endDate }),
        timed(2, H(14, 30), LONG_BLOCK_MINUTES, { startDate, endDate }),
      ],
      availability: { status: 'open' },
    }),
  ]);
}

/** BIO 1130: every lab overlaps the course's own lecture, so no valid option exists. */
function infeasible(ctx: BuildContext): Course {
  const lecturers = lecturerIds(ctx, 0);
  const labs = [
    timed(1, H(8, 30), LONG_BLOCK_MINUTES), // Tue 8:30–11:20 overlaps Tue 10:00 lecture
    timed(3, H(10), LONG_BLOCK_MINUTES), // Thu 10:00–12:50 overlaps Thu lecture
    timed(1, H(10), LONG_BLOCK_MINUTES), // Tue 10:00–12:50 overlaps Tue lecture
  ];
  return assembleCourse(ctx.spec, [
    {
      id: 'A',
      components: [
        {
          kind: 'LEC',
          sections: [
            makeSection(ctx, {
              code: 'A00',
              kind: 'LEC',
              meetings: [timed(1, H(10), BLOCK_MINUTES), timed(3, H(10), BLOCK_MINUTES)],
              instructorIds: lecturers,
              availability: { status: 'open' },
            }),
          ],
        },
        {
          kind: 'LAB',
          sections: labs.map((meeting, i) =>
            makeSection(ctx, {
              code: sectionCode('A', i + 1),
              kind: 'LAB',
              meetings: [meeting],
              instructorIds: supportStaffIds(ctx, lecturers),
              availability: { status: 'open' },
            }),
          ),
        },
      ],
    },
  ]);
}

/** ENG 1112: every section meets on Friday only. */
function fridayOnly(ctx: BuildContext): Course {
  return assembleCourse(ctx.spec, [
    lectureOnly(ctx, 'A', 0, { meetings: [timed(4, H(8, 30), LONG_BLOCK_MINUTES)] }),
    lectureOnly(ctx, 'B', 1, { meetings: [timed(4, H(13), LONG_BLOCK_MINUTES)] }),
  ]);
}

/** PSY 1101 / PSY 1102: two daytime groups, one evening group and one Saturday group. */
function eveningWeekend(ctx: BuildContext): Course {
  return assembleCourse(ctx.spec, [
    lectureOnly(ctx, 'A', 0, { meetings: [timed(0, H(10), BLOCK_MINUTES), timed(2, H(10), BLOCK_MINUTES)] }),
    lectureOnly(ctx, 'B', 1, {
      meetings: [timed(1, H(14, 30), BLOCK_MINUTES), timed(3, H(14, 30), BLOCK_MINUTES)],
    }),
    lectureOnly(ctx, 'C', 2, {
      meetings: [timed(2, H(19), LONG_BLOCK_MINUTES)],
      availability: { status: 'open' },
    }),
    lectureOnly(ctx, 'D', 3, {
      meetings: [timed(5, H(8, 30), LONG_BLOCK_MINUTES)],
      availability: { status: 'open' },
    }),
  ]);
}

export const EDGE_BUILDERS: Readonly<Record<EdgeShape, (ctx: BuildContext) => Course>> = {
  'edge:delivery-modes': deliveryModes,
  'edge:async-only': asyncOnly,
  'edge:tba': tba,
  'edge:alternating-labs': alternatingLabs,
  'edge:half-term': halfTerm,
  'edge:infeasible': infeasible,
  'edge:friday-only': fridayOnly,
  'edge:evening-weekend': eveningWeekend,
};
