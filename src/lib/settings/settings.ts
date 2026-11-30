import type {
  AvailabilityMode,
  DayOfWeek,
  DeliveryMode,
  HardConstraints,
  MetricWeights,
  Minutes,
  SoftPreferences,
} from '@/engine';
import { DEFAULT_WEIGHTS, toMinutes } from '@/engine';

/**
 * What the student asked for, in their terms ("prefer" vs "require"). The engine's HardConstraints
 * and SoftPreferences are derived from this by `toEngineInputs`, so there is a single source of
 * truth and a preference can never silently become a requirement or vice versa.
 */
export type Strictness = 'off' | 'prefer' | 'require';

export interface TimeTarget {
  readonly minutes: Minutes;
  readonly strictness: Strictness;
}

export type InstructorStance = 'prefer' | 'avoid' | 'exclude';

export interface BlockedTime {
  readonly id: string;
  readonly day: DayOfWeek;
  readonly start: Minutes;
  readonly end: Minutes;
  /** Private note; stored locally only. */
  readonly label: string;
}

export interface ScheduleSettings {
  readonly weights: MetricWeights;
  readonly startTime: TimeTarget;
  readonly endTime: TimeTarget;
  readonly daysOff: { readonly days: readonly DayOfWeek[]; readonly strictness: Exclude<Strictness, 'off'> };
  readonly lunch: {
    readonly enabled: boolean;
    readonly windowStart: Minutes;
    readonly windowEnd: Minutes;
    readonly minutes: Minutes;
  };
  readonly language: 'any' | 'en' | 'fr';
  readonly delivery: { readonly mode: 'any' | DeliveryMode; readonly strictness: Exclude<Strictness, 'off'> };
  readonly availabilityMode: AvailabilityMode;
  readonly allowUnknownAvailability: boolean;
  readonly maxWaitlistSize: number | null;
  readonly maxWaitlistedCourses: number | null;
  readonly allowTba: boolean;
  readonly blockedTimes: readonly BlockedTime[];
  readonly lockedSectionIds: readonly string[];
  readonly excludedSectionIds: readonly string[];
  readonly instructors: Readonly<Record<string, InstructorStance>>;
}

export const DEFAULT_SETTINGS: ScheduleSettings = {
  weights: DEFAULT_WEIGHTS,
  startTime: { minutes: toMinutes(9), strictness: 'prefer' },
  endTime: { minutes: toMinutes(18), strictness: 'prefer' },
  daysOff: { days: [], strictness: 'prefer' },
  lunch: { enabled: true, windowStart: toMinutes(11), windowEnd: toMinutes(14), minutes: 45 },
  language: 'any',
  delivery: { mode: 'any', strictness: 'prefer' },
  availabilityMode: 'allow-waitlist',
  allowUnknownAvailability: true,
  maxWaitlistSize: null,
  maxWaitlistedCourses: null,
  allowTba: true,
  blockedTimes: [],
  lockedSectionIds: [],
  excludedSectionIds: [],
  instructors: {},
};

function instructorsWith(settings: ScheduleSettings, stance: InstructorStance): string[] {
  return Object.entries(settings.instructors)
    .filter(([, s]) => s === stance)
    .map(([id]) => id)
    .sort();
}

export function toEngineInputs(settings: ScheduleSettings): {
  constraints: HardConstraints;
  preferences: SoftPreferences;
} {
  const { startTime, endTime, daysOff, delivery, lunch } = settings;
  const constraints: HardConstraints = {
    lockedSectionIds: settings.lockedSectionIds,
    excludedSectionIds: settings.excludedSectionIds,
    excludedInstructorIds: instructorsWith(settings, 'exclude'),
    blockedTimes: settings.blockedTimes.map(({ day, start, end }) => ({ day, start, end })),
    requiredDaysOff: daysOff.strictness === 'require' ? daysOff.days : [],
    earliestStart: startTime.strictness === 'require' ? startTime.minutes : null,
    latestEnd: endTime.strictness === 'require' ? endTime.minutes : null,
    languages: settings.language === 'any' ? null : [settings.language],
    deliveryModes: delivery.mode !== 'any' && delivery.strictness === 'require' ? [delivery.mode] : null,
    availabilityMode: settings.availabilityMode,
    allowUnknownAvailability: settings.allowUnknownAvailability,
    maxWaitlistSize: settings.maxWaitlistSize,
    maxWaitlistedCourses: settings.maxWaitlistedCourses,
    allowTba: settings.allowTba,
  };
  const preferences: SoftPreferences = {
    weights: settings.weights,
    preferredStart: startTime.strictness === 'prefer' ? startTime.minutes : null,
    preferredEnd: endTime.strictness === 'prefer' ? endTime.minutes : null,
    preferredDaysOff: daysOff.strictness === 'prefer' ? daysOff.days : [],
    lunch: lunch.enabled
      ? { windowStart: lunch.windowStart, windowEnd: lunch.windowEnd, minutes: lunch.minutes }
      : null,
    preferredInstructorIds: instructorsWith(settings, 'prefer'),
    avoidedInstructorIds: instructorsWith(settings, 'avoid'),
    preferredDelivery: delivery.mode !== 'any' && delivery.strictness === 'prefer' ? delivery.mode : null,
  };
  return { constraints, preferences };
}
