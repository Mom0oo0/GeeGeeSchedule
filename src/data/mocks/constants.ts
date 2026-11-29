import type { Minutes, Term } from '@/engine/types';

/**
 * One fixed snapshot time for every generated timestamp. A wall-clock "now" would make the
 * output differ on every run, and the committed JSON is compared byte-for-byte with fresh output.
 */
export const SNAPSHOT_AT = '2026-11-29T12:00:00Z';

/** Master seed for the curated demo. Changing it reshuffles all generated (non-edge-case) sections. */
export const DEMO_SEED = 20261129;

export const DEMO_TERMS = {
  '2026-fall': { id: '2026-fall', name: 'Fall 2026', startDate: '2026-09-09', endDate: '2026-12-09' },
  '2027-winter': { id: '2027-winter', name: 'Winter 2027', startDate: '2027-01-11', endDate: '2027-04-12' },
} as const satisfies Record<string, Term>;

export type DemoTermId = keyof typeof DEMO_TERMS;

export const DEMO_TERM_IDS = Object.keys(DEMO_TERMS) as DemoTermId[];

export const SYNTHETIC_NOTICE =
  'Synthetic demonstration data. Course codes and titles follow University of Ottawa conventions, ' +
  'but this is not the official course offering: sections, times, rooms, instructors, ratings and ' +
  'availability are invented by a seeded generator. Instructor names are random combinations of ' +
  'common first and last names and do not refer to real people.';

const hm = (h: number, m: number): Minutes => h * 60 + m;

/** uOttawa's standard 80-minute block starts (8:30, 10:00, … 19:00). */
export const SLOT_STARTS: readonly Minutes[] = [
  hm(8, 30),
  hm(10, 0),
  hm(11, 30),
  hm(13, 0),
  hm(14, 30),
  hm(16, 0),
  hm(17, 30),
  hm(19, 0),
];

/** Three-hour lab blocks align with every second slot boundary. */
export const LAB_STARTS: readonly Minutes[] = [hm(8, 30), hm(11, 30), hm(14, 30), hm(17, 30)];

export const BLOCK_MINUTES = 80;
export const LONG_BLOCK_MINUTES = 170;
