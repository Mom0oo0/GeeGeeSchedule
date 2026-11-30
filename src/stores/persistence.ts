/**
 * localStorage is a trust boundary: it may hold data from an older version, be edited by hand, or be
 * corrupted. Everything read back is validated; anything invalid is discarded rather than crashing.
 */
import { z } from 'zod';
import { MINUTES_PER_DAY, type DayOfWeek } from '@/engine';
import type { ScheduleSettings, SectionChoices } from '@/lib/settings/settings';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings';

export const STORAGE_KEY = 'geegee:workspace';
export const LOCALE_KEY = 'geegee:locale';
/** Version 2: goals replace weights, sections are included/preferred/removed per course. */
export const PERSIST_VERSION = 2;
export const MAX_SELECTED_COURSES = 12;
export const COURSE_COLOR_COUNT = 8;
const MAX_SECTION_CHOICES = 200;

const minutes = z.number().int().min(0).max(MINUTES_PER_DAY);
const day = z
  .number()
  .int()
  .min(0)
  .max(6)
  .transform((d) => d as DayOfWeek);
const id = z.string().min(1).max(64);
const courseCode = z.string().regex(/^[A-Z]{3}\d{4}[A-Z]?$/);

const settingsSchema = z.object({
  goals: z.object({ fewerDays: z.boolean(), compactDays: z.boolean() }),
  startTime: z.object({ minutes, strictness: z.enum(['off', 'prefer', 'require']) }),
  endTime: z.object({ minutes, strictness: z.enum(['off', 'prefer', 'require']) }),
  daysOff: z.object({ days: z.array(day).max(7), strictness: z.enum(['prefer', 'require']) }),
  availabilityMode: z.enum(['open-only', 'allow-waitlist']),
  blockedTimes: z
    .array(
      z
        .object({
          id,
          days: z.array(day).min(1).max(7),
          start: minutes,
          end: minutes,
          label: z.string().max(80),
        })
        .refine((b) => b.start < b.end, 'start must be before end'),
    )
    .max(50),
});

const selectedCourseSchema = z.object({
  code: courseCode,
  colorIndex: z
    .number()
    .int()
    .min(0)
    .max(COURSE_COLOR_COUNT - 1),
  sections: z
    .record(id, z.enum(['preferred', 'removed']))
    .refine((s) => Object.keys(s).length <= MAX_SECTION_CHOICES, 'too many section choices'),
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
  /** Section ID to the student's choice. Sections not listed are simply included. */
  readonly sections: SectionChoices;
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

const localeSchema = z.enum(['en', 'fr']);
export type StoredLocale = z.infer<typeof localeSchema>;

/** The saved interface language, or null on a first visit or when the stored value is not valid. */
export function loadLocale(storage: Pick<Storage, 'getItem'> | null = browserStorage()): StoredLocale | null {
  try {
    const parsed = localeSchema.safeParse(storage?.getItem(LOCALE_KEY));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveLocale(
  locale: StoredLocale,
  storage: Pick<Storage, 'setItem'> | null = browserStorage(),
): void {
  try {
    storage?.setItem(LOCALE_KEY, locale);
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
}
