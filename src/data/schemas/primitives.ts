import { z } from 'zod';

/**
 * Size caps for untrusted JSON. They bound the memory and CPU an oversized or hostile
 * file can make the app spend (the solver's work grows with section counts), while
 * leaving generous headroom over the largest real uOttawa term.
 */
export const LIMITS = {
  idLength: 64,
  shortText: 120,
  title: 200,
  description: 2000,
  restriction: 300,
  restrictionsPerSection: 50,
  urlLength: 500,
  notes: 2000,
  termsPerManifest: 50,
  coursesPerTerm: 12000,
  instructorsPerTerm: 20000,
  groupsPerCourse: 200,
  componentsPerGroup: 6,
  sectionsPerComponent: 60,
  meetingsPerSection: 80,
  instructorsPerSection: 8,
  maxCount: 100000,
  maxCredits: 30,
} as const;

export const minutesSchema = z.int().min(0).max(1440);

// A literal union rather than z.int() so the output type is the engine's DayOfWeek, not number.
export const dayOfWeekSchema = z.literal([0, 1, 2, 3, 4, 5, 6]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Rejects shape-valid but impossible dates such as 2026-02-30, which would break date comparisons. */
function isRealDate(value: string): boolean {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export const isoDateSchema = z
  .string()
  .regex(ISO_DATE, 'Expected a date in YYYY-MM-DD format')
  .refine(isRealDate, 'Not a real calendar date');

export const isoTimestampSchema = z.iso.datetime({ offset: true });

/** Identifiers end up in URLs and share links, so keep them to a URL-safe alphabet. */
export const idSchema = z
  .string()
  .min(1)
  .max(LIMITS.idLength)
  .regex(/^[A-Za-z0-9._-]+$/, 'Identifiers may only contain letters, digits, ".", "_" and "-"');

export const courseCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}\d{4,5}[A-Z]?$/, 'Course codes look like "CSI2110" (no spaces, upper case)');

export const termIdSchema = z
  .string()
  .max(LIMITS.idLength)
  .regex(/^[a-z0-9-]+$/, 'Term IDs may only contain lower-case letters, digits and "-"');

export function text(max: number) {
  return z.string().min(1).max(max);
}

/** Non-negative integer count, or null when the source does not publish it. */
export const countSchema = z.int().min(0).max(LIMITS.maxCount).nullable();

/** Uniqueness helper for superRefine: returns the first index of each duplicated value. */
export function findDuplicates<T>(values: readonly T[]): { value: T; index: number }[] {
  const seen = new Set<T>();
  const dupes: { value: T; index: number }[] = [];
  values.forEach((value, index) => {
    if (seen.has(value)) dupes.push({ value, index });
    else seen.add(value);
  });
  return dupes;
}

/**
 * Only https links: a URL from a data file may be rendered as a link, and other schemes
 * (javascript:, data:) would be an injection vector.
 */
export const httpsUrlSchema = z
  .string()
  .max(LIMITS.urlLength)
  .regex(/^https:\/\/\S+$/, 'Expected an https:// URL');
