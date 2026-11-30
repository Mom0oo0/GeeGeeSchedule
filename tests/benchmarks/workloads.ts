/** Deterministic benchmark workloads: realistic demo selections plus deliberately hard synthetic ones. */
import { generateDemoDataset, generateStressDataset, SAMPLE_PLANS } from '@/data/mocks';
import type { Course, Instructor, ScheduleProblem, Section } from '@/engine';
import { DEFAULT_SETTINGS, toEngineInputs, type ScheduleSettings } from '@/lib/settings/settings';
import { mulberry32 } from '../support/randomProblem';

export const TOP_K = 30;

export interface Workload {
  readonly name: string;
  readonly problem: ScheduleProblem;
  /** Also run the exhaustive reference solver (only when its enumeration is small enough). */
  readonly compareReference: boolean;
}

const PLANNING: ScheduleSettings = { ...DEFAULT_SETTINGS, availabilityMode: 'planning' };

function problemFor(
  courses: readonly Course[],
  instructors: Record<string, Instructor>,
  settings: ScheduleSettings = DEFAULT_SETTINGS,
  topK = TOP_K,
): ScheduleProblem {
  return {
    term: generateDemoDataset('2026-fall').term,
    courses,
    instructors,
    topK,
    ...toEngineInputs(settings),
  };
}

function optionEstimate(course: Course): number {
  return course.sectionGroups.reduce(
    (sum, g) => sum + g.components.reduce((p, c) => p * c.sections.length, 1),
    0,
  );
}

/**
 * Intentionally hard: every course has many lecture and tutorial sections spread over a dense
 * weekday grid, so most combinations are valid and only bounding can avoid scoring them all.
 */
export function denseProblem(
  seed: number,
  courseCount: number,
  sectionsPerComponent: number,
  topK: number,
): ScheduleProblem {
  const rng = mulberry32(seed);
  const starts = [510, 600, 690, 780, 870, 960, 1050, 1140];
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const availability: Section['availability'] = {
    status: 'open',
    capacity: 100,
    enrolled: 50,
    waitlistCapacity: null,
    waitlistSize: null,
    reservedSeats: null,
    restrictions: [],
    updatedAt: '2026-11-29T12:00:00Z',
  };
  const meeting = (day: number, start: number) =>
    ({
      type: 'timed',
      day,
      start,
      end: start + 80,
      weekPattern: 'every',
    }) as const as Section['meetings'][number];
  const base = { language: 'en', delivery: 'in-person', availability } as const;

  const courses: Course[] = Array.from({ length: courseCount }, (_, c) => {
    const code = `BEN${1000 + c}`;
    const lectures: Section[] = Array.from({ length: sectionsPerComponent }, (_, i) => {
      const day = Math.floor(rng() * 3);
      const start = pick(starts);
      return {
        ...base,
        id: `${code}-A0${i}`,
        code: `A0${i}`,
        kind: 'LEC',
        instructorIds: [`p${Math.floor(rng() * 40)}`],
        meetings: [meeting(day, start), meeting(day + 2, start)],
      };
    });
    const tutorials: Section[] = Array.from({ length: sectionsPerComponent }, (_, i) => ({
      ...base,
      id: `${code}-A1${i}`,
      code: `A1${i}`,
      kind: 'TUT',
      instructorIds: [],
      meetings: [meeting(Math.floor(rng() * 5), pick(starts))],
    }));
    return {
      code,
      title: code,
      credits: 3,
      faculty: 'Benchmark',
      department: 'Benchmark',
      sectionGroups: [
        {
          id: 'A',
          components: [
            { kind: 'LEC', sections: lectures },
            { kind: 'TUT', sections: tutorials },
          ],
        },
      ],
    };
  });
  const instructors: Record<string, Instructor> = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [
      `p${i}`,
      {
        id: `p${i}`,
        name: `P${i}`,
        rating:
          i % 4 === 0
            ? null
            : {
                overall: 2 + rng() * 3,
                reviewCount: Math.floor(rng() * 200),
                difficulty: null,
                sourceUrl: null,
                updatedAt: '2026-11-01T00:00:00Z',
              },
      },
    ]),
  );
  return problemFor(courses, instructors, PLANNING, topK);
}

export function workloads(): Workload[] {
  const list: Workload[] = [];
  for (const termId of ['2026-fall', '2027-winter'] as const) {
    const data = generateDemoDataset(termId);
    const byCode = new Map(data.courses.map((c) => [c.code, c]));
    const instructors = Object.fromEntries(data.instructors.map((i) => [i.id, i]));
    for (const plan of SAMPLE_PLANS.filter((p) => p.termId === termId)) {
      const courses = plan.courseCodes.flatMap((c) => byCode.get(c) ?? []);
      list.push({
        name: `demo sample: ${plan.id}`,
        problem: problemFor(courses, instructors),
        compareReference: true,
      });
    }
    const rich = [...data.courses].sort((a, b) => optionEstimate(b) - optionEstimate(a));
    list.push({
      name: `demo: ${termId}, 6 largest courses`,
      problem: problemFor(rich.slice(0, 6), instructors, PLANNING),
      compareReference: false,
    });
  }
  for (const [n, seed] of [
    [7, 11],
    [12, 37],
  ] as const) {
    const data = generateStressDataset({ seed, courses: 200, maxGroups: 3, maxSectionsPerComponent: 4 });
    const rng = mulberry32(seed);
    const picked = [...data.courses].sort(() => rng() - 0.5).slice(0, n);
    const instructors = Object.fromEntries(data.instructors.map((i) => [i.id, i]));
    list.push({
      name: `stress: seed ${seed}, ${n} random courses`,
      problem: problemFor(picked, instructors, PLANNING),
      compareReference: false,
    });
  }
  list.push({
    name: 'dense: 4 courses x 16 options',
    problem: denseProblem(104, 4, 4, TOP_K),
    compareReference: true,
  });
  list.push({
    name: 'dense: 5 courses x 16 options',
    problem: denseProblem(105, 5, 4, TOP_K),
    compareReference: false,
  });
  list.push({
    name: 'dense: 6 courses x 25 options',
    problem: denseProblem(106, 6, 5, TOP_K),
    compareReference: false,
  });
  list.push({
    name: 'dense: 8 courses x 25 options',
    problem: denseProblem(108, 8, 5, TOP_K),
    compareReference: false,
  });
  return list;
}
