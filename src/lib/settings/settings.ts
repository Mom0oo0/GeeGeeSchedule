import type {
  AvailabilityMode,
  DayOfWeek,
  HardConstraints,
  Minutes,
  RankingGoals,
  RankingPreferences,
} from '@/engine';
import { toMinutes } from '@/engine';

/**
 * What the student asked for, in their terms ("prefer" vs "require"). The engine's HardConstraints
 * and RankingPreferences are derived from this by `toEngineInputs`, so there is a single source of
 * truth and a preference can never silently become a requirement or vice versa.
 */
export type Strictness = 'off' | 'prefer' | 'require';

export interface TimeTarget {
  readonly minutes: Minutes;
  readonly strictness: Strictness;
}

/** A section is included unless the student marks it. Preferred ranks first; removed is never used. */
export type SectionChoice = 'preferred' | 'removed';
export type SectionChoices = Readonly<Record<string, SectionChoice>>;

export interface BlockedTime {
  readonly id: string;
  /** One entry can cover several days, e.g. work on Monday, Wednesday and Friday evenings. */
  readonly days: readonly DayOfWeek[];
  readonly start: Minutes;
  readonly end: Minutes;
  /** The student's own reason (work, practice, lunch). Stored locally only. */
  readonly label: string;
}

export interface ScheduleSettings {
  readonly goals: RankingGoals;
  readonly startTime: TimeTarget;
  readonly endTime: TimeTarget;
  readonly daysOff: { readonly days: readonly DayOfWeek[]; readonly strictness: Exclude<Strictness, 'off'> };
  readonly availabilityMode: AvailabilityMode;
  readonly blockedTimes: readonly BlockedTime[];
}

/** Nothing is assumed about the student: no goals and no preferences until they choose some. */
export const DEFAULT_SETTINGS: ScheduleSettings = {
  goals: { fewerDays: false, compactDays: false },
  startTime: { minutes: toMinutes(9), strictness: 'off' },
  endTime: { minutes: toMinutes(18), strictness: 'off' },
  daysOff: { days: [], strictness: 'prefer' },
  availabilityMode: 'allow-waitlist',
  blockedTimes: [],
};

function sectionsWith(choices: readonly SectionChoices[], choice: SectionChoice): string[] {
  return choices
    .flatMap((c) => Object.entries(c))
    .filter(([, value]) => value === choice)
    .map(([id]) => id)
    .sort();
}

export function toEngineInputs(
  settings: ScheduleSettings,
  sectionChoices: readonly SectionChoices[] = [],
): {
  constraints: HardConstraints;
  preferences: RankingPreferences;
} {
  const { startTime, endTime, daysOff } = settings;
  const constraints: HardConstraints = {
    excludedSectionIds: sectionsWith(sectionChoices, 'removed'),
    blockedTimes: settings.blockedTimes.flatMap(({ days, start, end }) =>
      days.map((day) => ({ day, start, end })),
    ),
    requiredDaysOff: daysOff.strictness === 'require' ? daysOff.days : [],
    earliestStart: startTime.strictness === 'require' ? startTime.minutes : null,
    latestEnd: endTime.strictness === 'require' ? endTime.minutes : null,
    availabilityMode: settings.availabilityMode,
  };
  const preferences: RankingPreferences = {
    goals: settings.goals,
    preferredStart: startTime.strictness === 'prefer' ? startTime.minutes : null,
    preferredEnd: endTime.strictness === 'prefer' ? endTime.minutes : null,
    preferredDaysOff: daysOff.strictness === 'prefer' ? daysOff.days : [],
    preferredSectionIds: sectionsWith(sectionChoices, 'preferred'),
  };
  return { constraints, preferences };
}
