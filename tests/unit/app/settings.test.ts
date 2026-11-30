import { describe, expect, it } from 'vitest';
import { matchingPreset, PRESET_IDS, PRESET_WEIGHTS } from '@/lib/settings/presets';
import { DEFAULT_SETTINGS, toEngineInputs, type ScheduleSettings } from '@/lib/settings/settings';

const with_ = (patch: Partial<ScheduleSettings>) => toEngineInputs({ ...DEFAULT_SETTINGS, ...patch });

describe('toEngineInputs', () => {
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

  it('expresses "any" language and format as null, never as an empty list', () => {
    const any = with_({});
    expect(any.constraints.languages).toBeNull();
    expect(any.constraints.deliveryModes).toBeNull();
    expect(with_({ language: 'fr' }).constraints.languages).toEqual(['fr']);
    expect(with_({ delivery: { mode: 'online', strictness: 'require' } }).constraints.deliveryModes).toEqual([
      'online',
    ]);
    expect(with_({ delivery: { mode: 'online', strictness: 'prefer' } }).preferences.preferredDelivery).toBe(
      'online',
    );
  });

  it('splits instructor stances into prefer, avoid and hard exclusion', () => {
    const { constraints, preferences } = with_({ instructors: { a: 'prefer', b: 'avoid', c: 'exclude' } });
    expect(preferences.preferredInstructorIds).toEqual(['a']);
    expect(preferences.avoidedInstructorIds).toEqual(['b']);
    expect(constraints.excludedInstructorIds).toEqual(['c']);
  });

  it('drops private blocked-time labels before reaching the engine', () => {
    const { constraints } = with_({
      blockedTimes: [{ id: 'x', day: 1, start: 600, end: 700, label: 'Therapy' }],
    });
    expect(constraints.blockedTimes).toEqual([{ day: 1, start: 600, end: 700 }]);
  });

  it('turns lunch off by passing null', () => {
    expect(with_({ lunch: { ...DEFAULT_SETTINGS.lunch, enabled: false } }).preferences.lunch).toBeNull();
  });
});

describe('presets', () => {
  it('recognizes every preset and reports custom weights as no preset', () => {
    for (const id of PRESET_IDS) expect(matchingPreset(PRESET_WEIGHTS[id])).toBe(id);
    expect(matchingPreset({ ...PRESET_WEIGHTS.balanced, gaps: 1 })).toBeNull();
  });
});
