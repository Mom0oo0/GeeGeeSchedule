import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings';
import {
  loadWorkspace,
  parsePersistedWorkspace,
  PERSIST_VERSION,
  saveWorkspace,
  STORAGE_KEY,
  type PersistedWorkspace,
} from '@/stores/persistence';

const valid: PersistedWorkspace = {
  version: PERSIST_VERSION,
  termId: '2026-fall',
  selections: { '2026-fall': [{ code: 'CSI2110', colorIndex: 0 }] },
  settings: DEFAULT_SETTINGS,
};

describe('workspace persistence', () => {
  it('round-trips a valid workspace', () => {
    expect(parsePersistedWorkspace(JSON.stringify(valid))).toEqual(valid);
  });

  it.each([
    ['missing', null],
    ['not JSON', '{nope'],
    ['wrong version', JSON.stringify({ ...valid, version: 99 })],
    ['bad weights', JSON.stringify({ ...valid, settings: { ...DEFAULT_SETTINGS, weights: 'oops' } })],
    [
      'weight out of range',
      JSON.stringify({
        ...valid,
        settings: { ...DEFAULT_SETTINGS, weights: { ...DEFAULT_SETTINGS.weights, gaps: 99 } },
      }),
    ],
    [
      'malformed course code',
      JSON.stringify({ ...valid, selections: { x: [{ code: '<script>', colorIndex: 0 }] } }),
    ],
    [
      'inverted blocked time',
      JSON.stringify({
        ...valid,
        settings: {
          ...DEFAULT_SETTINGS,
          blockedTimes: [{ id: 'a', day: 0, start: 700, end: 600, label: '' }],
        },
      }),
    ],
    [
      'oversized label',
      JSON.stringify({
        ...valid,
        settings: {
          ...DEFAULT_SETTINGS,
          blockedTimes: [{ id: 'a', day: 0, start: 600, end: 700, label: 'x'.repeat(500) }],
        },
      }),
    ],
    [
      'too many courses',
      JSON.stringify({
        ...valid,
        selections: { t: Array.from({ length: 50 }, (_, i) => ({ code: `CSI${1000 + i}`, colorIndex: 0 })) },
      }),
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
  });

  it('writes under the documented key', () => {
    const store = new Map<string, string>();
    saveWorkspace(valid, { setItem: (k, v) => store.set(k, v) });
    expect(loadWorkspace({ getItem: (k) => store.get(k) ?? null })).toEqual(valid);
    expect([...store.keys()]).toEqual([STORAGE_KEY]);
  });
});
