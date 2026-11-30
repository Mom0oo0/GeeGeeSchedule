import { DEFAULT_WEIGHTS } from '@/engine';
import type { MetricWeights } from '@/engine';

/** Weight presets from docs/scoring-model.md §5. */
export const PRESET_IDS = [
  'balanced',
  'compact',
  'fewerDays',
  'lateMornings',
  'bestProfessors',
  'openSeats',
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const PRESET_WEIGHTS: Readonly<Record<PresetId, MetricWeights>> = {
  balanced: DEFAULT_WEIGHTS,
  compact: {
    gaps: 10,
    maxGap: 6,
    campusDays: 4,
    campusTime: 8,
    earlyStart: 2,
    lateEnd: 2,
    daysOff: 4,
    lunch: 1,
    balance: 0,
    rating: 2,
    instructors: 4,
    availability: 3,
    delivery: 4,
  },
  fewerDays: {
    gaps: 4,
    maxGap: 1,
    campusDays: 10,
    campusTime: 3,
    earlyStart: 2,
    lateEnd: 2,
    daysOff: 8,
    lunch: 1,
    balance: 0,
    rating: 2,
    instructors: 4,
    availability: 3,
    delivery: 4,
  },
  lateMornings: {
    gaps: 4,
    maxGap: 1,
    campusDays: 3,
    campusTime: 2,
    earlyStart: 10,
    lateEnd: 2,
    daysOff: 4,
    lunch: 3,
    balance: 0,
    rating: 2,
    instructors: 4,
    availability: 3,
    delivery: 4,
  },
  bestProfessors: {
    gaps: 3,
    maxGap: 1,
    campusDays: 2,
    campusTime: 1,
    earlyStart: 2,
    lateEnd: 2,
    daysOff: 4,
    lunch: 2,
    balance: 0,
    rating: 10,
    instructors: 8,
    availability: 3,
    delivery: 4,
  },
  openSeats: {
    gaps: 3,
    maxGap: 1,
    campusDays: 2,
    campusTime: 1,
    earlyStart: 2,
    lateEnd: 2,
    daysOff: 4,
    lunch: 2,
    balance: 0,
    rating: 2,
    instructors: 4,
    availability: 10,
    delivery: 4,
  },
};

export function matchingPreset(weights: MetricWeights): PresetId | null {
  for (const id of PRESET_IDS) {
    const preset = PRESET_WEIGHTS[id];
    if ((Object.keys(preset) as (keyof MetricWeights)[]).every((k) => preset[k] === weights[k])) return id;
  }
  return null;
}
