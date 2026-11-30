import { describe, expect, it } from 'vitest';
import { isRankingActive } from '@/engine';
import { DEFAULT_SETTINGS, toEngineInputs, type ScheduleSettings } from '@/lib/settings/settings';

const with_ = (patch: Partial<ScheduleSettings>) => toEngineInputs({ ...DEFAULT_SETTINGS, ...patch });

describe('toEngineInputs', () => {
  it('assumes nothing by default: no requirements, no preferences, nothing to rank by', () => {
    const { constraints, preferences } = with_({});
    expect(constraints).toEqual({
      excludedSectionIds: [],
      blockedTimes: [],
      requiredDaysOff: [],
      earliestStart: null,
      latestEnd: null,
      availabilityMode: 'allow-waitlist',
    });
    expect(isRankingActive(preferences)).toBe(false);
  });

  it('maps a time target to a preference or a requirement, never both', () => {
    const prefer = with_({ startTime: { minutes: 600, strictness: 'prefer' } });
    expect(prefer.preferences.preferredStart).toBe(600);
    expect(prefer.constraints.earliestStart).toBeNull();

    const require = with_({ startTime: { minutes: 600, strictness: 'require' } });
    expect(require.preferences.preferredStart).toBeNull();
    expect(require.constraints.earliestStart).toBe(600);

    const off = with_({ endTime: { minutes: 1000, strictness: 'off' } });
    expect(off.preferences.preferredEnd).toBeNull();
    expect(off.constraints.latestEnd).toBeNull();
  });

  it('maps days off by strictness', () => {
    expect(with_({ daysOff: { days: [4], strictness: 'require' } }).constraints.requiredDaysOff).toEqual([4]);
    expect(with_({ daysOff: { days: [4], strictness: 'prefer' } }).preferences.preferredDaysOff).toEqual([4]);
  });

  it('passes goals through unchanged', () => {
    const goals = { fewerDays: true, compactDays: false };
    expect(with_({ goals }).preferences.goals).toEqual(goals);
  });

  it('turns section choices into removed (a requirement) and preferred (a preference)', () => {
    const { constraints, preferences } = toEngineInputs(DEFAULT_SETTINGS, [
      { 'CSI2110-A01': 'removed', 'CSI2110-A00': 'preferred' },
      { 'MAT1341-B00': 'preferred', 'MAT1341-A00': 'removed' },
      {},
    ]);
    expect(constraints.excludedSectionIds).toEqual(['CSI2110-A01', 'MAT1341-A00']);
    expect(preferences.preferredSectionIds).toEqual(['CSI2110-A00', 'MAT1341-B00']);
  });

  it('expands a multi-day unavailable time into one block per day, without its private reason', () => {
    const { constraints } = with_({
      blockedTimes: [{ id: 'x', days: [0, 2, 4], start: 1020, end: 1260, label: 'Work' }],
    });
    expect(constraints.blockedTimes).toEqual([
      { day: 0, start: 1020, end: 1260 },
      { day: 2, start: 1020, end: 1260 },
      { day: 4, start: 1020, end: 1260 },
    ]);
  });
});
