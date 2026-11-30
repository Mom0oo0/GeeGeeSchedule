/**
 * localStorage is a trust boundary: it may hold data from an older version, be edited by hand, or be
 * corrupted. Everything read back is validated; anything invalid is discarded rather than crashing.
 */
import { z } from 'zod';
import { METRIC_IDS, MAX_WEIGHT, MINUTES_PER_DAY, type DayOfWeek } from '@/engine';
import type { ScheduleSettings } from '@/lib/settings/settings';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings';

export const STORAGE_KEY = 'geegee:workspace';
export const PERSIST_VERSION = 1;
export const MAX_SELECTED_COURSES = 12;
export const COURSE_COLOR_COUNT = 8;

const minutes = z.number().int().min(0).max(MINUTES_PER_DAY);
const day = z
  .number()
  .int()
  .min(0)
  .max(6)
  .transform((d) => d as DayOfWeek);
const id = z.string().min(1).max(64);
const courseCode = z.string().regex(/^[A-Z]{3}\d{4}[A-Z]?$/);

const weightsSchema = z.object(
  Object.fromEntries(METRIC_IDS.map((m) => [m, z.number().int().min(0).max(MAX_WEIGHT)])) as Record<
    (typeof METRIC_IDS)[number],
    z.ZodNumber
  >,
);

const settingsSchema = z
  .object({
    weights: weightsSchema,
    startTime: z.object({ minutes, strictness: z.enum(['off', 'prefer', 'require']) }),
    endTime: z.object({ minutes, strictness: z.enum(['off', 'prefer', 'require']) }),
    daysOff: z.object({ days: z.array(day).max(7), strictness: z.enum(['prefer', 'require']) }),
    lunch: z.object({
      enabled: z.boolean(),
      windowStart: minutes,
      windowEnd: minutes,
      minutes: minutes.max(240),
    }),
    language: z.enum(['any', 'en', 'fr']),
    delivery: z.object({
      mode: z.enum(['any', 'in-person', 'online', 'hybrid']),
      strictness: z.enum(['prefer', 'require']),
    }),
    availabilityMode: z.enum(['open-only', 'allow-waitlist', 'planning']),
    allowUnknownAvailability: z.boolean(),
    maxWaitlistSize: z.number().int().min(0).max(1000).nullable(),
    maxWaitlistedCourses: z.number().int().min(0).max(MAX_SELECTED_COURSES).nullable(),
    allowTba: z.boolean(),
    blockedTimes: z
      .array(
        z
          .object({ id, day, start: minutes, end: minutes, label: z.string().max(80) })
          .refine((b) => b.start < b.end, 'start must be before end'),
      )
      .max(50),
    lockedSectionIds: z.array(id).max(200),
    excludedSectionIds: z.array(id).max(500),
    instructors: z.record(id, z.enum(['prefer', 'avoid', 'exclude'])),
  })
  .refine((s) => Object.keys(s.instructors).length <= 500, 'too many instructor preferences');

const selectedCourseSchema = z.object({
  code: courseCode,
  colorIndex: z
    .number()
    .int()
    .min(0)
    .max(COURSE_COLOR_COUNT - 1),
});

export const persistedWorkspaceSchema = z.object({
  version: z.literal(PERSIST_VERSION),
  termId: z.string().max(40).nullable(),
  selections: z.record(z.string().max(40), z.array(selectedCourseSchema).max(MAX_SELECTED_COURSES)),
  settings: settingsSchema,
});

export interface SelectedCourse {
  readonly code: string;
  readonly colorIndex: number;
}

export interface PersistedWorkspace {
  readonly version: typeof PERSIST_VERSION;
  readonly termId: string | null;
  readonly selections: Readonly<Record<string, readonly SelectedCourse[]>>;
  readonly settings: ScheduleSettings;
}

export function parsePersistedWorkspace(raw: string | null): PersistedWorkspace | null {
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = persistedWorkspaceSchema.safeParse(json);
  if (!parsed.success) return null;
  return { ...parsed.data, settings: { ...DEFAULT_SETTINGS, ...parsed.data.settings } };
}

/** localStorage is absent in some environments (tests, very old privacy modes). */
function browserStorage(): Storage | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function loadWorkspace(
  storage: Pick<Storage, 'getItem'> | null = browserStorage(),
): PersistedWorkspace | null {
  try {
    return parsePersistedWorkspace(storage?.getItem(STORAGE_KEY) ?? null);
  } catch {
    // Access can throw (privacy modes, disabled storage); behave as a first visit.
    return null;
  }
}

export function saveWorkspace(
  workspace: PersistedWorkspace,
  storage: Pick<Storage, 'setItem'> | null = browserStorage(),
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Quota exceeded or storage disabled: the session keeps working, it just isn't remembered.
  }
}
