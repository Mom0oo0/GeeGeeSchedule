import type { Instructor, InstructorRating } from '@/engine/types';
import { DEPARTMENT_KEYS, DEPARTMENTS, type DepartmentKey } from './departments';
import { createRng, type Rng } from './prng';

/**
 * Synthetic instructor roster. Names are random pairings of common first and last names
 * (English and French, reflecting Ottawa) and are not meant to refer to anyone. Ratings are
 * invented and never link to a third-party site (sourceUrl is always null).
 */

const FIRST_NAMES = [
  'Amélie',
  'Marc',
  'Priya',
  'Wei',
  'Fatima',
  'Daniel',
  'Sophie',
  'Jean-François',
  'Olivia',
  'Ahmed',
  'Chloé',
  'Liam',
  'Nadia',
  'Mathieu',
  'Hannah',
  'Omar',
  'Isabelle',
  'Raj',
  'Elena',
  'Gabriel',
  'Mei',
  'Lucas',
  'Aisha',
  'Étienne',
  'Grace',
  'Karim',
  'Julie',
  'Arjun',
  'Camille',
  'Noah',
  'Leila',
  'Samuel',
  'Yasmin',
  'Philippe',
  'Emily',
  'Hassan',
  'Valérie',
  'Ming',
  'Rachel',
  'Tomás',
  'Nathalie',
  'Kofi',
  'Laura',
  'Dmitri',
  'Sarah',
  'Benoît',
  'Ana',
  'Vikram',
  'Claire',
  'Yusuf',
  'Marie-Ève',
  'David',
  'Ines',
  'Patrick',
  'Zainab',
  'Louis',
  'Hiroshi',
  'Megan',
  'Simon',
  'Rania',
] as const;

const LAST_NAMES = [
  'Tremblay',
  'Gagnon',
  'Roy',
  'Côté',
  'Bouchard',
  'Gauthier',
  'Morin',
  'Lavoie',
  'Fortin',
  'Gagné',
  'Ouellet',
  'Pelletier',
  'Bélanger',
  'Lévesque',
  'Bergeron',
  'Leblanc',
  'Paquette',
  'Girard',
  'Simard',
  'Boucher',
  'Smith',
  'Brown',
  'Wilson',
  'Martin',
  'Taylor',
  'Campbell',
  'Anderson',
  'MacDonald',
  'Thompson',
  'Clarke',
  'Lee',
  'Patel',
  'Nguyen',
  'Chen',
  'Singh',
  'Khan',
  'Ali',
  'Haddad',
  'Kowalski',
  'Rossi',
  'Okafor',
  'Mensah',
  'Dubois',
  'Wang',
  'Zhang',
  'Ibrahim',
  'Sharma',
  'Kim',
  'Park',
  'Fernandes',
  'Novak',
  'Hassan',
  'Mahmoud',
  'Ferreira',
  'Murphy',
  'O’Brien',
  'Yamamoto',
  'Petrov',
  'Rahman',
  'Silva',
] as const;

export const ROSTER_SEED = 4242;
export const ROSTER_SIZE = 160;

const ISO_DAY_MS = 86_400_000;
const RATING_WINDOW_START = Date.UTC(2025, 8, 1);
const RATING_WINDOW_DAYS = 440; // up to mid-November 2026, before the snapshot

function ratingDate(rng: Rng): string {
  const ms = RATING_WINDOW_START + rng.int(0, RATING_WINDOW_DAYS) * ISO_DAY_MS + rng.int(8, 22) * 3_600_000;
  return new Date(ms).toISOString().replace('.000Z', 'Z');
}

const round1 = (x: number) => Math.round(x * 10) / 10;

function rating(rng: Rng, overall: number, reviewCount: number, difficulty: number | null): InstructorRating {
  return { overall, reviewCount, difficulty, sourceUrl: null, updatedAt: ratingDate(rng) };
}

/**
 * Hand-placed rating cases that the UI's confidence handling must cope with. They are pinned
 * to specific courses in catalog.ts (`lecturers`) so they are easy to find in the demo.
 */
