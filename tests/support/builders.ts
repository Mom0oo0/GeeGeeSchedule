/**
 * Compact builders for hand-written engine fixtures. Defaults describe an open, English, in-person
 * section so each test only states what it is about.
 */
import { DEFAULT_WEIGHTS } from '@/engine/scoring/constants';
import type {
  Availability,
  ComponentKind,
  Course,
  DayOfWeek,
  HardConstraints,
  Instructor,
  Meeting,
  ScheduleProblem,
  Section,
  SoftPreferences,
  Term,
  TimedMeeting,
} from '@/engine/types';
import { hhmmToMinutes } from '@/engine/time';

export const TERM: Term = { id: 'test', name: 'Test term', startDate: '2026-09-09', endDate: '2026-12-09' };

function mins(hhmm: string): number {
  const value = hhmmToMinutes(hhmm);
  if (value === null) throw new Error(`Bad time ${hhmm}`);
  return value;
}

export function timed(
  day: DayOfWeek,
  start: string,
  end: string,
  extra: Partial<Omit<TimedMeeting, 'type' | 'day' | 'start' | 'end'>> = {},
): TimedMeeting {
  return { type: 'timed', day, start: mins(start), end: mins(end), weekPattern: 'every', ...extra };
}

export function availability(overrides: Partial<Availability> = {}): Availability {
  return {
    status: 'open',
    capacity: 100,
    enrolled: 50,
    waitlistCapacity: null,
    waitlistSize: null,
    reservedSeats: null,
    restrictions: [],
    updatedAt: '2026-11-29T12:00:00Z',
    ...overrides,
  };
}

export interface SectionSpec extends Partial<Omit<Section, 'availability'>> {
  readonly id: string;
  readonly meetings: readonly Meeting[];
  readonly availability?: Partial<Availability>;
}

export function section(spec: SectionSpec): Section {
  return {
    code: spec.id.split('-').pop() ?? spec.id,
    kind: 'LEC',
    instructorIds: [],
    language: 'en',
    delivery: 'in-person',
    ...spec,
    availability: availability(spec.availability),
  };
}

export interface GroupSpec {
  readonly id: string;
  readonly components: readonly { readonly kind?: ComponentKind; readonly sections: readonly Section[] }[];
}

export function course(code: string, groups: readonly GroupSpec[], credits = 3): Course {
  return {
    code,
    title: `${code} title`,
    credits,
    faculty: 'Test faculty',
    department: 'Test department',
    sectionGroups: groups.map((g) => ({
      id: g.id,
      components: g.components.map((c) => ({
        kind: c.kind ?? c.sections[0]?.kind ?? 'LEC',
        sections: c.sections,
      })),
    })),
  };
}

/** A single-group, single-component course whose sections are the given alternatives. */
export function simpleCourse(code: string, sections: readonly Section[]): Course {
  return course(code, [{ id: 'A', components: [{ sections }] }]);
}

export const OPEN_CONSTRAINTS: HardConstraints = {
  lockedSectionIds: [],
  excludedSectionIds: [],
  excludedInstructorIds: [],
  blockedTimes: [],
  requiredDaysOff: [],
  earliestStart: null,
  latestEnd: null,
  languages: null,
  deliveryModes: null,
  availabilityMode: 'planning',
  allowUnknownAvailability: true,
  maxWaitlistSize: null,
  maxWaitlistedCourses: null,
  allowTba: true,
};

export const NEUTRAL_PREFERENCES: SoftPreferences = {
  weights: DEFAULT_WEIGHTS,
  preferredStart: null,
  preferredEnd: null,
  preferredDaysOff: [],
  lunch: null,
  preferredInstructorIds: [],
  avoidedInstructorIds: [],
  preferredDelivery: null,
};

export function problem(spec: {
  courses: readonly Course[];
  constraints?: Partial<HardConstraints>;
  preferences?: Partial<SoftPreferences>;
  instructors?: Record<string, Instructor>;
  topK?: number;
}): ScheduleProblem {
  return {
    term: TERM,
    courses: spec.courses,
    constraints: { ...OPEN_CONSTRAINTS, ...spec.constraints },
    preferences: { ...NEUTRAL_PREFERENCES, ...spec.preferences },
    instructors: spec.instructors ?? {},
    topK: spec.topK ?? 10,
  };
}

export function instructor(id: string, overall: number | null, reviewCount = 0): Instructor {
  return {
    id,
    name: `Instructor ${id}`,
    rating:
      overall === null
        ? null
        : { overall, reviewCount, difficulty: null, sourceUrl: null, updatedAt: '2026-11-01T00:00:00Z' },
  };
}
