import { DEMO_TERMS, SNAPSHOT_AT, type DemoTermId } from './constants';
import { buildCourse } from './demo';
import type { DepartmentKey } from './departments';
import { buildRoster } from './instructors';
import { createRng } from './prng';
import type { CourseSpec, RegularShape } from './sections';
import type { TermDataset } from './types';

export interface StressOptions {
  readonly seed: number;
  /** Number of courses. The term schema caps this at 2000. */
  readonly courses: number;
  readonly termId?: DemoTermId;
  /** Maximum section groups per course (default 3). */
  readonly maxGroups?: number;
  /** Maximum alternative sections per lab/tutorial component (default 4). */
  readonly maxSectionsPerComponent?: number;
  /** Roster size (default 60% of the course count, at least 20). */
  readonly instructors?: number;
}

const PREFIX_DEPARTMENT: readonly (readonly [string, DepartmentKey])[] = [
  ['CSI', 'eecs'],
  ['SEG', 'eecs'],
  ['CEG', 'eecs'],
  ['ELG', 'eecs'],
  ['GNG', 'eng'],
  ['MCG', 'mech'],
  ['MAT', 'math'],
  ['PHY', 'phys'],
  ['CHM', 'chem'],
  ['BIO', 'bio'],
  ['ECO', 'eco'],
  ['PSY', 'psy'],
  ['POL', 'pol'],
  ['PHI', 'phi'],
  ['HIS', 'his'],
  ['ENG', 'engl'],
  ['ADM', 'telfer'],
  ['HSS', 'health'],
];

/** Keeps the unique-code search finite (18 prefixes × 4000 numbers) with plenty of slack. */
const MAX_STRESS_COURSES = 10_000;

const SHAPES: readonly (readonly [RegularShape, number])[] = [
  ['lec', 3],
  ['lec+lab', 3],
  ['lec+tut', 2],
  ['lec+dgd', 2],
  ['lec+lab+tut', 1],
  ['lec+lab+dgd', 1],
  ['sem', 1],
];

/**
 * Larger synthetic term for benchmarks and scale tests. Uses the same section builder as the
 * demo (so data looks alike) but with generated codes such as "MAT3417" and generic titles.
 */
export function generateStressDataset(options: StressOptions): TermDataset {
  const rng = createRng(options.seed);
  const term = DEMO_TERMS[options.termId ?? '2026-fall'];
  const maxGroups = Math.max(1, options.maxGroups ?? 3);
  const maxAlternatives = Math.max(1, options.maxSectionsPerComponent ?? 4);
  const roster = buildRoster(
    options.seed ^ 0x5eed,
    Math.max(20, options.instructors ?? Math.ceil(options.courses * 0.6)),
  );
  if (options.courses > MAX_STRESS_COURSES) {
    throw new Error(`At most ${MAX_STRESS_COURSES} courses can be generated`);
  }

  const usedCodes = new Set<string>();
  const courses = [];
  for (let i = 0; i < options.courses; i++) {
    const [prefix, dept] = rng.pick(PREFIX_DEPARTMENT);
    let code: string;
    do {
      code = `${prefix}${rng.int(1000, 4999)}`;
    } while (usedCodes.has(code));
    usedCodes.add(code);

    const spec: CourseSpec = {
      code,
      title: `Synthetic Course ${code}`,
      dept,
      language: rng.chance(0.2) ? 'fr' : 'en',
      credits: 3,
      shape: rng.weighted(SHAPES),
      groups: rng.int(1, maxGroups),
    };
    // Each course gets its own stream derived from the master one, as in the demo.
    const ctx = {
      rng: createRng(rng.int(0, 0x7fffffff)),
      term,
      spec,
      pool: roster.pools[dept],
      maxAlternatives,
    };
    courses.push(buildCourse(ctx));
  }

  return {
    schemaVersion: 1,
    term,
    generatedAt: SNAPSHOT_AT,
    synthetic: true,
    courses: courses.sort((a, b) => a.code.localeCompare(b.code)),
    instructors: roster.instructors,
  };
}