export const FEATURED_INSTRUCTORS = {
  /** A perfect score from a single review: should not outrank a well-reviewed 4.5. */
  singlePerfectReview: 'inst-001',
  /** 4.5 with many reviews: the trustworthy high rating. */
  manyReviewsHigh: 'inst-002',
  /** A low rating backed by many reviews. */
  manyReviewsLow: 'inst-003',
  /** 4.5 with many reviews and no difficulty score. */
  highNoDifficulty: 'inst-004',
  /** No rating at all (distinct from a low rating). */
  unrated: 'inst-005',
  /** Co-teaches SEG 2105 with a second instructor. */
  coTeacher: 'inst-006',
  /** The lowest rating in the roster, with the maximum review count. */
  lowestManyReviews: 'inst-007',
} as const;

function featuredRating(rng: Rng, id: string): InstructorRating | null | undefined {
  switch (id) {
    case FEATURED_INSTRUCTORS.singlePerfectReview:
      return rating(rng, 5, 1, 2.5);
    case FEATURED_INSTRUCTORS.manyReviewsHigh:
      return rating(rng, 4.5, 248, 3.4);
    case FEATURED_INSTRUCTORS.manyReviewsLow:
      return rating(rng, 2.3, 212, 4.4);
    case FEATURED_INSTRUCTORS.highNoDifficulty:
      return rating(rng, 4.5, 187, null);
    case FEATURED_INSTRUCTORS.unrated:
      return null;
    case FEATURED_INSTRUCTORS.coTeacher:
      return rating(rng, 4.5, 96, 3.1);
    case FEATURED_INSTRUCTORS.lowestManyReviews:
      return rating(rng, 2, 300, 4.7);
    default:
      return undefined;
  }
}

function randomRating(rng: Rng): InstructorRating | null {
  if (rng.chance(0.25)) return null;
  // Averaging two uniforms clusters ratings around the middle, as real rating sites do.
  const overall = round1(2 + ((rng.next() + rng.next()) / 2) * 2.9);
  // Squaring skews toward few reviews: most instructors have a handful, a few have hundreds.
  const reviewCount = 1 + Math.floor(299 * rng.next() ** 2);
  const difficulty = rng.chance(0.15) ? null : round1(1.5 + rng.next() * 3);
  return rating(rng, overall, reviewCount, difficulty);
}

export function instructorId(n: number): string {
  return `inst-${String(n).padStart(3, '0')}`;
}

export interface Roster {
  readonly instructors: readonly Instructor[];
  /** Instructor IDs available for random assignment, by department (featured ones excluded). */
  readonly pools: Readonly<Record<DepartmentKey, readonly string[]>>;
}

/** Builds `size` instructors with unique names; deterministic for a given seed. */
export function buildRoster(seed: number, size: number): Roster {
  const rng = createRng(seed);
  const featuredIds = new Set<string>(Object.values(FEATURED_INSTRUCTORS));
  const usedNames = new Set<string>();
  const instructors: Instructor[] = [];

  for (let n = 1; n <= size; n++) {
    let name: string;
    do {
      name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    } while (usedNames.has(name) && usedNames.size < FIRST_NAMES.length * LAST_NAMES.length);
    usedNames.add(name);
    const id = instructorId(n);
    const featured = featuredRating(rng, id);
    instructors.push({ id, name, rating: featured === undefined ? randomRating(rng) : featured });
  }

  // Deal the non-featured instructors to departments in proportion to their weights.
  const assignable = rng.shuffle(instructors.map((i) => i.id).filter((id) => !featuredIds.has(id)));
  const totalWeight = DEPARTMENT_KEYS.reduce((sum, key) => sum + DEPARTMENTS[key].instructorWeight, 0);
  const pools = {} as Record<DepartmentKey, string[]>;
  let cursor = 0;
  DEPARTMENT_KEYS.forEach((key, i) => {
    const isLast = i === DEPARTMENT_KEYS.length - 1;
    const share = Math.max(
      1,
      Math.round((assignable.length * DEPARTMENTS[key].instructorWeight) / totalWeight),
    );
    const end = isLast ? assignable.length : Math.min(assignable.length, cursor + share);
    // Tiny rosters (stress tests) may run out; fall back to sharing the whole list.
    pools[key] = end > cursor ? assignable.slice(cursor, end) : assignable;
    cursor = end;
  });

  return { instructors, pools };
}
