import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings';
import {
  loadLocale,
  loadWorkspace,
  LOCALE_KEY,
  parsePersistedWorkspace,
  PERSIST_VERSION,
  saveLocale,
  saveWorkspace,
  STORAGE_KEY,
  type PersistedWorkspace,
} from '@/stores/persistence';

const valid: PersistedWorkspace = {
  version: PERSIST_VERSION,
  termId: '2026-fall',
  selections: {
    '2026-fall': [
      { code: 'CSI2110', colorIndex: 0, sections: { 'CSI2110-A01': 'preferred', 'CSI2110-A02': 'removed' } },
    ],
  },
  settings: {
    ...DEFAULT_SETTINGS,
    goals: { fewerDays: true, compactDays: false },
    blockedTimes: [{ id: 'b1', days: [0, 2], start: 720, end: 780, label: 'Lunch' }],
  },
};
const withSettings = (patch: object) =>
  JSON.stringify({ ...valid, settings: { ...DEFAULT_SETTINGS, ...patch } });
const withCourses = (courses: unknown) => JSON.stringify({ ...valid, selections: { t: courses } });

describe('workspace persistence', () => {
  it('round-trips a valid workspace', () => {
    expect(parsePersistedWorkspace(JSON.stringify(valid))).toEqual(valid);
  });

  it.each([
    ['missing', null],
    ['not JSON', '{nope'],
    ['wrong version', JSON.stringify({ ...valid, version: 99 })],
    ['version 1 (weights and locks)', JSON.stringify({ ...valid, version: 1 })],
    ['bad goals', withSettings({ goals: 'oops' })],
    ['an unknown seat mode', withSettings({ availabilityMode: 'planning' })],
    [
      'an unknown section choice',
      withCourses([{ code: 'CSI2110', colorIndex: 0, sections: { x: 'locked' } }]),
    ],
    ['a course without section choices', withCourses([{ code: 'CSI2110', colorIndex: 0 }])],
    ['malformed course code', withCourses([{ code: '<script>', colorIndex: 0, sections: {} }])],
    [
      'inverted blocked time',
      withSettings({ blockedTimes: [{ id: 'a', days: [0], start: 700, end: 600, label: '' }] }),
    ],
    [
      'an unavailable time with no day',
      withSettings({ blockedTimes: [{ id: 'a', days: [], start: 600, end: 700, label: '' }] }),
    ],
    [
      'oversized label',
      withSettings({ blockedTimes: [{ id: 'a', days: [0], start: 600, end: 700, label: 'x'.repeat(500) }] }),
    ],
    [
      'too many courses',
      withCourses(
        Array.from({ length: 50 }, (_, i) => ({ code: `CSI${1000 + i}`, colorIndex: 0, sections: {} })),
      ),
    ],
  ])('discards %s data', (_name, raw) => {
    expect(parsePersistedWorkspace(raw)).toBeNull();
  });

  it('survives storage that throws on access', () => {
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadWorkspace(throwing)).toBeNull();
    expect(() => saveWorkspace(valid, throwing)).not.toThrow();
    expect(loadLocale(throwing)).toBeNull();
    expect(() => saveLocale('fr', throwing)).not.toThrow();
  });

  it('writes under the documented key', () => {
    const store = new Map<string, string>();
    saveWorkspace(valid, { setItem: (k, v) => store.set(k, v) });
    expect(loadWorkspace({ getItem: (k) => store.get(k) ?? null })).toEqual(valid);
    expect([...store.keys()]).toEqual([STORAGE_KEY]);
  });

  it('keeps only a valid saved language', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    };
    expect(loadLocale(storage)).toBeNull();
    saveLocale('fr', storage);
    expect(loadLocale(storage)).toBe('fr');
    store.set(LOCALE_KEY, 'de');
    expect(loadLocale(storage)).toBeNull();
  });
});
